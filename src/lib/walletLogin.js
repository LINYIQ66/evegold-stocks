import { base44 } from '@/api/base44Client'

const WALLET_SESSION_KEY = 'eve_wallet_siwe_address'

export function getInjectedProvider() {
  if (typeof window === 'undefined') return null
  return window.ethereum || null
}

export function readWalletLoginAddress() {
  try {
    return sessionStorage.getItem(WALLET_SESSION_KEY)
  } catch {
    return null
  }
}

export function rememberWalletLoginAddress(address) {
  try {
    if (address) sessionStorage.setItem(WALLET_SESSION_KEY, address)
    else sessionStorage.removeItem(WALLET_SESSION_KEY)
  } catch {
    // Ignore storage failures; the address display is not an auth session.
  }
}

function walletError(error, fallback) {
  if (error?.code === 4001 || error?.code === 'ACTION_REJECTED') return '已取消钱包签名'
  if (typeof error?.message === 'string' && error.message) return error.message
  return fallback
}

async function invokeWalletAuth(payload) {
  const { data } = await base44.functions.invoke('walletAuth', payload).catch(err => {
    throw new Error(err?.response?.data?.error || '钱包验证暂时不可用')
  })
  if (!data?.success) throw new Error(data?.error || '钱包登录失败')
  return data
}

export async function connectInjectedWallet() {
  const ethereum = getInjectedProvider()
  if (!ethereum?.request) {
    throw new Error('未检测到钱包。请安装 MetaMask 或其他注入 window.ethereum 的浏览器钱包。')
  }
  try {
    const accounts = await ethereum.request({ method: 'eth_requestAccounts' })
    const address = Array.isArray(accounts) ? accounts[0] : null
    if (!address) throw new Error('钱包未返回地址')
    const chainIdHex = await ethereum.request({ method: 'eth_chainId' })
    return { ethereum, address, chainId: chainIdHex }
  } catch (error) {
    throw new Error(walletError(error, '连接钱包失败'))
  }
}

export async function signWalletLogin({ address, chainId, ethereum }) {
  if (window.location.origin !== 'https://app.evemetal.com') throw new Error('请在 https://app.evemetal.com 验证钱包')
  const domain = window.location.host
  const uri = window.location.origin
  const challenge = await invokeWalletAuth({
    action: 'nonce',
    address,
    domain,
    uri,
    chainId
  })
  if (!challenge.message?.startsWith(domain + ' wants you to sign in with your Ethereum account:') ||
      challenge.address !== address.toLowerCase() || !challenge.message.includes('URI: ' + uri) ||
      !challenge.message.includes('Nonce: ' + challenge.nonce)) throw new Error('验证请求不匹配')
  let signature
  try {
    signature = await ethereum.request({
      method: 'personal_sign',
      params: [challenge.message, address]
    })
  } catch (error) {
    throw new Error(walletError(error, '钱包签名失败'))
  }
  const verified = await invokeWalletAuth({
    action: 'verify',
    nonce: challenge.nonce,
    message: challenge.message,
    signature,
    address
  })
  if (verified.verified && verified.address) rememberWalletLoginAddress(verified.address)
  return verified
}

export async function loginWithInjectedWallet() {
  const connected = await connectInjectedWallet()
  return signWalletLogin(connected)
}

export function formatWalletAddress(address) {
  if (typeof address !== 'string' || address.length < 10) return address || ''
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}
