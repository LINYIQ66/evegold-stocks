import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { withVerificationGuard } from '../../shared/verificationGuard.js'
import { getAddress, verifyMessage } from 'npm:ethers@6.18.0'
import { isNonce, buildSiweMessage, createNonce, nonceExpiryIso, normalizeAddress, sanitizeChainId, sanitizeDomain, sanitizeUri, verifySiweSignature } from '../../shared/walletAuth.js'

const reject = (error, status = 400) => Response.json({ success: false, error }, { status })

async function currentUser(client) {
  try {
    return await client.auth.me()
  } catch (error) {
    if (error?.status === 401 || error?.status === 403) return null
    throw error
  }
}

async function consumeNonce(db, record) {
  const usedAt = new Date().toISOString()
  if (typeof db.WalletAuthNonce.updateMany === 'function') {
    const result = await db.WalletAuthNonce.updateMany(
      { id: record.id, used: false, expires_at: { $gt: usedAt } },
      { $set: { used: true, used_at: usedAt } }
    )
    return result?.updated === 1
  }
  return false
}

export default async function (req) {
  try {
    const client = createClientFromRequest(req)
    const actor = await currentUser(client)
    if (actor && (!actor.email || !actor.id || actor.account_status === 'suspended')) return reject('请登录有效账户', 403)
    const actorId = actor?.id || 'guest'
    const origin = req.headers?.get('origin')
    const site = 'https://app.evemetal.com'
    if (origin && origin !== site) return reject('请在 EVE 官方站点验证钱包', 403)
    const db = client.asServiceRole.entities
    const body = await req.json().catch(() => ({}))
    const action = body?.action

    if (action === 'nonce') {
      const address = normalizeAddress(body.address)
      const domain = sanitizeDomain(body.domain)
      const uri = sanitizeUri(body.uri, domain)
      const chainId = sanitizeChainId(body.chainId)
      if (!address || /^0x0{40}$/.test(address) || domain !== 'app.evemetal.com' || uri !== site || body.uri !== site || !chainId) return reject('钱包验证参数无效')

      const outstanding = await db.WalletAuthNonce.filter({ address, actor_id: actorId, used: false, expires_at: { $gt: new Date().toISOString() } }, '-created_date', 5)
      if (outstanding.length >= 5) return reject('验证过于频繁，请稍后重试', 429)
      const nonce = createNonce()
      const issuedAt = new Date().toISOString()
      const expiresAt = nonceExpiryIso()
      const message = buildSiweMessage({
        domain,
        actorId,
        address: getAddress(address),
        uri,
        chainId,
        nonce,
        issuedAt,
        expirationTime: expiresAt
      })
      await db.WalletAuthNonce.create({
        actor_id: actorId,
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
      if (!isNonce(body.nonce) || !normalizeAddress(body.address) || typeof body.signature !== 'string' || typeof body.message !== 'string') {
        return reject('签名无效')
      }
      const [record] = await db.WalletAuthNonce.filter({ nonce: body.nonce })
      if (!record || record.actor_id !== actorId || record.uri !== site || record.domain !== 'app.evemetal.com') return reject('请在原账户重新签名', 403)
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
      if (actor) {
        return await withVerificationGuard(db, 'wallet-user:' + actor.id, async assertAccount =>
          withVerificationGuard(db, 'wallet:' + address, async assertLive => {
            const [account] = await db.User.filter({ id: actor.id, email: actor.email })
            if (!account?.updated_date || account.account_status === 'suspended') return reject('请登录有效账户', 403)
            if (account.wallet_address && account.wallet_address !== address) return reject('请使用已绑定的钱包', 409)
            const owners = await db.User.filter({ wallet_address: address }, 'created_date', 2)
            if (owners.some(row => row.id !== actor.id)) return reject('该钱包已绑定其他账户', 409)
            assertAccount()
            assertLive()
            await db.User.update(actor.id, {wallet_address: address, wallet_bound_at: new Date().toISOString()})
            const [saved] = await db.User.filter({id:actor.id, email:actor.email})
            if (saved?.wallet_address !== address || !saved.wallet_bound_at || saved.account_status === 'suspended') {
              return reject('请刷新账户核对钱包绑定状态', 409)
            }
            return Response.json({success: true, verified: true, address, bound: true, sessionCreated: false})
          }))
      }

      return Response.json({
        success: true,
        verified: true,
        address,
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
    return Response.json({ success: false, error: '钱包验证暂时不可用' }, { status: 500 })
  }
}
