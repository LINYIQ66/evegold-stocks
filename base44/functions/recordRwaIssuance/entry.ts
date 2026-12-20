import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { AbiCoder, getAddress, id, keccak256, zeroPadValue, ZeroHash } from 'npm:ethers@6.18.0'
import { getNetwork, isAddress, isTxHash, parseTokenAmount, validateIssuanceForm, issuanceRecordFromReceipt } from '../../shared/rwaIssuance.js'
import { creationBytes, creationHash } from '../../shared/rwaBytecode.js'
import { withVerificationGuard } from '../../shared/verificationGuard.js'

const reject = (error, status = 400) => Response.json({success: false, error}, {status})

async function evidence(hash, network) {
  for (const url of network.rpcUrls) {
    try {
      const rpc = async (method, params) => {
        const response = await fetch(url, {
          method: 'POST', signal: AbortSignal.timeout(4500),
          headers: {'content-type': 'application/json'},
          body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})
        })
        if (!response.ok) throw Error('rpc')
        const data = await response.json()
        if (data.error || !data.result) throw Error('not confirmed')
        return data.result
      }
      const [chain, tx, receipt] = await Promise.all([
        rpc('eth_chainId', []), rpc('eth_getTransactionByHash', [hash]), rpc('eth_getTransactionReceipt', [hash])
      ])
      if (chain === network.chainIdHex) return {tx, receipt}
    } catch { /* Retry the entire proof at the next Sepolia endpoint. */ }
  }
  return null
}

function matchesDeployment({tx, receipt}, form, {ownerAddress, contractAddress, txHash}) {
  const lower = value => typeof value === 'string' ? value.toLowerCase() : ''
  if (tx.to !== null || receipt.status !== '0x1' || !isTxHash(tx.blockHash) || tx.blockHash !== receipt.blockHash ||
      lower(tx.hash) !== txHash || lower(receipt.transactionHash) !== txHash ||
      lower(tx.from) !== ownerAddress || lower(receipt.from) !== ownerAddress ||
      lower(receipt.contractAddress) !== contractAddress) return false
  const input = lower(tx.input)
  const offset = 2 + creationBytes * 2
  if (input.length <= offset || keccak256(input.slice(0, offset)) !== creationHash) return false
  const supply = parseTokenAmount(form.totalSupply, form.decimals)
  const args = AbiCoder.defaultAbiCoder().encode(
    ['string','string','uint8','uint256','address','string','string','string','string'],
    [form.tokenName, form.symbol, form.decimals, supply, form.recipient,
      form.projectName, form.description, form.assetType, form.underlyingAsset]
  )
  if ('0x' + input.slice(offset) !== args) return false
  const transfers = receipt.logs?.filter(log => !log.removed && lower(log.address) === contractAddress &&
    log.topics?.[0] === id('Transfer(address,address,uint256)') && log.topics[1] === ZeroHash)
  return transfers?.length === 1 && lower(transfers[0].topics[2]) === zeroPadValue(form.recipient, 32).toLowerCase() &&
    transfers[0].data === AbiCoder.defaultAbiCoder().encode(['uint256'], [supply])
}

export default async function(req) {
  try {
    const client = createClientFromRequest(req)
    const user = await client.auth.me().catch(() => null)
    if (!user?.email || !user.id) return reject('请先登录', 401)
    if (!['admin','eve_sales','customer_admin','customer_buyer','dealer','user'].includes(user.role)) return reject('当前角色无发行权限', 403)
    if (user.account_status === 'suspended' || !user.wallet_bound_at || !isAddress(user.wallet_address))
      return reject('请先在有效账户中验证并绑定钱包', 403)
    const body = await req.json().catch(() => ({}))
    if (body?.network !== 'sepolia' || body.chain_id !== 11155111 || !isTxHash(body.tx_hash) ||
        !isAddress(body.contract_address) || typeof body.total_supply !== 'string') return reject('仅支持有效的 Sepolia 部署交易')
    const checked = validateIssuanceForm({
      projectName: body.project_name, tokenName: body.token_name, symbol: body.symbol,
      description: body.description, assetType: body.asset_type, underlyingAsset: body.underlying_asset,
      totalSupply: body.total_supply, decimals: body.decimals, recipient: body.recipient_address, network: body.network
    })
    if (!checked.ok) return reject(Object.values(checked.errors)[0])
    const form = checked.value
    try { form.recipient = getAddress(form.recipient).toLowerCase() } catch { return reject('接收地址校验失败') }
    const txHash = body.tx_hash.toLowerCase()
    const deployment = {txHash, contractAddress: body.contract_address.toLowerCase(), ownerAddress: user.wallet_address.toLowerCase()}
    const proof = await evidence(txHash, getNetwork('sepolia'))
    if (!proof) return reject('尚无法核实交易，请稍后重试核验，无需再次部署', 503)
    if (!matchesDeployment(proof, form, deployment)) return reject('部署人、合约、发行参数或铸造回执不匹配')
    const db = client.asServiceRole.entities
    return await withVerificationGuard(db, 'sepolia:' + txHash, async assertLive => {
      const owners = await db.User.filter({wallet_address: deployment.ownerAddress}, 'created_date', 2)
      if (owners.length !== 1 || owners[0].id !== user.id || owners[0].account_status === 'suspended') return reject('绑定状态已变更', 403)
      const rows = await db.RwaIssuance.filter({tx_hash: txHash}, 'created_date', 2)
      if (rows.length) {
        if (rows.length !== 1 || rows[0].user_email !== user.email || rows[0].contract_address !== deployment.contractAddress ||
            rows[0].status !== 'minted') return reject('该交易已有记录，请核对', 409)
        return Response.json({success: true, record: rows[0]})
      }
      assertLive()
      const record = await db.RwaIssuance.create(issuanceRecordFromReceipt({...form, userEmail: user.email}, deployment))
      return Response.json({success: true, record})
    })
  } catch {
    return reject('保存发行记录失败，请稍后重试核验，无需重新部署', 500)
  }
}
