import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { verifyMessage } from 'npm:ethers@6.18.0'
import { buildSiweMessage, createNonce, nonceExpiryIso, normalizeAddress, sanitizeChainId, sanitizeDomain, sanitizeUri, verifySiweSignature } from '../../shared/walletAuth.js'

const reject = (error, status = 400) => Response.json({ success: false, error }, { status })

async function currentUser(client) {
  try {
    return await client.auth.me()
  } catch (error) {
    if (error?.status === 401 || error?.status === 403) return null
    return null
  }
}

async function consumeNonce(db, record) {
  const usedAt = new Date().toISOString()
  if (typeof db.WalletAuthNonce.updateMany === 'function') {
    const result = await db.WalletAuthNonce.updateMany(
      { id: record.id, used: false },
      { $set: { used: true, used_at: usedAt } }
    )
    return result?.updated === 1
  }
  const fresh = await db.WalletAuthNonce.get(record.id)
  if (!fresh || fresh.used) return false
  await db.WalletAuthNonce.update(record.id, { used: true, used_at: usedAt })
  const saved = await db.WalletAuthNonce.get(record.id)
  return saved?.used === true
}

export default async function (req) {
  try {
    const client = createClientFromRequest(req)
    const actor = await currentUser(client)
    const db = client.asServiceRole.entities
    const body = await req.json().catch(() => ({}))
    const action = body?.action

    if (action === 'nonce') {
      const address = normalizeAddress(body.address)
      const domain = sanitizeDomain(body.domain)
      const uri = sanitizeUri(body.uri, domain)
      const chainId = sanitizeChainId(body.chainId)
      if (!address || !domain || !uri || !chainId) return reject('钱包登录参数无效')

      const nonce = createNonce()
      const issuedAt = new Date().toISOString()
      const expiresAt = nonceExpiryIso()
      const message = buildSiweMessage({
        domain,
        address,
        uri,
        chainId,
        nonce,
        issuedAt,
        expirationTime: expiresAt
      })
      await db.WalletAuthNonce.create({
        nonce,
        address,
        message,
        domain,
        uri,
        chain_id: chainId,
        expires_at: expiresAt,
        used: false
      })
      return Response.json({
        success: true,
        nonce,
        message,
        expiresAt,
        address
      })
    }

    if (action === 'verify') {
      if (typeof body.nonce !== 'string' || typeof body.signature !== 'string' || typeof body.message !== 'string') {
        return reject('签名无效')
      }
      const [record] = await db.WalletAuthNonce.filter({ nonce: body.nonce })
      const checked = await verifySiweSignature({
        record,
        message: body.message,
        signature: body.signature,
        claimedAddress: body.address,
        recover: (message, signature) => verifyMessage(message, signature)
      })
      if (!checked.ok) return reject(checked.error)

      const consumed = await consumeNonce(db, record)
      if (!consumed) return reject('登录挑战已使用，请重新签名')

      const address = checked.address
      const boundUsers = await db.User.filter({ wallet_address: address })
      const boundUser = Array.isArray(boundUsers) ? boundUsers[0] : null

      if (actor?.email) {
        if (actor.account_status === 'suspended') return reject('请登录有效账户', 403)
        if (boundUser && boundUser.email && boundUser.email !== actor.email) {
          return reject('该钱包已绑定其他账户')
        }
        const [account] = await db.User.filter({ email: actor.email })
        if (!account?.id) return reject('请登录有效账户', 403)
        await db.User.update(account.id, {
          wallet_address: address,
          wallet_bound_at: new Date().toISOString()
        })
        return Response.json({
          success: true,
          verified: true,
          address,
          bound: true,
          sessionCreated: false,
          loginMethod: 'wallet'
        })
      }

      return Response.json({
        success: true,
        verified: true,
        address,
        bound: Boolean(boundUser?.email),
        sessionCreated: false,
        sessionBlocked: true,
        reason: 'base44_cannot_mint_session',
        error: '钱包签名已验证，但当前平台无法仅凭钱包签名创建登录会话。请先使用现有方式登录，再绑定该钱包。'
      })
    }

    if (action === 'status') {
      if (!actor?.email) return reject('请登录有效账户', 401)
      const [account] = await db.User.filter({ email: actor.email })
      return Response.json({
        success: true,
        address: normalizeAddress(account?.wallet_address) || null,
        boundAt: account?.wallet_bound_at || null
      })
    }

    return reject('无效的请求')
  } catch {
    return Response.json({ success: false, error: '钱包登录暂时不可用' }, { status: 500 })
  }
}
