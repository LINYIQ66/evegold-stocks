import test from 'node:test'
import { customerTransaction } from '../base44/shared/statement.js'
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
  const code=transformSync(source('functions/'+name+'/entry.ts').replace('../../shared/fxFeed.js',new URL('../base44/shared/fxFeed.js',import.meta.url).href).replace('../../shared/stakeLedger.js',new URL('../base44/shared/stakeLedger.js',import.meta.url).href).replace('../../shared/forex.js',new URL('../base44/shared/forex.js',import.meta.url).href).replace('../../shared/kyc.js',new URL('../base44/shared/kyc.js',import.meta.url).href).replace('../../shared/statement.js',new URL('../base44/shared/statement.js',import.meta.url).href).replace('../../shared/posting.js',new URL('../base44/shared/posting.js',import.meta.url).href).replaceAll('../../shared/',new URL('../base44/shared/',import.meta.url).href).replace(/^import .*@base44.*$/m,'const createClientFromRequest = req => req.sdk'),{loader:'ts',format:'esm'}).code
  return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
}
const wallet=await compile('walletOperation')
function fundingFixture() {
  const account={id:'user1',email:'deposit@example.test',updated_date:'v1',
    wallet_balances:{sgd:25,usd:35},locked_balances:{sgd:10}}
  const actor={email:'ops@example.test',role:'admin'}
  const table=()=>{
    const rows=[]
    return {rows,create:async data=>{const row={...data,id:String(rows.length)};rows.push(row);return {...row}},
      get:async id=>({...rows[id]}),update:async(id,data)=>Object.assign(rows[id],data),
      filter:async q=>rows.filter(row=>Object.entries(q).every(([k,v])=>row[k]===v))}
  }
  let writes=0
  const db={WalletPosting:table(),Transaction:table(),AuditLog:table(),FundRequest:table(),
    User:{get:async()=>structuredClone(account),filter:async()=>[structuredClone(account)],
      update:async(id,patch)=>{assert.equal(id,account.id);Object.assign(account,patch,{updated_date:'v'+(++writes+1)})}}}
  const fx={success:true,forexUpdatedAt:new Date().toISOString(),prices:{sgd:0.75}}
  const sdk={auth:{me:async()=>actor},asServiceRole:{entities:db},functions:{invoke:async()=>({data:fx})},
    integrations:{Core:{SendEmail:async()=>{}}}}
  const payload={action:'credit',id:account.id,version:'v1',requestId:'01234567-89ab-4123-8abc-000000000001',
    asset:'SGD',amount:50000,balanceType:'wallet'}
  const run=async patch=>(await wallet({sdk,json:async()=>({...payload,...patch})})).json()
  return {account,actor,db,fx,run,writes:()=>writes}
}
for(const [asset,rate] of [['aud',0.65],['nzd',0.60]]){
  test(asset+' admin credit and debit keep native cents and USD reporting separate',async()=>{
    const f=fundingFixture()
    f.fx.prices[asset]=rate
    assert.equal((await f.run({asset,amount:300000})).success,true)
    assert.equal(f.account.wallet_balances[asset],300000)
    const [tx]=f.db.Transaction.rows
    assert.deepEqual([tx.native_amount,tx.amount_usd,tx.to_asset],[300000,300000*rate,asset.toUpperCase()])
    const debit=await f.run({asset,action:'debit',amount:0.01,version:'v2',requestId:'01234567-89ab-4123-8abc-000000000002'})
    assert.equal(debit.success,true)
    assert.equal(f.account.wallet_balances[asset],299999.99)
  })
  test(asset+' missing, expired or fractional-cent credits make no postings',async()=>{
    const f=fundingFixture()
    assert.equal((await f.run({asset})).success,false)
    f.fx.prices[asset]=rate
    assert.equal((await f.run({asset,amount:10.001})).success,false)
    f.fx.forexUpdatedAt=new Date(Date.now()-3601000).toISOString()
    assert.equal((await f.run({asset})).success,false)
    assert.equal(f.writes(),0)
    assert.equal(f.db.WalletPosting.rows.length,0)
  })
}
test('SGD admin funding verifies the selected wallet and keeps USD value separate from native amount',async()=>{
  const f=fundingFixture()
  const r=await f.run()
  assert.equal(r.success,true)
  assert.deepEqual([r.before,r.after,r.amount,r.asset],[25,50025,50000,'SGD'])
  assert.deepEqual(f.account.wallet_balances,{sgd:50025,usd:35})
  assert.equal(f.account.locked_balances.sgd,10)
  const [tx]=f.db.Transaction.rows
  assert.deepEqual([tx.transaction_type,tx.to_asset,tx.native_amount,tx.amount_usd,tx.reference_id],['deposit','SGD',50000,37500,r.reference])
  assert.equal(tx.user_email,f.account.email)
  assert.ok(f.db.AuditLog.rows[0].details.includes(r.reference))
  assert.equal(f.db.WalletPosting.rows[0].state,'posted')
  assert.equal((await f.run()).success,false)
  assert.equal((await f.run({version:'v2'})).success,false)
  assert.equal(f.writes(),1)
})
test('admin funding blocks concurrent attempts and a competing wallet operation',async()=>{
  const f=fundingFixture()
  const receipts=await Promise.all([f.run(),f.run()])
  assert.ok(receipts.filter(r=>r.success).length<=1)
  assert.ok(f.writes()<=1)
  const busy=fundingFixture()
  await busy.db.WalletPosting.create({state:'pending',account:'user1',operation:'swap:open'})
  assert.equal((await busy.run()).success,false)
  assert.equal(busy.writes(),0)
})
test('uncertain balance or missing audit receipt never reports success and blocks replay',async()=>{
  for(const step of ['save','transaction','audit']){
    const f=fundingFixture()
    if(step==='save')f.db.User.update=async()=>({})
    if(step==='transaction')f.db.Transaction.get=async()=>null
    if(step==='audit')f.db.AuditLog.get=async()=>null
    const r=await f.run()
    assert.equal(r.success,false)
    assert.equal(r.review,true)
    assert.equal(f.db.WalletPosting.rows[0].state,'pending')
    assert.equal((await f.run({version:f.account.updated_date})).success,false)
    assert.ok(f.writes()<=1)
  }
})
test('missing privileges, invalid amount, stale version and unavailable FX cannot change SGD',async()=>{
  for(const patch of [{amount:0},{amount:1.001},{action:'debit'},{id:'other'},{balanceType:'wrong'},{version:'old'},{requestId:''}]){
    const f=fundingFixture()
    assert.equal((await f.run(patch)).success,false)
    assert.equal(f.writes(),0)
  }
  for(const failure of ['role','rate','stale']){
    const f=fundingFixture()
    if(failure==='role')f.actor.role='user'
    if(failure==='rate')f.fx.fallback=true
    if(failure==='stale')f.fx.forexUpdatedAt='2020-01-01'
    assert.equal((await f.run()).success,false)
    assert.equal(f.writes(),0)
  }
})
test('locked adjustment and available debit operate on different maps',async()=>{
  const f=fundingFixture()
  assert.equal((await f.run({balanceType:'locked'})).success,true)
  assert.equal(f.account.locked_balances.sgd,50010)
  assert.equal(f.account.wallet_balances.sgd,25)
  assert.equal((await f.run({action:'debit',amount:20,version:'v2',requestId:'01234567-89ab-4123-8abc-000000000002'})).success,true)
  assert.equal(f.account.wallet_balances.sgd,5)
})
test('SGD fund request posts once with a linked receipt, rejection leaves wallet intact',async()=>{
  for(const status of ['approved','rejected']){
    const f=fundingFixture()
    await f.db.FundRequest.create({user_email:f.account.email,created_by:f.account.email,request_type:'deposit',status:'pending',
      asset:'SGD',method:'bank_transfer',amount:50000,updated_date:'r1'})
    f.db.FundRequest.updateMany=async(q,data)=>{
      const rows=await f.db.FundRequest.filter(q)
      rows.forEach(row=>Object.assign(row,data.$set))
      return {updated:rows.length}
    }
    const request={id:'0',action:'review',status,amount:999999}
    assert.equal((await f.run(request)).success,true)
    assert.equal((await f.run(request)).success,false)
    assert.equal(f.account.wallet_balances.sgd,status==='approved'?50025:25)
    assert.equal(f.db.FundRequest.rows[0].status,status)
    assert.equal(f.db.Transaction.rows.length,status==='approved'?1:0)
  }
})
function fixture(actor, metalSource='spot'){
  const records={wallet_balances:{gold:4,usd:150},locked_balances:{},updated_date:'one',id:'1',email:'a@example.test'}
  const updates=[]
  const admin={User:{filter:()=>[records],updateMany:async()=>{throw Error('Bulk user update not allowed')},
      update:async(id,patch)=>{updates.push(patch);Object.assign(records,patch,{updated_date:'two'})}},
    FundRequest:{get:()=>({created_by:'b@example.test',user_email:records.email,status:'pending'})},
    Loan:{filter:()=>[]},SecuredLoan:{filter:()=>[]},WalletPosting:{create:()=>({id:'ticket'}),filter:()=>[{id:'ticket'}],update:()=>{}},Stake:{filter:()=>[],create:data=>({...data,id:'s'}),update:()=>{},get:()=>({status:'active',ledger_verified:true,opening_posting:'ticket'})},Transaction:{create:()=>({id:'t'})}}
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
  assert.equal((await f.run({action:'stake',version:'one',asset:'gold',units:5})).success,false)
  assert.equal((await f.run({action:'stake',version:'one',asset:'gold',units:2})).success,true)
  assert.deepEqual(f.updates,[{wallet_balances:{gold:2,usd:150},locked_balances:{gold:2}}])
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
    assert.equal((await f.run({action,version:'one',asset:'gold',units:1,currency:'usd',amount:100})).success,false)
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
  rows[1]={...rows[1],transaction_type:'deposit',description:'Admin credit wallet',created_by:'staff@example.test',reference_id:'adj:test'}
  const code=source('functions/getUserTransactions/entry.ts').replace(/^import .*$/gm,'')
  vm.runInNewContext(code,{customerTransaction,Deno:{serve:f=>{handler=f}},Response,createClientFromRequest:()=>sdk})
  const {transactions}=await (await handler({})).json()
  assert.equal(transactions.length,502)
  assert.deepEqual(transactions.find(t=>t.id===1),{id:1,user_email:email,transaction_type:'deposit',reference_id:'adj:test',creditLocked:false})
  assert.equal(rows[1].description,'Admin credit wallet')
  assert.equal(transactions.some(t=>t.id===502),false)
})

