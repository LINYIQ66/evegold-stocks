import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { watchWallets, walletDestination } from '../src/lib/walletDiscovery.js'

const announce = (target, provider, name) => target.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
  detail: {provider, info:{name}}
}))

test('wallet handoff links never include arbitrary destinations, credentials or query strings', () => {
  for (const value of ['Account', '/Account?token=private', 'https://example.org/', undefined, 'RwaIssuance#secret']) {
    assert.deepEqual(walletDestination(value), {
      url:'https://app.evemetal.com/Account', deepLink:'https://link.metamask.io/dapp/app.evemetal.com/Account'
    })
  }
  assert.equal(walletDestination('RwaIssuance').deepLink, 'https://link.metamask.io/dapp/app.evemetal.com/RwaIssuance')
})

test('wallet picker discovers multiple providers without requesting access and disposes listeners', () => {
  const target = new EventTarget()
  const a = {request:()=>assert.fail('must not prompt')}
  const b = {request:()=>assert.fail('must not prompt')}
  target.ethereum = {providers:[a,b], request:()=>assert.fail('wrong wallet')}
  target.addEventListener('eip6963:requestProvider', () => {
    announce(target,a,'Wallet A')
    announce(target,a,'Wallet A')
    announce(target,{},'Invalid')
  })
  let wallets = []
  const stop = watchWallets(target, list=>{wallets=list})
  assert.equal(wallets.length,2)
  assert.equal(wallets[0].provider,a)
  assert.equal(wallets[1].provider,b)
  announce(target,b,'Wallet B')
  assert.equal(wallets[1].name,'Wallet B')
  stop()
  announce(target,a,'Unused')
  assert.equal(wallets[0].name,'Wallet A')
})

test('an ordinary browser can open the picker without a wallet and accept late injection', () => {
  const target = new EventTarget()
  let wallets = []
  const stop = watchWallets(target, list=>{wallets=list})
  assert.equal(wallets.length,0)
  target.ethereum = {request:()=>assert.fail('must not prompt')}
  target.dispatchEvent(new Event('ethereum#initialized'))
  assert.equal(wallets[0].provider,target.ethereum)
  stop()
})

test('only the selected wallet receives the exact UTF-8 challenge and cancellation cannot bind', async () => {
  const address = '0x' + '11'.repeat(20)
  const origin = 'https://app.evemetal.com'
  const domain = 'app.evemetal.com'
  const nonce = 'a'.repeat(32)
  const message = domain+' wants you to sign in with your Ethereum account:\n'+address+'\n\nEVE 钱包\nURI: '+origin+'\nNonce: '+nonce
  let verifies=0
  const sdk = {functions:{invoke:async (name, data)=>{
    assert.equal(name,'walletAuth')
    if (data.action==='nonce') return {data:{success:true,message,address,nonce}}
    verifies++
    assert.equal(data.message,message)
    return {data:{success:true,verified:true,bound:true,address}}
  }}}
  const source = readFileSync(new URL('../src/lib/walletLogin.js',import.meta.url),'utf8')
    .replace(/^import .*$/m,'')
    .replaceAll('export function','function').replaceAll('export async function','async function')
  const login = Function('base44','window',source+'\nreturn loginWithInjectedWallet')(sdk, {
    location:{host:domain,origin},ethereum:{request:()=>assert.fail('default wallet was selected')}
  })
  let cancel=true
  const provider={request:async ({method,params})=>{
    if(method==='eth_requestAccounts')return [address]
    if(method==='eth_chainId')return '0x1'
    assert.equal(method,'personal_sign')
    assert.deepEqual(params,['0x'+Buffer.from(message).toString('hex'),address])
    if(cancel)throw {code:4001}
    return 'test-signature'
  }}
  await assert.rejects(login(provider), /已取消/)
  assert.equal(verifies,0)
  cancel=false
  assert.equal((await login(provider)).bound,true)
  assert.equal(verifies,1)
})
