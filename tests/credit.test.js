import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ceiling, amountDue, balances, keyFor } from '../base44/shared/credit.js'

const account = {id:'u',kyc_status:'approved',email:'demo@example.com',updated_date:'v1',wallet_balances:{usd:20,crypto_btc:.5,aapl:3},locked_balances:{aapl:1}}
const stock = {group:'stock',symbol:'AAPL',units:2,principal:140}
const open = {...stock,action:'borrow',version:'v1'}
test('cap rounds down without losing exact decimal cents',()=>{
  assert.equal(ceiling(.29,100),20.30)
  assert.equal(ceiling(.005,123.45),.43)
  assert.equal(ceiling(1,NaN),0)
  assert.equal(ceiling(1,-10),0)
})
test('separate crypto wallet and preserve unrelated positions',()=>{
  const next=balances(account,{group:'crypto',symbol:'BTC',units:.25},175,false,1000)
  assert.equal(next.wallet_balances.usd,195)
  assert.equal(next.locked_balances.crypto_btc,.25)
  assert.equal(next.locked_balances.aapl,1)
  assert.equal(account.wallet_balances.crypto_btc,.5)
})
test('reject excessive credit, malformed inputs, insufficient balances and collisions',()=>{
  for(const n of [140.01,0,-1,NaN,Infinity,.001]) assert.throws(()=>balances(account,stock,n,false,100))
  assert.throws(()=>balances(account,{...stock,units:4},10,false,100))
  assert.throws(()=>balances(account,stock,140,true))
  assert.throws(()=>keyFor('stock','USD'))
  assert.throws(()=>keyFor('crypto','AAPL'))
})
test('simple interest uses full days only',()=>{
  const loan={principal:1000,apr:8.5,created_date:new Date(0).toISOString()}
  assert.equal(amountDue(loan,86399999),1000)
  assert.equal(amountDue(loan,365*86400000),1085)
})

// Run the handler against an in-memory SDK. No remote calls or test accounts.
const src=readFileSync(new URL('../base44/functions/securedCredit/entry.ts',import.meta.url),'utf8')
  .replace('../../shared/posting.js',new URL('../base44/shared/posting.js',import.meta.url).href).replace(/^import .*@base44.*$/m,'const createClientFromRequest = req => req.client')
  .replace('../../shared/credit.js',new URL('../base44/shared/credit.js',import.meta.url).href)
const handler=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default
function fixture(){
  let user=structuredClone(account)
  const rows=[],tx=[]
  const match=(row,q)=>Object.entries(q).every(([k,v])=>v?.$in ? v.$in.includes(row[k]) : row[k]===v)
  const tickets=[]
  const db={
    WalletPosting:{create:r=>{const t={...r,id:String(tickets.length)};tickets.push(t);return t},filter:q=>tickets.filter(t=>match(t,q)),update:(id,p)=>Object.assign(tickets[id],p)},
    User:{filter:()=>[structuredClone(user)],update:(id,patch)=>{
      assert.equal(id,user.id)
      user={...user,...patch,updated_date:user.updated_date+'x'}
    }},
    SecuredLoan:{
      create:row=>{const doc={...row,id:String(rows.length),created_date:new Date().toISOString()};rows.push(doc);return doc},
      filter:q=>rows.filter(r=>match(r,q)),
      updateMany:(q,op)=>({updated:rows.filter(r=>match(r,q)).map(r=>Object.assign(r,op.$set)).length}),
      update:(id,data)=>Object.assign(rows[id],data)
    },
    Transaction:{create:row=>tx.push(row)}
  }
  const client={auth:{me:()=>user},asServiceRole:{entities:db},functions:{invoke:()=>({data:{prices:{AAPL:{price:100},crypto_btc:1000}}})}}
  return {rows,tx,db,user:()=>user,run:async body=>(await handler({client,json:()=>body})).json()}
}
test('concurrent submits credit once, full payoff restores stock once',async()=>{
  const f=fixture()
  const results=await Promise.all([f.run(open),f.run(open)])
  assert.ok(results.filter(r=>r.success).length<=1)
  if (!results.some(r=>r.success)) {
    assert.equal(f.tx.length,0)
    assert.ok(f.rows.every(r=>r.status==='cancelled'))
    assert.equal((await f.run(open)).success,true)
  }
  assert.equal(f.user().wallet_balances.usd,160)
  const pay={action:'repay',id:f.rows.find(row=>row.status==='active').id,version:'v1x',amount:140}
  assert.equal((await f.run(pay)).success,true)
  assert.equal((await f.run({...pay,version:'v1xx'})).success,false)
  assert.deepEqual(f.user().wallet_balances,account.wallet_balances)
  assert.deepEqual(f.user().locked_balances,account.locked_balances)
  assert.equal(f.tx.length,2)
})
test('server ignores forged price, APR and ownership',async()=>{
  const f=fixture()
  assert.equal((await f.run({...open,price:500,principal:141})).success,false)
  assert.equal((await f.run({...open,group:'crypto',symbol:'BTC',units:.2,apr:0,user_email:'x'})).success,true)
  assert.equal(f.rows[0].apr,8.5)
  assert.equal(f.rows[0].user_email,account.email)
  assert.equal(f.rows[0].price,1000)
})

