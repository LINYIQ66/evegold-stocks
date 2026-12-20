import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import { Wallet } from 'ethers'
import {
  NONCE_TTL_MS,
  buildSiweMessage,
  createNonce,
  verifySiweSignature
} from '../base44/shared/walletAuth.js'

const wallet = new Wallet('0x' + '11'.repeat(32))
const other = new Wallet('0x' + '22'.repeat(32))

function challenge(overrides = {}) {
  const nonce = overrides.nonce || createNonce()
  const issuedAt = overrides.issuedAt || new Date().toISOString()
  const expiresAt = overrides.expiresAt || new Date(Date.now() + NONCE_TTL_MS).toISOString()
  const address = (overrides.address || wallet.address).toLowerCase()
  const record = {
    id: 'n1',
    nonce,
    address,
    domain: 'app.evemetal.com',
    uri: 'https://app.evemetal.com',
    chain_id: 1,
    expires_at: expiresAt,
    used: false,
    ...overrides.record
  }
  record.message = overrides.message || buildSiweMessage({
    domain: record.domain,
    address: record.address,
    uri: record.uri,
    chainId: record.chain_id,
    nonce: record.nonce,
    issuedAt,
    expirationTime: record.expires_at
  })
  return record
}

async function recover(message, signature) {
  const { verifyMessage } = await import('ethers')
  return verifyMessage(message, signature)
}

test('valid personal_sign challenge recovers and binds the signing address', async () => {
  const record = challenge()
  const signature = await wallet.signMessage(record.message)
  const result = await verifySiweSignature({
    record,
    message: record.message,
    signature,
    claimedAddress: wallet.address,
    recover
  })
  assert.equal(result.ok, true)
  assert.equal(result.address, wallet.address.toLowerCase())
})

test('a bad signature is rejected', async () => {
  const record = challenge()
  const signature = await other.signMessage(record.message)
  const result = await verifySiweSignature({
    record,
    message: record.message,
    signature,
    claimedAddress: wallet.address,
    recover
  })
  assert.equal(result.ok, false)
  assert.match(result.error, /不匹配|无效/)
})

test('a tampered signature is rejected', async () => {
  const record = challenge()
  const result = await verifySiweSignature({
    record,
    message: record.message,
    signature: '0x' + 'ab'.repeat(65),
    claimedAddress: wallet.address,
    recover
  })
  assert.equal(result.ok, false)
})

test('a connected address without a signature is not proof of login', async () => {
  const record = challenge()
  const result = await verifySiweSignature({
    record,
    message: record.message,
    signature: '',
    claimedAddress: wallet.address,
    recover
  })
  assert.equal(result.ok, false)
})

test('expired nonces are rejected', async () => {
  const expiresAt = new Date(Date.now() - 1000).toISOString()
  const record = challenge({ expiresAt, issuedAt: new Date(Date.now() - 10_000).toISOString() })
  const signature = await wallet.signMessage(record.message)
  const result = await verifySiweSignature({
    record,
    message: record.message,
    signature,
    claimedAddress: wallet.address,
    recover
  })
  assert.equal(result.ok, false)
  assert.match(result.error, /过期/)
})

test('used nonces cannot be replayed', async () => {
  const record = challenge({ record: { used: true } })
  const signature = await wallet.signMessage(record.message)
  const result = await verifySiweSignature({
    record,
    message: record.message,
    signature,
    claimedAddress: wallet.address,
    recover
  })
  assert.equal(result.ok, false)
  assert.match(result.error, /已使用/)
})

