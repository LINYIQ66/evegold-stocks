import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import { AbiCoder, ContractFactory, id, zeroPadValue, ZeroHash } from 'ethers'

const source = readFileSync(new URL('../base44/functions/recordRwaIssuance/entry.ts', import.meta.url),'utf8')
  .replace(/^import .*@base44.*$/m, 'const createClientFromRequest = req => req.sdk')
  .replace('npm:ethers@6.18.0',import.meta.resolve('ethers'))
  .replaceAll('../../shared/',new URL('../base44/shared/',import.meta.url).href)
const handler = (await import('data:text/javascript;base64,' + Buffer.from(transformSync(source,{loader:'ts',format:'esm'}).code).toString('base64'))).default
const artifact = JSON.parse(readFileSync(new URL('../contracts/RwaToken.json', import.meta.url),'utf8'))
const owner = '0x'+'11'.repeat(20), recipient='0x'+'22'.repeat(20), address='0x'+'33'.repeat(20)
const hash = '0x'+'ab'.repeat(32), blockHash='0x'+'cd'.repeat(32)
const body = {
  user_email:'someone@example.test', owner_address:recipient, status:'pending',
  tx_hash:hash,contract_address:address,recipient_address:recipient,chain_id:11155111,network:'sepolia',
  token_name:'Demo',symbol:'DEMO',decimals:2,total_supply:'5.01',project_name:'Sample',
  description:'Project information',asset_type:'custom',underlying_asset:'Example'
}
const {data:input}=await new ContractFactory(artifact.abi,artifact.bytecode).getDeployTransaction(
  'Demo','DEMO',2,501n,recipient,'Sample','Project information','custom','Example')
function fixture(t) {
  const actor={role:'user',id:'a', email:'a@example.test',wallet_address:owner,wallet_bound_at:'2026-01-01'}
  const records=[], guards=[]
  const tx={from:owner,hash,blockHash,to:null,input}
  const receipt={from:owner,transactionHash:hash,blockHash,contractAddress:address,status:'0x1',logs:[
    {address,topics:[id('Transfer(address,address,uint256)'),ZeroHash,zeroPadValue(recipient,32)],data:AbiCoder.defaultAbiCoder().encode(['uint256'],[501n])}
  ]}
  const rpc={eth_chainId:'0xaa36a7',eth_getTransactionByHash:tx,eth_getTransactionReceipt:receipt}
  t.mock.method(globalThis,'fetch',async (_,opts)=>Response.json({result:rpc[JSON.parse(opts.body).method]}))
  const entities={
    User:{filter:async()=>[actor]},
    VerificationGuard:{
      create:async data=>{const row={...data,id:crypto.randomUUID()};guards.push(row);return row},
      filter:async()=>[...guards],delete:async key=>{guards.splice(guards.findIndex(g=>g.id===key),1)}
    },
    RwaIssuance:{filter:async()=>records,create:async data=>{records.push(data);return data}}
  }
  const sdk={auth:{me:async()=>actor},asServiceRole:{entities}}
  const run=async patch=>(await handler({sdk,json:async()=>({...body,...patch})})).json()
  return {actor,receipt,tx,rpc,records,guards,run}
}
test('only a canonical creation and exact mint can be recorded, never trusting caller identity',async t=>{
  const f=fixture(t)
  const result=await f.run()
  assert.equal(result.success,true,result.error)
  assert.equal(result.record.user_email,f.actor.email)
  assert.equal(result.record.owner_address,owner)
  assert.equal(result.record.status,'minted')
  assert.equal((await f.run()).success,true)
  assert.equal(f.records.length,1)
  assert.equal(f.guards.length,0)
})
test('rejects forged parameters, unrelated contracts, deployers, receipts, networks and suspended users',async t=>{
  const f=fixture(t)
  for(const patch of [{total_supply:'4.99'},{project_name:'Other'},{recipient_address:owner},{recipient_address:'0x'+'00'.repeat(20)},
    {network:'mainnet'},{chain_id:1},{total_supply:'1'.repeat(150)}]){
    assert.equal((await f.run(patch)).success,false)
  }
  for(const [object,key,value] of [[f.actor,'role','customer_viewer'],[f.actor,'account_status','suspended'],[f.actor,'wallet_bound_at',null],
    [f.tx,'from',recipient],[f.tx,'input','0xff'+input.slice(4)],[f.tx,'to',recipient],
    [f.receipt,'status','0x0'],[f.receipt,'blockHash',ZeroHash],[f.receipt,'logs',[]],
    [f.receipt.logs[0],'data',ZeroHash],[f.rpc,'eth_chainId','0x1']]){
    const saved=object[key]
    object[key]=value
    assert.equal((await f.run()).success,false,key)
    object[key]=saved
  }
  assert.equal(f.records.length,0)
})
test('parallel record requests cannot duplicate one transaction',async t=>{
  const f=fixture(t)
  await Promise.all([f.run(),f.run()])
  assert.ok(f.records.length<=1)
  assert.equal((await f.run()).success,true)
  assert.equal(f.records.length,1)
})