const kycActor = {id:'self',email:'person@example.test'}
const profile = {
  full_name:'Taylor Example',date_of_birth:'1990-03-02',nationality:'SG',occupation:'Designer',
  contact_number:'+65 0000 0000',residential_address:'Sample city',source_of_funds:'Inheritance'
}
function identityFixture(actor = kycActor, extra={}) {
  let account = {...kycActor,updated_date:'v1',kyc_status:'not_started',account_status:'pending',...extra}
  const writes=[]
  const db = {
    VerificationGuard:{
      create:async()=>({id:'ticket'}),filter:async()=>[{id:'ticket'}],delete:async()=>{}
    },
    User:{
      get:async id=>id===account.id?structuredClone(account):null,
      updateMany:async()=>{throw Error('Bulk user update not allowed')},
      update:async (id,data)=>{
        writes.push({id,data})
        account={...account,...structuredClone(data),updated_date:'v2'}
      }
    }
  }
  const sdk = {auth:{me:async()=>actor},asServiceRole:{entities:db}}
  const run = async body => (await wallet({sdk,json:async()=>({action:'kyc',profile,...body})})).json()
  return {db,writes,run}
}
test('KYC saves the displayed source options to the signed-in user even when bulk user writes are blocked',async()=>{
  for(const source_of_funds of schema('User').properties.source_of_funds.enum) {
    const f=identityFixture()
    const {full_name,...fields}=profile
    const result=await f.run({id:'other',profile:{...profile,source_of_funds,role:'admin',email:'other@example.test',kyc_status:'approved',wallet_balances:{usd:999}}})
    assert.equal(result.success,true,result.error)
    assert.deepEqual(f.writes,[{id:'self',data:{...fields,source_of_funds,kyc_full_name:full_name,kyc_status:'pending'}}])
  }
})
test('KYC rejects invalid and partial submissions with relevant feedback',async()=>{
  const f=identityFixture()
  for(const changes of [{full_name:'  '},{date_of_birth:'2001-02-29'},{date_of_birth:'2999-02-01'},{nationality:null},{source_of_funds:'unknown'},{occupation:' '}]) {
    const result=await f.run({profile:{...profile,...changes}})
    assert.equal(result.success,false)
    assert.doesNotMatch(result.error,/余额|报价/)
  }
  assert.equal(f.writes.length,0)
})
test('identity changes require a matching active login, no concurrent review and no approval',async()=>{
  for(const f of [identityFixture(null),identityFixture({...kycActor,email:'other@example.test'}),identityFixture(kycActor,{kyc_status:'approved'}),identityFixture(kycActor,{account_status:'suspended'})]) {
    assert.equal((await f.run()).success,false)
    assert.equal(f.writes.length,0)
  }
  const f=identityFixture()
  f.db.VerificationGuard.filter=async()=>[{id:'ticket'},{id:'concurrent'}]
  assert.equal((await f.run()).success,false)
  assert.equal(f.writes.length,0)
})
test('KYC document updates preserve previous references and never change approval status',async()=>{
  const f=identityFixture(kycActor,{kyc_documents:{ic:'private:existing'}})
  const body={profile:undefined,documentType:'passport',uri:'private:test'}
  for (const patch of [{uri:'https://example.test/x'},{documentType:'role'},{profile}]) assert.equal((await f.run({...body,...patch})).success,false)
  assert.equal((await f.run(body)).success,true)
  assert.deepEqual(f.writes,[{id:'self',data:{kyc_documents:{ic:'private:existing',passport:'private:test'}}}])
})
test('no success on an unconfirmed user update, and no submission contents in errors',async()=>{
  const f=identityFixture()
  f.db.User.update=async()=>{}
  let result=await f.run()
  assert.equal(result.success,false)
  assert.match(result.error,/核对/)
  f.db.User.update=async()=>{throw Error('Sample confidential information')}
  result=await f.run()
  assert.equal(result.success,false)
  assert.doesNotMatch(result.error,/confidential|余额|报价/)
})
test('only administrators can review the specific pending version they opened',async()=>{
  const body={action:'reviewKyc',id:'self',status:'approved',version:'v1',notes:'',riskTags:[]}
  const pending={kyc_status:'pending'}
  const f=identityFixture(kycActor,pending)
  assert.equal((await f.run(body)).success,false)
  const admin=identityFixture({id:'admin',role:'admin',email:'review@example.test'},pending)
  assert.equal((await admin.run({...body,version:'stale'})).success,false)
  assert.equal((await admin.run(body)).success,true)
  assert.deepEqual(admin.writes,[{id:'self',data:{kyc_status:'approved',kyc_notes:'',risk_tags:[]}}])
  assert.equal((await admin.run(body)).success,false)
})

