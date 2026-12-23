import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {transformSync} from 'esbuild'
import {validCard,validChineseId,shift} from '../base44/shared/withdrawRules.js'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const load=async()=>{
  const code=transformSync(read('base44/functions/walletOperation/entry.ts')
    .replaceAll('../../shared/',new URL('../base44/shared/',import.meta.url).href)
    .replace(/^import .*@base44.*$/m,'const createClientFromRequest = req => req.sdk'),{loader:'ts',format:'esm'}).code
  return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
}
const handler=await load()
const email='a@example.test'
function table(seed=[]){
  let n=0
  const rows=seed.map(r=>({updated_date:'r0',created_date:new Date().toISOString(),...r}))
  const match=(r,q)=>Object.entries(q).every(([k,v])=>r[k]===v)
  return {rows,
    create:async r=>{const row={id:'id'+rows.length,updated_date:'r'+(++n),created_date:new Date().toISOString(),...r};rows.push(row);return {...row}},
    get:async id=>structuredClone(rows.find(r=>r.id===id)),
    filter:async q=>structuredClone(rows.filter(r=>match(r,q))),
    update:async(id,p)=>Object.assign(rows.find(r=>r.id===id),p,{updated_date:'r'+(++n)}),
    updateMany:async(q,p)=>{const hit=rows.filter(r=>match(r,q));hit.forEach(r=>Object.assign(r,p.$set,{updated_date:'r'+(++n)}));return {updated:hit.length}}}
}
function fixture(balances={cnh:1000,usd:500,frozen_usd:50},user={}){
  const db=Object.fromEntries(['WalletPosting','Transaction','AuditLog','FundRequest'].map(k=>[k,table()]))
  db.User=table([{id:'u1',email,kyc_status:'approved',wallet_balances:balances,locked_balances:{},...user}])
  const invoke=async(_,{bookAsset})=>({data:{success:true,book:{asset:bookAsset,rate:.14,source:'ExchangeRate-API',asOf:new Date().toISOString()}}})
  const call=actor=>async body=>(await handler({json:async()=>body,sdk:{auth:{me:async()=>actor},asServiceRole:{entities:db},
    functions:{invoke},integrations:{Core:{SendEmail:async()=>{}}}}})).json()
  return {db,wallet:()=>db.User.rows[0].wallet_balances,row:()=>db.FundRequest.rows[0],
    user:call({id:'u1',email,role:'user'}),other:call({id:'u2',email:'b@example.test',role:'user'}),admin:call({id:'ops',email:'ops@example.test',role:'admin'})}
}
const card='6222020000000000006'.slice(0,18)
const luhn=[...Array(10).keys()].map(n=>card+n).find(validCard)
const cnh={action:'withdraw',requestId:'01234567-89ab-4123-8abc-000000000001',asset:'cnh',amount:300.1,idFront:'private/front.jpg',idBack:'private/back.jpg',
  details:{beneficiaryName:'张三',idNumber:'11010519491231002X',accountNumber:luhn,bankName:'中国工商银行',branch:'北京朝阳支行',phone:'13800138000'}}
const usd={action:'withdraw',requestId:'01234567-89ab-4123-8abc-000000000002',asset:'usd',amount:200,
  details:{beneficiaryName:'A Client',bankName:'DBS Bank',swiftCode:'DBSSSGSG',accountNumber:'0012345678'}}
const checks={name:true,idCard:true,bankCard:true,phone:true}
const accept={action:'review',id:'id0',status:'processing',checks}
const paid={action:'review',id:'id0',status:'approved',payoutReference:'BANK-1'}
const decline={action:'review',id:'id0',status:'rejected',notes:'户名不符'}

