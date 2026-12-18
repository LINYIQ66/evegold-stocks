import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ceiling, amountDue, balances, keyFor } from '../base44/shared/credit.js'

const account = {id:'u',email:'demo@example.com',updated_date:'v1',wallet_balances:{usd:20,crypto_btc:.5,aapl:3},locked_balances:{aapl:1}}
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
  .replace(/^import .*base44:runtime.*$/m, 'const secrets = {get: () => "true"}')
  .replace(/^import .*@base44.*$/m,'const createClientFromRequest = req => req.client')
  .replace('../../shared/credit.js',new URL('../base44/shared/credit.js',import.meta.url).href)
const handler=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default
function fixture(){
  let user=structuredClone(account)
  const rows=[],tx=[]
  const match=(row,q)=>Object.entries(q).every(([k,v])=>row[k]===v)
  const db={
    User:{filter:()=>[structuredClone(user)],updateMany:(q,op)=>{
      if(!match(user,q))return {updated:0}
      user={...user,...op.$set,updated_date:user.updated_date+'x'}
      return {updated:1}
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
  assert.equal(results.filter(r=>r.success).length,1)
  assert.equal(f.user().wallet_balances.usd,160)
  const pay={action:'repay',id:'0',version:'v1x',amount:140}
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

test('without the server release switch no SDK call or funds change is possible',async()=>{
  const disabled=src.replace('get: () => "true"', 'get: () => undefined')
  const blocked=(await import('data:text/javascript;base64,'+Buffer.from(disabled).toString('base64'))).default
  const result=await (await blocked({})).json()
  assert.match(result.error,/安全审核中/)
})
