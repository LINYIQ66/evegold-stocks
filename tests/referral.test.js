import {test} from 'node:test'
import assert from 'node:assert/strict'
import {referrals,settleReferral} from '../base44/shared/referral.js'

const day=86400000
const ago=n=>new Date(Date.now()-n*day).toISOString()
function table(){
  const rows=[]
  let n=0
  const ok=(value,rule)=>rule&&typeof rule==='object'?Object.entries(rule).every(([op,x])=>
    op==='$in'?x.includes(value):op==='$gte'?value>=x:op==='$gt'?value>x:false):value===rule
  const match=(r,q)=>Object.entries(q).every(([k,v])=>ok(r[k],v))
  const update=(id,p)=>Object.assign(rows.find(r=>r.id===id),structuredClone(p),{updated_date:'v'+ ++n})
  return {rows,update,
    create:data=>{const row={created_date:new Date().toISOString(),...structuredClone(data),id:String(rows.length+1),updated_date:'v'+ ++n};rows.push(row);return structuredClone(row)},
    get:async id=>structuredClone(rows.find(r=>r.id===id)),
    filter:async(q,_sort,limit=100,skip=0)=>structuredClone(rows.filter(r=>match(r,q)).slice(skip,skip+limit)),
    updateMany:async(q,p)=>{const hit=rows.filter(r=>match(r,q));hit.forEach(r=>update(r.id,p.$set));return {updated:hit.length}},
    aggregate:async({query})=>({rows:[{sum_fee_usd:rows.filter(r=>match(r,query)).reduce((s,r)=>s+r.fee_usd,0)}]})}
}
async function pair(){
  const db=Object.fromEntries(['User','Referral','Transaction','WalletPosting'].map(k=>[k,table()]))
  const person=(email,created,name)=>db.User.create({email,created_date:created,kyc_status:'approved',account_status:'active',
    kyc_full_name:name,date_of_birth:'1990-01-01',wallet_balances:{usd:10}})
  const a=person('anna@example.test',ago(90),'Anna'),b=person('ben@example.test',ago(1),'Ben')
  const {code}=await referrals(db,a,{action:'referral'})
  const join=(actor=b,value=code)=>referrals(db,actor,{action:'referralJoin',code:value})
  const tx=data=>db.Transaction.create({user_email:b.email,status:'completed',...data})
  const deposit=(n,extra={})=>tx({transaction_type:'deposit',asset:'USD',amount_usd:n,...extra})
  const trade=(fee,status='completed')=>tx({transaction_type:'swap',amount_usd:1000,fee_usd:fee,status})
  const settle=()=>settleReferral(db,structuredClone(db.Referral.rows.find(r=>r.owner===b.id)))
  const usd=user=>db.User.rows.find(r=>r.id===user.id).wallet_balances.usd
  return {db,a,b,code,join,deposit,trade,settle,usd}
}

test('a code is stable, single use, and only for new unfunded accounts',async()=>{
  const {db,a,b,code,join,deposit}=await pair()
  assert.match(code,/^[A-Z2-9]{8}$/)
  assert.equal((await referrals(db,a,{action:'referral'})).code,code)
  assert.equal((await join(a)).code,'refSelf')
  assert.equal((await join(b,'ZZZZZZZZ')).code,'refUnknown')
  const other=(await referrals(db,b,{action:'referral'})).code
  assert.equal((await join(a,other)).code,'refOld')
  const joined=await join()
  assert.equal(joined.success,true)
  assert.equal(joined.canJoin,false)
  assert.equal((await join()).code,'refOld')
  const view=await referrals(db,a,{action:'referral'})
  assert.equal(view.friends[0].name,'be***@example.test')
  const second=await pair()
  second.deposit(1)
  assert.equal((await second.join()).code,'refOld')
  deposit(1)
})

test('both sides get 100 once after net deposits of 2000 and a completed trade',async()=>{
  const {db,a,b,join,deposit,trade,settle,usd}=await pair()
  await join()
  deposit(1500)
  deposit(5000,{asset:'META'})
  deposit(5000,{description:'Admin credit locked'})
  trade(0)
  await settle()
  assert.deepEqual([usd(a),usd(b)],[10,10])
  deposit(500)
  await settle()
  await settle()
  assert.deepEqual([usd(a),usd(b)],[110,110])
  assert.equal(db.Transaction.rows.filter(r=>r.transaction_type==='referral_bonus').length,2)
  assert.ok(db.WalletPosting.rows.every(r=>r.state==='posted'))
})

test('only a single trade of at least 500 qualifies, while smaller trades still earn commission',async()=>{
  const {db,a,b,join,deposit,settle,usd}=await pair()
  await join()
  deposit(2000)
  const swap=(amount,fee)=>db.Transaction.create({user_email:b.email,transaction_type:'swap',status:'completed',amount_usd:amount,fee_usd:fee})
  swap(499.99,10)
  swap(499.99,10)
  await settle()
  assert.deepEqual([usd(a),usd(b)],[16,10])
  swap(500,0)
  await settle()
  assert.deepEqual([usd(a),usd(b)],[116,110])
})

test('no bonus for money withdrawn before qualifying or for an unfilled order',async()=>{
  const {db,a,b,join,deposit,trade,settle,usd}=await pair()
  await join()
  deposit(2000)
  trade(0,'pending')
  await settle()
  db.Transaction.create({user_email:b.email,transaction_type:'withdrawal',status:'completed',asset:'USD',amount_usd:1})
  trade(0)
  await settle()
  assert.deepEqual([usd(a),usd(b)],[10,10])
})

test('commission is 30 percent of fees, paid once, including orders filled later',async()=>{
  const {db,a,b,join,trade,settle,usd}=await pair()
  await join()
  trade(10)
  const later=trade(5,'pending')
  await settle()
  await settle()
  assert.equal(usd(a),13)
  db.Transaction.update(later.id,{status:'completed'})
  await settle()
  assert.equal(usd(a),14.5)
  assert.equal(usd(b),10)
})

test('a payout whose running total was not saved is recovered without paying twice',async()=>{
  const {db,a,join,trade,settle,usd}=await pair()
  await join()
  trade(10)
  await settle()
  const row=db.Referral.rows.find(r=>r.inviter===a.id)
  db.Referral.update(row.id,{commission_paid:0})
  await settle()
  assert.equal(usd(a),13)
  assert.equal(row.commission_paid,3)
})

test('nothing is paid to unverified accounts or to one person with two accounts',async()=>{
  const {db,a,b,join,deposit,trade,settle,usd}=await pair()
  await join()
  deposit(3000)
  trade(10)
  db.User.update(b.id,{kyc_status:'pending'})
  await settle()
  assert.equal(usd(a),10)
  db.User.update(b.id,{kyc_status:'approved',kyc_full_name:' ANNA '})
  await settle()
  await settle()
  assert.equal(usd(a),10)
  const row=db.Referral.rows.find(r=>r.inviter===a.id)
  assert.equal(row.status,'review')
  db.Referral.update(row.id,{status:'approved'})
  await settle()
  assert.equal(usd(a),113)
})