test('form and server share identical withdrawal rules',()=>{
  assert.equal(read('src/lib/withdrawRules.js'),read('base44/shared/withdrawRules.js'))
})
test('ID and card checksums catch a mistyped digit',()=>{
  assert.equal(validChineseId('11010519491231002X'),true)
  assert.equal(validChineseId('110105194912310021'),false)
  assert.equal(validCard(luhn),true)
  assert.equal(validCard(luhn.slice(0,-1)+(Number(luhn.at(-1))+1)%10),false)
  assert.equal(shift(shift(shift(0,.1),.2),-.3),0)
})
test('renminbi withdrawal freezes, passes review, then posts one exact ledger entry',async()=>{
  const f=fixture()
  assert.equal((await f.user(cnh)).success,true)
  assert.deepEqual([f.wallet().cnh,f.wallet().frozen_cnh,f.row().status],[699.9,300.1,'pending'])
  assert.equal(f.db.Transaction.rows.length,0)
  assert.equal((await f.admin(paid)).success,false)
  assert.equal((await f.admin({...accept,checks:{...checks,phone:false}})).success,false)
  assert.equal((await f.admin(accept)).success,true)
  assert.equal((await f.user({action:'cancelWithdraw',id:'id0'})).success,false)
  assert.equal((await f.admin({...paid,payoutReference:' '})).success,false)
  assert.equal((await f.admin(paid)).success,true)
  assert.deepEqual([f.wallet().cnh,f.wallet().frozen_cnh,f.row().status,f.row().payout_reference],[699.9,0,'approved','BANK-1'])
  const [tx]=f.db.Transaction.rows
  assert.deepEqual([tx.transaction_type,tx.asset,tx.native_amount,tx.amount_usd,tx.reference_id],['withdrawal','CNH',300.1,300.1*.14,'id0'])
  assert.equal((await f.admin(paid)).success,false)
  assert.equal(f.db.Transaction.rows.length,1)
  assert.ok(f.db.WalletPosting.rows.every(r=>r.state==='posted'))
})
test('decline, failed payout and cancellation each return the full amount',async()=>{
  for(const steps of [[['admin',decline]],[['admin',{...accept,checks:{beneficiary:true}}],['admin',decline]],[['user',{action:'cancelWithdraw',id:'id0'}]]]){
    const f=fixture()
    assert.equal((await f.user(usd)).success,true)
    assert.deepEqual([f.wallet().usd,f.wallet().frozen_usd],[300,250])
    for(const [who,body] of steps)assert.equal((await f[who](body)).success,true)
    assert.deepEqual([f.wallet().usd,f.wallet().frozen_usd],[500,50])
    assert.equal(f.db.Transaction.rows.length,0)
  }
})
test('a resubmitted request is not frozen twice',async()=>{
  const f=fixture()
  await f.user(usd)
  assert.equal((await f.user(usd)).reference,'id0')
  assert.equal(f.db.FundRequest.rows.length,1)
  assert.equal(f.wallet().usd,300)
})
test('invalid, unverified, excessive and foreign requests move nothing',async()=>{
  for(const patch of [{amount:1000.01},{amount:1.001},{amount:-1},{idBack:''},{idFront:'https://x.test/a.jpg'},{asset:'gold'},{details:{...cnh.details,phone:'1'}}]){
    const f=fixture()
    assert.equal((await f.user({...cnh,...patch})).success,false)
    assert.equal(f.wallet().cnh,1000)
    assert.equal(f.db.WalletPosting.rows.length,0)
  }
  const unverified=fixture(undefined,{kyc_status:'pending'})
  assert.equal((await unverified.user(cnh)).success,false)
  const f=fixture()
  await f.user(usd)
  assert.equal((await f.other({action:'cancelWithdraw',id:'id0'})).success,false)
  assert.equal((await f.user(accept)).success,false)
  assert.equal(f.wallet().usd,300)
})
test('a busy account is not charged and the request can be retried',async()=>{
  const f=fixture()
  const block=await f.db.WalletPosting.create({account:'u1',operation:'swap:x',version:'r0',state:'pending'})
  const r=await f.user(usd)
  assert.deepEqual([r.success,r.review,f.wallet().usd,f.row().status],[false,false,500,'cancelled'])
  await f.db.WalletPosting.update(block.id,{state:'cancelled'})
  assert.equal((await f.user(usd)).success,true)
  assert.equal(f.wallet().usd,300)
})
test('a request that never froze funds cannot be paid, only declined',async()=>{
  const f=fixture()
  await f.db.FundRequest.create({request_type:'withdrawal',user_email:email,created_by:email,asset:'USD',amount:100,method:'bank_transfer',status:'pending',funds_held:true})
  assert.equal((await f.admin(accept)).success,false)
  assert.equal((await f.admin(paid)).success,false)
  assert.equal((await f.admin(decline)).success,true)
  assert.deepEqual([f.wallet().usd,f.wallet().frozen_usd],[500,50])
})