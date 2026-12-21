import {test} from 'node:test'
import assert from 'node:assert/strict'
import {earned,plans,stakeTotals,stakeKey} from '../base44/shared/staking.js'
import {stakeOperation} from '../base44/shared/stakeLedger.js'
const actor={email:'test@example.test'}
const admin={email:'ops@example.test',role:'admin'}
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
  const wallet=Object.fromEntries(Object.keys(plans).map(s=>[stakeKey(s),5]))
  db.User.create({...actor,wallet_balances:wallet,locked_balances:{}})
  const client={asServiceRole:{entities:db},functions:{invoke:async()=>({data:{success:true,metalSource:'spot',
    prices:Object.fromEntries(Object.keys(wallet).map(k=>[k,100])),coins:['BTC','ETH'].map(symbol=>({symbol,price:100}))}})}}
  const run=(mode,body={},who=actor)=>stakeOperation(client,who,{stakeId:'0',...body},mode)
  return {db,run,user:db.User.rows[0]}
}
for(const asset of Object.keys(plans))test(asset+' server fixes APR, locks once and pays principal and rewards once',async()=>{
  const {db,user,run}=fixture(),key=stakeKey(asset)
  const req={asset,units:2,apr:99,version:'v'}
  assert.equal((await run('stake',req)).success,true)
  assert.equal((await run('stake',req)).success,false)
  assert.equal(db.Stake.rows[0].apr,['BTC','ETH'].includes(asset)?2:4.5)
  assert.deepEqual([user.wallet_balances[key],user.locked_balances[key]],[3,2])
  db.Stake.update('0',{start_date:new Date(Date.now()-31536000000).toISOString()})
  assert.equal((await run('claim',{},admin)).success,false)
  const results=await Promise.all([run('claim'),run('claim')])
  assert.equal(results.filter(r=>r.success).length,1)
  assert.equal(user.locked_balances[key],0)
  assert.ok(Math.abs(user.wallet_balances[key]-5-2*plans[asset]/100)<1e-7)
  assert.equal(db.Stake.rows[0].status,'unstaked')
  assert.deepEqual(db.Transaction.rows.map(r=>r.transaction_type),['staking','unstaking','staking_reward'])
  assert.equal(db.WalletPosting.rows.every(r=>r.state==='posted'),true)
})
test('legacy records require evidence and aggregate collateral coverage; approval alone never posts funds',async()=>{
  const {db,user,run}=fixture()
  for(const amount of [11.34,10.18])db.Stake.create({amount,status:'active',user_email:user.email,asset:'GOLD',apr:4.5,start_date:'2025-08-20'})
  user.locked_balances.gold=21.52
  db.Loan.create({user_email:user.email,status:'active',collateral_asset:'GOLD',collateral_amount:2})
  const proof={version:'v',stakeVersion:'v',proof:'bank evidence 001'}
  assert.equal((await run('claim')).success,false)
  assert.equal((await run('inspectStake',{},admin)).report.covered,false)
  assert.equal((await run('stake',{asset:'GOLD',version:'v',units:1})).error,'uncovered')
  assert.equal(db.Stake.rows.length,2)
  assert.equal((await run('inspectStake')).report.covered,false)
  assert.equal((await run('inspectStake',{},{email:'other@example.test'})).success,false)
  assert.equal((await run('verifyStake',proof,admin)).success,false)
  user.locked_balances.gold=23.52
  assert.equal((await run('verifyStake',proof)).success,false)
  assert.equal((await run('verifyStake',{...proof,proof:''},admin)).success,false)
  assert.equal((await run('verifyStake',proof,admin)).success,true)
  assert.equal(db.AuditLog.rows.length,1)
  assert.equal(db.WalletPosting.rows.length,0)
  assert.equal((await run('claim')).success,true)
  assert.equal(db.Stake.rows[0].start_date,'2025-08-20')
  assert.equal(user.locked_balances.gold,12.18)
})
test('mixed rates and missing prices stay distinct',()=>{
  const rows=['USDT','BTC'].map(asset=>({asset,amount:1,apr:plans[asset],start_date:'2025-01-01'}))
  assert.equal(earned(rows[0],Date.parse('2026-01-01')),.045)
  assert.equal(stakeTotals(rows,{usdt:1,crypto_btc:100},Date.parse('2026-01-01')).year,2.045)
  assert.deepEqual(stakeTotals(rows,{usdt:1}).missing,['BTC'])
})
test('invalid quantity, unsupported plan and missing version cannot post',async()=>{
  const {run,db}=fixture()
  for(const patch of [{units:.000000001},{asset:'AAPL'},{units:NaN},{units:6},{version:null}]){
    assert.equal((await run('stake',{version:'v',asset:'BTC',units:1,...patch})).success,false)
  }
  assert.equal(db.Stake.rows.length,0)
})

function historic(){
  const f=fixture()
  const {db,user}=f
  for(const amount of [9.21864123,7.532401300942507])db.Stake.create({amount,status:'active',user_email:user.email,asset:'GOLD',apr:4.5,start_date:'2025-08-20'})
  db.Loan.create({created_by_id:user.id,status:'active',collateral_asset:'GOLD',collateral_amount:16.725111499999997})
  user.locked_balances.gold=16.725111499999997+7.532401300942507
  return f
}
test('only the individually backed historic position can be verified and released',async()=>{
  const {db,user,run}=historic()
  const proof={version:'v',stakeVersion:'v',proof:'checked original debit and client receipt'}
  assert.equal((await run('verifyStake',proof,admin)).success,false)
  assert.equal((await run('inspectStake',{stakeId:'1'})).report.canVerify,true)
  assert.equal((await run('claim',{stakeId:'1',confirmLegacy:true})).success,false)
  assert.equal((await run('verifyStake',{...proof,stakeId:'1'},admin)).success,true)
  assert.equal((await run('claim',{stakeId:'1'},admin)).success,false)
  assert.equal((await run('claim',{stakeId:'1'})).success,true)
  assert.ok(user.locked_balances.gold>=16.725111499999997)
  assert.equal(db.Stake.rows[0].status,'active')
  assert.equal((await run('claim',{confirmLegacy:true})).success,false)
})
test('matched original journal permits owner release, invalid or duplicate evidence cannot',async()=>{
  for(const variation of ['complete','foreign','wrongAmount','duplicate','paid','ambiguous','underfunded']){
    const {db,user,run}=historic()
    const tx={user_email:user.email,transaction_type:'staking',reference_id:'1',from_asset:'GOLD',
      native_amount:db.Stake.rows[1].amount,status:'completed'}
    if(variation==='foreign')tx.user_email='other@example.test'
    if(variation==='wrongAmount')tx.native_amount=10
    if(variation==='duplicate')db.Transaction.create(tx)
    if(variation==='paid')db.Transaction.create({...tx,transaction_type:'unstaking'})
    if(variation==='ambiguous')db.Stake.create({...db.Stake.rows[1]})
    if(variation==='underfunded')user.locked_balances.gold-=0.00000001
    db.Transaction.create(tx)
    const answer=await run('claim',{stakeId:'1',confirmLegacy:true})
    assert.equal(answer.success,variation==='complete',variation)
    assert.equal(db.WalletPosting.rows.length,variation==='complete'?1:0)
  }
})