const source = readFileSync(new URL('../base44/functions/walletAuth/entry.ts', import.meta.url), 'utf8')
const compiled = transformSync(
  source
    .replace('../../shared/verificationGuard.js', new URL('../base44/shared/verificationGuard.js', import.meta.url).href)
    .replace('../../shared/walletAuth.js', new URL('../base44/shared/walletAuth.js', import.meta.url).href)
    .replace(/^import .*@base44.*$/m, 'const createClientFromRequest = req => req.sdk')
    .replace(/^import .*ethers.*$/m, 'const {getAddress, verifyMessage} = globalThis.__ethers'),
  { loader: 'ts', format: 'esm' }
).code
globalThis.__ethers = await import('ethers')
const walletAuth = (await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'))).default


function fixture(actor = null) {
  const nonces = []
  const users = [{ id: 'u1', updated_date: 'v1', email: 'a@example.test', wallet_address: null }]
  const db = {
    VerificationGuard: {create: async () => ({id:'g'}), filter: async () => [{id:'g'}], delete: async () => {}},
    WalletAuthNonce: {
      create: async data => {
        const row = { ...data, id: 'n' + (nonces.length + 1) }
        nonces.push(row)
        return row
      },
      filter: async ({ nonce }) => nonces.filter(row => row.nonce === nonce),
      get: async id => nonces.find(row => row.id === id),
      updateMany: async (query, change) => {
        const row = nonces.find(item => item.id === query.id && item.used === query.used)
        if (!row) return { updated: 0 }
        Object.assign(row, change.$set)
        return { updated: 1 }
      }
    },
    User: {
      filter: async query => users.filter(user => Object.entries(query).every(([key, value]) => user[key] === value)),
      updateMany: async () => { throw Error('Bulk user update not allowed') },
      update: async (id, patch) => {
        const user = users.find(item => item.id === id)
        Object.assign(user, patch)
        return {updated:1}
      }
    }
  }
  const sdk = {
    auth: { me: async () => { if (!actor) { const err = new Error('auth'); err.status = 401; throw err } return actor } },
    asServiceRole: { entities: db }
  }
  return {
    nonces, db,
    users,
    run: async (body, origin='https://app.evemetal.com') => (await walletAuth({ sdk, headers:new Headers({origin}), json: async () => body })).json()
  }
}

test('walletAuth issues a nonce, accepts one valid signature, then rejects replay', async () => {
  const app = fixture({ id: 'u1', email: 'a@example.test', account_status: 'active' })
  const issued = await app.run({
    action: 'nonce',
    address: wallet.address,
    domain: 'app.evemetal.com',
    uri: 'https://app.evemetal.com',
    chainId: 1
  })
  assert.equal(issued.success, true)
  const signature = await wallet.signMessage(issued.message)
  const first = await app.run({
    action: 'verify',
    nonce: issued.nonce,
    message: issued.message,
    signature,
    address: wallet.address
  })
  assert.equal(first.success, true)
  assert.equal(first.verified, true)
  assert.equal(first.bound, true)
  assert.equal(first.sessionCreated, false)
  assert.equal(app.users[0].wallet_address, wallet.address.toLowerCase())

  const replay = await app.run({
    action: 'verify',
    nonce: issued.nonce,
    message: issued.message,
    signature,
    address: wallet.address
  })
  assert.equal(replay.success, false)
  assert.match(replay.error, /已使用/)
})

test('walletAuth rejects a bad signature and does not bind the address', async () => {
  const app = fixture({ id: 'u1', email: 'a@example.test', account_status: 'active' })
  const issued = await app.run({
    action: 'nonce',
    address: wallet.address,
    domain: 'app.evemetal.com',
    uri: 'https://app.evemetal.com',
    chainId: 1
  })
  const signature = await other.signMessage(issued.message)
  const result = await app.run({
    action: 'verify',
    nonce: issued.nonce,
    message: issued.message,
    signature,
    address: wallet.address
  })
  assert.equal(result.success, false)
  assert.equal(app.users[0].wallet_address, null)
  assert.equal(app.nonces[0].used, false)
})

test('verified wallet ownership without a Base44 session does not mint login', async () => {
  const app = fixture(null)
  const issued = await app.run({
    action: 'nonce',
    address: wallet.address,
    domain: 'app.evemetal.com',
    uri: 'https://app.evemetal.com',
    chainId: 1
  })
  const signature = await wallet.signMessage(issued.message)
  const result = await app.run({
    action: 'verify',
    nonce: issued.nonce,
    message: issued.message,
    signature,
    address: wallet.address
  })
  assert.equal(result.success, true)
  assert.equal(result.verified, true)
  assert.equal(result.sessionCreated, false)
  assert.equal(result.sessionBlocked, true)
  assert.equal(app.users[0].wallet_address, null)
})

const challengeInput = {action:'nonce',address:wallet.address,domain:'app.evemetal.com',uri:'https://app.evemetal.com',chainId:1}
const proofFor = async app => {
  const issued=await app.run(challengeInput)
  return {action:'verify',nonce:issued.nonce,message:issued.message,signature:await wallet.signMessage(issued.message),address:wallet.address}
}
test('walletAuth blocks foreign origins, malformed network ids and suspended users',async()=>{
  const app=fixture()
  for(const change of [{uri:'http://app.evemetal.com'},{uri:'https://example.com',domain:'example.com'},{chainId:'0x1garbage'}]){
    assert.equal((await app.run({...challengeInput,...change})).success,false)
  }
  assert.equal((await app.run(challengeInput,'https://example.com')).success,false)
  assert.equal((await fixture({id:'u1',email:'a@example.test',account_status:'suspended'}).run(challengeInput)).success,false)
  assert.equal(app.nonces.length,0)
})
test('nonce cannot move to another account and verification cannot overwrite a wallet',async()=>{
  const actor={id:'u1',email:'a@example.test'}
  const app=fixture(actor)
  const proof=await proofFor(app)
  actor.id='u2'
  assert.equal((await app.run(proof)).success,false)
  actor.id='u1'
  app.users[0].wallet_address=other.address.toLowerCase()
  assert.equal((await app.run(proof)).success,false)
  assert.equal(app.users[0].wallet_address,other.address.toLowerCase())
})
test('only one parallel signature verification can succeed and guest proofs reveal no binding',async()=>{
  const app=fixture()
  app.db.User.filter=()=>{throw Error('guest lookup')}
  const proof=await proofFor(app)
  const results=await Promise.all([app.run(proof),app.run(proof)])
  assert.equal(results.filter(r=>r.success).length,1)
  assert.ok(results.every(r=>!('bound' in r)))
})
test('no non-atomic fallback is used if conditional writes are unavailable',async()=>{
  const app=fixture({id:'u1',email:'a@example.test'})
  delete app.db.WalletAuthNonce.updateMany
  assert.equal((await app.run(await proofFor(app))).success,false)
  assert.equal(app.users[0].wallet_address,null)
})
