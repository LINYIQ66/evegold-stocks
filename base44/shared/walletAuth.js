export const NONCE_TTL_MS = 5 * 60 * 1000
export const SIWE_STATEMENT = 'Verify your Ethereum wallet for EVE FINANCE. This request will not trigger a blockchain transaction or cost gas.'

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/
const NONCE_RE = /^[0-9a-f]{32}$/
const DOMAIN_RE = /^[A-Za-z0-9.-]+(?::\d{1,5})?$/

export function normalizeAddress(value) {
  if (typeof value !== 'string' || !ADDRESS_RE.test(value.trim())) return null
  return value.trim().toLowerCase()
}

export function isNonce(value) {
  return typeof value === 'string' && NONCE_RE.test(value)
}

export function createNonce(randomBytes) {
  const bytes = randomBytes || crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

export function sanitizeDomain(value) {
  if (typeof value !== 'string') return null
  const domain = value.trim().toLowerCase()
  if (!domain || domain.length > 253 || !DOMAIN_RE.test(domain)) return null
  return domain
}

export function sanitizeUri(value, domain) {
  if (typeof value !== 'string' || !domain) return null
  try {
    const uri = new URL(value)
    if (uri.protocol !== 'https:' && uri.protocol !== 'http:') return null
    if (uri.host.toLowerCase() !== domain) return null
    return uri.origin
  } catch {
    return null
  }
}

export function sanitizeChainId(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^(0x[0-9a-fA-F]+|[1-9][0-9]*)$/.test(value))) return null
  const chainId = typeof value === 'string' && value.startsWith('0x')
    ? Number.parseInt(value, 16)
    : Number(value)
  if (!Number.isInteger(chainId) || chainId <= 0 || chainId > 2 ** 53 - 1) return null
  return chainId
}

function statementFor(actorId) {
  return actorId === "guest" ? SIWE_STATEMENT : 'Bind this wallet to EVE FINANCE account ' + actorId + '. No transaction or gas fee.'
}

export function buildSiweMessage({ domain, address, uri, chainId, nonce, issuedAt, expirationTime, actorId = "guest" }) {
  const checksumless = normalizeAddress(address)
  if (!domain || !checksumless || !uri || !chainId || !isNonce(nonce) || !issuedAt || !expirationTime) {
    throw new Error('invalid_challenge')
  }
  return [
    `${domain} wants you to sign in with your Ethereum account:`,
    address,
    '',
    statementFor(actorId),
    '',
    `URI: ${uri}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expirationTime}`
  ].join('\n')
}

export function parseSiweMessage(message, actorId = "guest") {
  const statement = statementFor(actorId)
  if (typeof message !== 'string') return null
  const lines = message.split('\n')
  if (lines.length !== 11) return null
  const header = lines[0].match(/^(.+) wants you to sign in with your Ethereum account:$/)
  const address = normalizeAddress(lines[1])
  if (!header || !address || lines[2] !== '' || lines[3] !== statement || lines[4] !== '') return null
  const uri = lines[5].startsWith('URI: ') ? lines[5].slice(5) : null
  const version = lines[6] === 'Version: 1'
  const chainId = lines[7].startsWith('Chain ID: ') ? sanitizeChainId(lines[7].slice(10)) : null
  const nonce = lines[8].startsWith('Nonce: ') ? lines[8].slice(7) : null
  const issuedAt = lines[9].startsWith('Issued At: ') ? lines[9].slice(11) : null
  const expirationTime = lines[10].startsWith('Expiration Time: ') ? lines[10].slice(17) : null
  if (!uri || !version || !chainId || !isNonce(nonce) || !issuedAt || !expirationTime) return null
  return {
    domain: header[1],
    address,
    uri,
    chainId,
    nonce,
    issuedAt,
    expirationTime
  }
}

export function nonceExpiryIso(now = Date.now()) {
  return new Date(now + NONCE_TTL_MS).toISOString()
}

export function isExpired(expiresAt, now = Date.now()) {
  const ts = Date.parse(expiresAt)
  return !Number.isFinite(ts) || ts <= now
}

export function assertNonceRecord(record, now = Date.now()) {
  if (!record || !isNonce(record.nonce) || typeof record.message !== 'string') {
    return { ok: false, error: '登录挑战无效' }
  }
  if (record.used) return { ok: false, error: '登录挑战已使用，请重新签名' }
  if (isExpired(record.expires_at, now)) return { ok: false, error: '登录挑战已过期，请重新签名' }
  return { ok: true }
}

export async function verifySiweSignature({ record, message, signature, claimedAddress, recover, now = Date.now() }) {
  const nonceCheck = assertNonceRecord(record, now)
  if (!nonceCheck.ok) return nonceCheck
  if (typeof message !== 'string' || message !== record.message) {
    return { ok: false, error: '签名内容与服务器挑战不一致' }
  }
  if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    return { ok: false, error: '签名无效' }
  }
  const parsed = parseSiweMessage(message, record.actor_id)
  if (!parsed) return { ok: false, error: '签名内容无效' }
  if (parsed.nonce !== record.nonce) return { ok: false, error: '登录挑战不匹配' }
  if (normalizeAddress(record.address) !== parsed.address) {
    return { ok: false, error: '签名地址与挑战地址不一致' }
  }
  if (parsed.domain !== record.domain || parsed.uri !== record.uri || parsed.chainId !== record.chain_id) {
    return { ok: false, error: '签名内容与服务器挑战不一致' }
  }
  if (isExpired(parsed.expirationTime, now) || parsed.expirationTime !== record.expires_at) {
    return { ok: false, error: '登录挑战已过期，请重新签名' }
  }
  let recovered
  try {
    recovered = normalizeAddress(await recover(message, signature))
  } catch {
    return { ok: false, error: '签名无效' }
  }
  if (!recovered) return { ok: false, error: '签名无效' }
  const claimed = claimedAddress == null || claimedAddress === '' ? recovered : normalizeAddress(claimedAddress)
  if (!claimed || claimed !== recovered || claimed !== parsed.address) {
    return { ok: false, error: '签名与钱包地址不匹配' }
  }
  return { ok: true, address: recovered, parsed }
}

export function shortAddress(address) {
  const normalized = normalizeAddress(address)
  if (!normalized) return ''
  return `${normalized.slice(0, 6)}…${normalized.slice(-4)}`
}