test('AUD accounting reference is server-only, auditable, and cannot be replayed',async()=>{
  const f=fundingFixture()
  const book={asset:'aud',rate:0.65,source:'ECB',asOf:new Date(Date.now()-3*86400000).toISOString().slice(0,10)}
  f.fx.book=book
  const payload={asset:'AUD',amount:300000,book:{...book,rate:99},exchange_rate:5}
  const result=await f.run(payload)
  assert.equal(result.success,true)
  assert.equal(f.account.wallet_balances.aud,300000)
  assert.equal(f.account.wallet_balances.usd,35)
  const [tx]=f.db.Transaction.rows
  assert.deepEqual([tx.fx_source,tx.fx_as_of,tx.exchange_rate,tx.amount_usd],['ECB',book.asOf,.65,195000])
  assert.ok(f.db.AuditLog.rows[0].details.includes(book.asOf))
  assert.equal((await f.run({...payload,version:'v2'})).review,true)
  assert.equal(f.writes(),1)
})
test('untrusted, stale and mismatched accounting marks cannot move balances',async()=>{
  for(const patch of [{asOf:'2020-01-01'},{source:'client'},{asset:'sgd'},{rate:-1},{rate:Infinity}]){
    const f=fundingFixture()
    f.fx.book={asset:'aud',rate:.65,source:'ECB',asOf:new Date().toISOString().slice(0,10),...patch}
    assert.equal((await f.run({asset:'AUD'})).success,false)
    assert.equal(f.writes(),0)
  }
})