import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { transformSync } from 'esbuild'
const source=p=>readFileSync(new URL('../base44/'+p,import.meta.url),'utf8')
const schema=n=>JSON.parse(source('entities/'+n+'.jsonc'))
test('sensitive entities have explicit CRUD access policies',()=>{
  for(const name of ['Loan','Stake','Transaction','PhysicalRedemption','AuditLog','FundRequest','SupportTicket','Company','SecuredLoan','WalletPosting','RwaIssuance','WalletAuthNonce','VerificationGuard']){
    const {rls}=schema(name)
    if (['RwaIssuance','WalletAuthNonce','VerificationGuard'].includes(name)) {
      for (const op of ['create','update','delete']) assert.equal(rls[op], false)
      if (name === 'RwaIssuance') assert.equal(rls.read.$or[1]['data.user_email'], '{{user.email}}')
      else assert.equal(rls.read, false)
      continue
    }
    if(name==='AuditLog'){
      assert.equal(rls.update,false)
      assert.equal(rls.delete,false)
      assert.equal(rls.read.user_condition.role,'admin')
      assert.equal(rls.create.user_condition.role,'admin')
      continue
    }
    for(const op of ['create','read','update','delete'])assert.ok(rls[op] && Object.keys(rls[op]).length,name+' '+op)
    assert.equal(rls.update.user_condition.role,'admin')
    assert.equal(rls.delete.user_condition.role,'admin')
  }
  assert.equal(schema('SystemSetting').rls.create.user_condition.role,'admin')
  assert.equal(schema('FundRequest').rls.create.$and[0]['data.user_email'],'{{user.email}}')
})
test('balances cannot be supplied on signup or updated via profile',()=>{
  for(const field of ['wallet_balances','locked_balances']){
    assert.deepEqual(schema('User').properties[field].rls,{create:false,update:false})
  }
})
test('wallet address cannot be written by the user profile',()=>{
  for(const field of ['wallet_address','wallet_bound_at']){
    assert.equal(schema('User').properties[field].rls.create,false)
    assert.equal(schema('User').properties[field].rls.update,false)
  }
})
test('all handlers parse and check identity',()=>{
  for(const name of readdirSync(new URL('../base44/functions/',import.meta.url))){
    const s=source('functions/'+name+'/entry.ts')
    transformSync(s,{loader:'ts'})
    assert.match(s,/auth\.me\(/,name)
  }
})
const compile=async name=>{
  const code=transformSync(source('functions/'+name+'/entry.ts').replace('../../shared/statement.js',new URL('../base44/shared/statement.js',import.meta.url).href).replace('../../shared/posting.js',new URL('../base44/shared/posting.js',import.meta.url).href).replace(/^import .*@base44.*$/m,'const createClientFromRequest = req => req.sdk'),{loader:'ts',format:'esm'}).code
  return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
}
const wallet=await compile('walletOperation')
function fixture(actor, metalSource='spot'){
  const records={wallet_balances:{gold:4,usd:150},locked_balances:{},updated_date:'one',id:'1',email:'a@example.test'}
  const updates=[]
  const admin={User:{filter:()=>[records],updateMany:async(q,change)=>{updates.push(change.$set);return {updated:1}}},
    FundRequest:{get:()=>({created_by:'b@example.test',user_email:records.email,status:'pending'})},
    Stake:{create:data=>({...data,id:'s'}),update:()=>{}},Transaction:{create:()=>{}}}
  const sdk={auth:{me:async()=>actor},asServiceRole:{entities:admin},functions:{invoke:async()=>({data:{success:true,metalSource,prices:{gold:2000}}})}}
  return {updates,admin,run:async body=>(await wallet({sdk,json:async()=>body})).json()}
}
test('anonymous and non-admin reviews cannot write; mismatch rejected even for admin',async()=>{
  for(const actor of [null,{email:'a@example.test'},{role:'admin',email:'admin@example.test'}]){
    const f=fixture(actor)
    assert.equal((await f.run({action:'review',id:'r',status:'approved'})).success,false)
    assert.equal(f.updates.length,0)
  }
})
test('stake debits only available units and preserves other account values',async()=>{
  const f=fixture({email:'a@example.test'})
  assert.equal((await f.run({action:'stake',asset:'gold',units:5})).success,false)
  assert.equal((await f.run({action:'stake',asset:'gold',units:2})).success,true)
  assert.deepEqual(f.updates,[{wallet_balances:{gold:2,usd:150},locked_balances:{gold:2}}])
})
test('KYC form only writes approved profile keys and pending status',async()=>{
  const f=fixture({email:'a@example.test'})
  assert.equal((await f.run({action:'kyc',profile:{nationality:'SG',kyc_status:'approved',role:'admin'}})).success,true)
  assert.deepEqual(f.updates,[{nationality:'SG',kyc_status:'pending'}])
})

import vm from 'node:vm'
for(const name of readdirSync(new URL('../base44/functions/',import.meta.url))){
  if(name==='walletAuth') continue
  test('unauthenticated request is rejected by '+name,async()=>{
    let reached=false
    const forbidden=()=>{ reached=true;throw Error('unexpected privileged operation') }
    const fake={
      auth:{me:async()=>null},
      get asServiceRole(){return forbidden()},
      get entities(){return forbidden()},
      get integrations(){return forbidden()}
    }
    const context={
      Response,Request,URL,URLSearchParams,Headers,console:{error(){},log(){},warn(){}},
      createClientFromRequest:()=>fake,useAveBudget:()=>{},fetch:forbidden,
      secrets:{get:()=>undefined},Deno:{serve:handler=>{context.handler=handler},env:{get:()=>undefined}},
      exports:{},module:{exports:{}}
    }
    const code=source('functions/'+name+'/entry.ts').replace(/^import .*$/gm,'')
    vm.runInNewContext(transformSync(code,{loader:'ts',format:'cjs'}).code,context)
    const run=context.handler || context.module.exports.default
    const result=await run(new Request('https://example.invalid/',{method:'POST',body:'{}'}))
    assert.equal(reached,false)
    if (![401,403].includes(result.status)){
      const data=await result.json()
      assert.ok(data.success===false && /登录|审核中|unauthorized|forbidden|auth/i.test(data.error),name+' '+result.status+' '+data.error)
    }
  })
}

test('unauthenticated walletAuth can issue a challenge but cannot bind a wallet or mint a session',async()=>{
  const sourceText=source('functions/walletAuth/entry.ts')
  assert.match(sourceText,/auth\.me\(/)
  assert.match(sourceText,/sessionCreated: false/)
  assert.match(sourceText,/base44_cannot_mint_session/)
})

test('market, limit and pending order paths use the same settlement allowlist',()=>{
  for(const entry of ['executeStockTrade','executeLimitOrders','walletOperation']){
    const s=source('functions/'+entry+'/entry.ts')
    assert.ok(s.includes("['USD','USDT'].includes(currency)"),entry)
    assert.ok(s.includes('.includes(symbol)'),entry)
  }
})
test('backend responses do not pass through exception details',()=>{
  for(const entry of readdirSync(new URL('../base44/functions/',import.meta.url))){
    const s=source('functions/'+entry+'/entry.ts')
    assert.doesNotMatch(s,/error:\s*(?:error|err|e)\.message|\$\{errText\}/,entry)
  }
})

test('notifications require an admin and only use verified stored recipients and templates',async()=>{
  const sent=[]
  const sdk={auth:{me:()=>({role:'user',email:'actor@example.test'})},asServiceRole:{entities:{
    User:{get:id=>({id,email:'customer@example.test',kyc_status:'approved'})},
    SupportTicket:{get:id=>({id,user_email:'customer@example.test',created_by:'other@example.test',admin_response:'secret'})}
  }},integrations:{Core:{SendEmail:data=>sent.push(data)}}}
  const run=async action=>(await wallet({sdk,json:()=>({id:'123',action,to:'spoof@example.test',body:'bad'})})).json()
  assert.equal((await run('notifyKyc')).success,false)
  sdk.auth.me=()=>({role:'admin',email:'actor@example.test'})
  assert.equal((await run('notifyTicket')).success,false)
  assert.equal((await run('notifyKyc')).success,true)
  assert.equal(sent.length,1)
  assert.equal(sent[0].to,'customer@example.test')
  assert.ok(!sent[0].body.includes('bad'))
})

test('ETF quotes cannot fund a loan or stake and review notes stay private', async()=>{
  assert.deepEqual(schema('ListedToken').rls.read,{user_condition:{role:'admin'}})
  const f=fixture({email:'a@example.test'},'etf_proxy')
  for (const action of ['stake','metalLoan']) {
    assert.equal((await f.run({action,asset:'gold',units:1,currency:'usd',amount:100})).success,false)
  }
  assert.deepEqual(f.updates,[])
  assert.doesNotMatch(source('functions/executeSwap/entry.ts'), /GLD|PPLT|PALL|SLV/)
})
test('only an owner can edit an unshipped physical order at the reviewed version', async()=>{
  const f=fixture({email:'a@example.test'})
  const row={id:'p',status:'processing',updated_date:'v1',user_email:'a@example.test'}
  const writes=[]
  f.admin.PhysicalRedemption={get:()=>row,updateMany:(q,patch)=>{writes.push([q,patch]);return {updated:1}}}
  const body={action:'delivery',id:'p',address:' Address ',notes:'note',version:'v1',status:'shipped'}
  for(const changes of [{status:'shipped'},{tracking_number:'sent'},{updated_date:'v2'},{user_email:'other@example.test'}]){
    f.admin.PhysicalRedemption.get=()=>({...row,...changes})
    assert.equal((await f.run(body)).success,false)
  }
  f.admin.PhysicalRedemption.get=()=>row
  assert.equal((await f.run(body)).success,true)
  assert.equal(writes.length,1)
  assert.deepEqual(writes[0][0],{id:'p',user_email:'a@example.test',status:'processing',updated_date:'v1'})
  assert.equal(writes[0][1].$set.delivery_address,'Address')
  assert.equal(writes[0][1].$set.status,undefined)
})
test('wallet history reads all pages and excludes another owner even when created by current user',async()=>{
  const email='a@example.test'
  const rows=Array.from({length:501},(_,id)=>({id,user_email:email}))
  const sdk={auth:{me:async()=>({email,id:'u'})},asServiceRole:{entities:{Transaction:{
    filter:async(q,sort,limit,skip)=> q.user_email ? rows.slice(skip,skip+limit) :
      [{id:0,user_email:email},{id:502,user_email:'b@example.test',created_by:email},{id:503,created_by_id:'u'}]
  }}}}
  let handler
  const code=source('functions/getUserTransactions/entry.ts').replace(/^import .*$/gm,'')
  vm.runInNewContext(code,{Deno:{serve:f=>{handler=f}},Response,createClientFromRequest:()=>sdk})
  const {transactions}=await (await handler({})).json()
  assert.equal(transactions.length,502)
  assert.equal(transactions.some(t=>t.id===502),false)
})
