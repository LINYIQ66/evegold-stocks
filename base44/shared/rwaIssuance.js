export const RWA_ASSET_TYPES = [
  { id: 'gold_precious_metals', label: '黄金及贵金属', labelEn: 'Gold and precious metals' },
  { id: 'commodities', label: '其他大宗商品', labelEn: 'Other commodities' },
  { id: 'real_estate', label: '房地产', labelEn: 'Real estate' },
  { id: 'funds_treasuries', label: '基金 / 国债', labelEn: 'Funds and treasuries' },
  { id: 'custom', label: '自定义项目', labelEn: 'Custom project' }
]

export const RWA_NETWORKS = {
  sepolia: {
    id: 'sepolia',
    name: 'Sepolia',
    chainId: 11155111,
    chainIdHex: '0xaa36a7',
    rpcUrls: [
      'https://ethereum-sepolia-rpc.publicnode.com',
      'https://rpc.sepolia.org',
      'https://1rpc.io/sepolia'
    ],
    explorerTx: hash => `https://sepolia.etherscan.io/tx/${hash}`,
    explorerAddress: address => `https://sepolia.etherscan.io/address/${address}`,
    nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18 }
  },
  localhost: {
    id: 'localhost',
    name: 'Local chain',
    chainId: 1337,
    chainIdHex: '0x539',
    rpcUrls: ['http://127.0.0.1:8545'],
    explorerTx: () => '',
    explorerAddress: () => '',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }
  }
}

export const DEFAULT_RWA_NETWORK = 'sepolia'

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/
const TX_RE = /^0x[0-9a-fA-F]{64}$/
const SYMBOL_RE = /^[A-Z0-9]{2,11}$/
const AMOUNT_RE = /^(?:0|[1-9]\d*)(?:\.\d+)?$/

export function isAddress(value) {
  return typeof value === 'string' && ADDRESS_RE.test(value) && !/^0x0{40}$/i.test(value)
}

export function isTxHash(value) {
  return typeof value === 'string' && TX_RE.test(value)
}

export function normalizeAddress(value) {
  return isAddress(value) ? value.toLowerCase() : ''
}

export function assetTypeIds() {
  return RWA_ASSET_TYPES.map(item => item.id)
}

export function getNetwork(networkId = DEFAULT_RWA_NETWORK) {
  return RWA_NETWORKS[networkId] || null
}

export function parseTokenAmount(amount, decimals) {
  const text = String(amount ?? '').trim()
  const places = Number(decimals)
  if (!Number.isInteger(places) || places < 0 || places > 18) {
    throw new Error('小数位数必须是 0 到 18 的整数')
  }
  if (text.length > 98 || !AMOUNT_RE.test(text)) throw new Error('铸造数量格式不正确')
  const [whole, fraction = ''] = text.split('.')
  if (fraction.length > places) throw new Error('铸造数量的小数位超过代币精度')
  const padded = (fraction + '0'.repeat(places)).slice(0, places)
  const raw = BigInt(whole + padded)
  if (raw <= 0n) throw new Error('铸造数量必须大于 0')
  if (raw >= (1n << 256n)) throw new Error('铸造数量超出合约上限')
  return raw
}

export function validateIssuanceForm(input = {}) {
  const errors = {}
  const projectName = String(input.projectName ?? '').trim()
  const tokenName = String(input.tokenName ?? input.projectName ?? '').trim()
  const symbol = String(input.symbol ?? '').trim().toUpperCase()
  const description = String(input.description ?? '').trim()
  const assetType = String(input.assetType ?? '').trim()
  const underlyingAsset = String(input.underlyingAsset ?? '').trim()
  const totalSupply = String(input.totalSupply ?? '').trim()
  const decimals = /^(0|[1-9]|1[0-8])$/.test(String(input.decimals)) ? Number(input.decimals) : NaN
  const recipient = String(input.recipient ?? '').trim()
  const network = String(input.network ?? DEFAULT_RWA_NETWORK).trim() || DEFAULT_RWA_NETWORK

  if (projectName.length < 2 || projectName.length > 80) errors.projectName = '项目名称需要 2 到 80 个字符'
  if (tokenName.length < 1 || tokenName.length > 64) errors.tokenName = '代币名称需要 1 到 64 个字符'
  if (!SYMBOL_RE.test(symbol)) errors.symbol = '代币符号需为 2 到 11 位大写字母或数字'
  if (description.length < 8 || description.length > 2000) errors.description = '项目介绍需要 8 到 2000 个字符'
  if (!assetTypeIds().includes(assetType)) errors.assetType = '请选择资产类型'
  if (underlyingAsset.length < 2 || underlyingAsset.length > 500) errors.underlyingAsset = '请填写底层资产说明'
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) errors.decimals = '小数位数必须是 0 到 18 的整数'
  if (!isAddress(recipient)) errors.recipient = '接收地址必须是 0x 开头的 40 位十六进制地址'
  if (network !== 'sepolia') errors.network = '当前仅支持 Sepolia 测试网发行'

  try {
    parseTokenAmount(totalSupply, Number.isInteger(decimals) ? decimals : 18)
  } catch (error) {
    errors.totalSupply = error.message
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: {
      projectName,
      tokenName,
      symbol,
      description,
      assetType,
      underlyingAsset,
      totalSupply,
      decimals,
      recipient,
      network: 'sepolia'
    }
  }
}

export function issuanceRecordFromReceipt(form, receipt) {
  const network = getNetwork('sepolia')
  return {
    user_email: form.userEmail,
    project_name: form.projectName,
    token_name: form.tokenName,
    symbol: form.symbol,
    description: form.description,
    asset_type: form.assetType,
    underlying_asset: form.underlyingAsset,
    total_supply: form.totalSupply,
    decimals: form.decimals,
    recipient_address: form.recipient,
    owner_address: receipt.ownerAddress,
    contract_address: receipt.contractAddress,
    tx_hash: receipt.txHash,
    network: 'sepolia',
    chain_id: network.chainId,
    status: 'minted',
    explorer_tx_url: network.explorerTx(receipt.txHash),
    explorer_address_url: network.explorerAddress(receipt.contractAddress)
  }
}
