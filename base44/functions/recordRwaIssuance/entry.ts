import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { getNetwork, isAddress, isTxHash, parseTokenAmount, validateIssuanceForm } from '../../shared/rwaIssuance.js'

const SELECTORS = {
  name: '0x06fdde03',
  symbol: '0x95d89b41',
  decimals: '0x313ce567',
  totalSupply: '0x18160ddd',
  owner: '0x8da5cb5b'
}

function reject(error, status = 400) {
  return Response.json({ success: false, error }, { status })
}

async function rpc(method, params) {
  const network = getNetwork('sepolia')
  let lastFailed = false
  for (const url of network.rpcUrls) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
      })
      if (!response.ok) {
        lastFailed = true
        continue
      }
      const payload = await response.json()
      if (payload?.error) {
        lastFailed = true
        continue
      }
      return payload.result
    } catch {
      lastFailed = true
    }
  }
  if (lastFailed) throw new Error('rpc_unavailable')
  throw new Error('rpc_unavailable')
}

function decodeUint(hex) {
  if (!hex || hex === '0x') return 0n
  return BigInt(hex)
}

function decodeAddress(hex) {
  if (!hex || hex.length < 66) return ''
  return ('0x' + hex.slice(-40)).toLowerCase()
}

function decodeString(hex) {
  if (!hex || hex === '0x') return ''
  const data = hex.startsWith('0x') ? hex.slice(2) : hex
  if (data.length < 128) return ''
  const length = Number(BigInt('0x' + data.slice(64, 128)))
  const bytes = data.slice(128, 128 + length * 2)
  const chars = []
  for (let i = 0; i < bytes.length; i += 2) chars.push(parseInt(bytes.slice(i, i + 2), 16))
  return new TextDecoder().decode(Uint8Array.from(chars))
}

async function call(address, selector) {
  return rpc('eth_call', [{ to: address, data: selector }, 'latest'])
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req)
    const user = await base44.auth.me().catch(error => (error.status === 401 ? null : Promise.reject(error)))
    if (!user?.email) return reject('请先登录', 401)

    const body = await req.json().catch(() => ({}))
    const checked = validateIssuanceForm({
      projectName: body.project_name,
      tokenName: body.token_name,
      symbol: body.symbol,
      description: body.description,
      assetType: body.asset_type,
      underlyingAsset: body.underlying_asset,
      totalSupply: body.total_supply,
      decimals: body.decimals,
      recipient: body.recipient_address,
      network: body.network || 'sepolia'
    })
    if (!checked.ok) return reject(Object.values(checked.errors)[0] || '发行参数不完整')

    const txHash = String(body.tx_hash || '').trim()
    const contractAddress = String(body.contract_address || '').trim().toLowerCase()
    if (!isTxHash(txHash)) return reject('交易哈希格式不正确')
    if (!isAddress(contractAddress)) return reject('合约地址格式不正确')

    const receipt = await rpc('eth_getTransactionReceipt', [txHash])
    if (!receipt) return reject('尚未在 Sepolia 上查到该交易，请等待确认后重试')
    if (receipt.status !== '0x1') return reject('链上交易失败，不能记为已铸造')
    if (!receipt.contractAddress || receipt.contractAddress.toLowerCase() !== contractAddress) {
      return reject('交易回执中的合约地址与提交内容不一致')
    }

    const code = await rpc('eth_getCode', [contractAddress, 'latest'])
    if (!code || code === '0x') return reject('该地址上没有合约代码')

    const form = checked.value
    const [nameHex, symbolHex, decimalsHex, supplyHex, ownerHex] = await Promise.all([
      call(contractAddress, SELECTORS.name),
      call(contractAddress, SELECTORS.symbol),
      call(contractAddress, SELECTORS.decimals),
      call(contractAddress, SELECTORS.totalSupply),
      call(contractAddress, SELECTORS.owner)
    ])

    const onchainName = decodeString(nameHex)
    const onchainSymbol = decodeString(symbolHex)
    const onchainDecimals = Number(decodeUint(decimalsHex))
    const onchainSupply = decodeUint(supplyHex)
    const expectedSupply = parseTokenAmount(form.totalSupply, form.decimals)
    if (onchainName !== form.tokenName || onchainSymbol !== form.symbol) {
      return reject('链上代币名称或符号与项目信息不一致')
    }
    if (onchainDecimals !== form.decimals || onchainSupply < expectedSupply) {
      return reject('链上精度或供应量与项目信息不一致')
    }

    const network = getNetwork('sepolia')
    const record = await base44.entities.RwaIssuance.create({
      user_email: user.email,
      project_name: form.projectName,
      token_name: form.tokenName,
      symbol: form.symbol,
      description: form.description,
      asset_type: form.assetType,
      underlying_asset: form.underlyingAsset,
      total_supply: form.totalSupply,
      decimals: form.decimals,
      recipient_address: form.recipient,
      owner_address: decodeAddress(ownerHex) || String(receipt.from || '').toLowerCase(),
      contract_address: contractAddress,
      tx_hash: txHash.toLowerCase(),
      network: 'sepolia',
      chain_id: network.chainId,
      status: 'minted',
      explorer_tx_url: network.explorerTx(txHash),
      explorer_address_url: network.explorerAddress(contractAddress)
    })

    return Response.json({ success: true, record })
  } catch (error) {
    if (error?.message === 'rpc_unavailable') {
      return reject('暂时无法连接 Sepolia RPC，发行记录未写入。请稍后用交易哈希重试保存', 503)
    }
    return reject('保存发行记录失败，请核对链上交易后再试', 500)
  }
}
