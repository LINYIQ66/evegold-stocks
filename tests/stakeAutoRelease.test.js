import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stakeOperation} from '../base44/shared/stakeLedger.js'

const email='test@example.test'
function table(){
  const rows=[]
  const match=(r,q)=>Object.entries(q).every(([k,v])=>k==='$or'?v.some(o=>match(r,o)):v?.$in?v.$in.includes(r[k]):r[k]===v)
  const update=(id,p)=>Object.assign(rows[id],p,{updated_date:rows[id].updated_date+'x'})
  return {rows,create:r=>{const row={...r,id:String(rows.length),updated_date:'v'};rows.push(row);return structuredClone(row)},
    get:id=>structuredClone(rows[id]),update,filter:q=>structuredClone(rows.filter(r=>match(r,q))),
    updateMany:(q,p)=>{const list=rows.filter(r=>match(r,q));for(const r of list)update(r.id,p.$set);return {updated:list.length}}}
}
function fixture(){
  const db=Object.fromEntries(['Stake','AuditLog','Transaction','WalletPosting','Loan','SecuredLoan','User'].map(k=>[k,table()]))
  db.User.create({email,wallet_balances:{gold:5},locked_balances:{}})
  const client={asServiceRole:{entities:db},functions:{invoke:async()=>({data:{success:true,metalSource:'spot',prices:{gold:100}}})}}
  return {db,user:db.User.rows[0],claim:()=>stakeOperation(client,{email},{stakeId:'0',confirmLegacy:true},'claim')}
}
const at=s=>new Date(Date.parse('2025-07-29T22:31:00Z')+s*1000).toISOString()

for(const [name,delay,ok] of [['complete',1,true],['late',60,false],['numbered',1,false],['twoDebits',1,false],
  ['twoStakes',1,false],['implausible',1,false],['overLimit',1,false],['collateral',1,false]])
test('automatic release of an older stake: '+name,async()=>{
  const {db,user,claim}=fixture()
  const amount=name==='overLimit'?5000:15
  const stake={amount,status:'active',user_email:email,asset:'GOLD',apr:4.5,start_date:at(0),created_date:at(0)}
  db.Stake.create(stake)
  user.locked_balances.gold=amount
  if(name==='twoStakes'){db.Stake.create(stake);user.locked_balances.gold=30}
  if(name==='collateral')db.Loan.create({user_email:email,status:'active',collateral_asset:'GOLD',collateral_amount:4})
  const tx={user_email:email,transaction_type:'staking',from_asset:'GOLD',status:'completed',created_date:at(delay),
    amount_usd:name==='implausible'?1:amount*90,...(name==='numbered'?{reference_id:'other'}:{})}
  db.Transaction.create(tx)
  if(name==='twoDebits')db.Transaction.create(tx)
  const answer=await claim()
  assert.equal(answer.success,ok)
  if(name==='overLimit')assert.equal(answer.error,'limit')
  assert.equal(db.WalletPosting.rows.length,ok?1:0)
  assert.equal(user.locked_balances.gold,ok?0:name==='twoStakes'?30:amount)
  if(ok){
    assert.equal(db.Stake.rows[0].opening_transaction,'0')
    assert.ok(user.wallet_balances.gold>20)
    assert.equal((await claim()).success,false)
  }
})