test('unverified accounts cannot open new loans',async()=>{
  const f=fixture()
  f.user().kyc_status='pending'
  assert.equal((await f.run(open)).success,false)
  assert.equal(f.rows.length,0)
})

test('USDT credits and repays only the original wallet',async()=>{
  const f=fixture()
  assert.equal((await f.run({...open,currency:'USDT'})).success,true)
  assert.equal(f.user().wallet_balances.usdt,140)
  assert.equal(f.user().wallet_balances.usd,20)
  assert.equal(f.tx[0].to_asset,'USDT')
  assert.equal((await f.run({action:'repay',id:'0',amount:140,currency:'USD',version:'v1x'})).success,true)
  assert.equal(f.user().wallet_balances.usdt,0)
  assert.equal(f.tx[1].from_asset,'USDT')
})
test('inclusive automatic limit and strict currency',async()=>{
  for(const currency of ['USD','USDT']){
    const f=fixture()
    f.user().wallet_balances.aapl=9000
    const request={...open,currency,units:9000,principal:500000}
    assert.equal((await f.run({...request,principal:500000.01})).success,false)
    assert.equal((await f.run({...request,currency:'BTC'})).success,false)
    assert.equal((await f.run(request)).success,true)
  }
})
test('unconfirmed wallet writes block retry and never issue receipt',async()=>{
  const f=fixture()
  f.db.User.update=()=>{}
  assert.equal((await f.run(open)).success,false)
  assert.equal((await f.run(open)).success,false)
  assert.equal(f.rows.length,1)
  assert.equal(f.tx.length,0)
})

import {receipt} from '../src/components/lending/creditReceipt.js'
const request={...open,currency:'USD',requestId:'12345678-1234-4123-8123-123456789abc'}
test('a missing response recovers by exact receipt without resubmitting',async()=>{
  let calls=0
  const r=await receipt(request,()=>{calls++;return new Promise(()=>{})},async()=>({...request,request_id:request.requestId,status:'active'}),10)
  assert.equal(r.success,true)
  assert.equal(calls,1)
})
test('a lost response and missing lookup return review, never false success',async()=>{
  const r=await receipt(request,()=>Promise.reject(Error()),()=>new Promise(()=>{}),10)
  assert.equal(r.review,true)
})
test('loan request ids cannot be replayed on a refreshed account',async()=>{
  const f=fixture()
  assert.equal((await f.run(request)).success,true)
  assert.equal((await f.run({...request,version:'v1x'})).success,false)
  assert.equal(f.rows.length,1)
})

test('new collateral is whole shares only while old fractional loans can still settle',()=>{
  const old={...stock,units:.25}
  assert.throws(()=>balances(account,old,10,false,100),/整股/)
  const settled=balances(account,old,10,true,100)
  assert.equal(settled.wallet_balances.aapl,3.25)
  assert.equal(settled.locked_balances.aapl,.75)
})
