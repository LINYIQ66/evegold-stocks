import test from 'node:test'
import assert from 'node:assert/strict'
import { equity, portfolio, rankStocks } from '../src/lib/portfolio.js'

test('counts a position once across available, staked and frozen funds', () => {
  const user = { wallet_balances: { usd: 30, frozen_usd: 10 }, locked_balances: { usd: 5 } }
  const result = portfolio(user, { usd: 1 }, {})
  assert.equal(result.total, 45)
  assert.equal(result.positions.length, 1)
})
test('includes frozen-only fractional stocks and locked-only tokens', () => {
  const user = { wallet_balances: { frozen_xyz: 0.005 }, locked_balances: { eve: 100 } }
  assert.equal(portfolio(user, {}, { XYZ: { price: 200 } }).total, 2)
})
test('separates missing prices from priced assets', () => {
  const user = { wallet_balances: { crypto_btc: 1, usd: 20, zero: 0 } }
  const result = portfolio(user, { usd: 1 }, {})
  assert.equal(result.total, 20)
  assert.deepEqual(result.missing.map(p => p.symbol), ['BTC'])
})
test('rank missing changes last in both directions without mutating the source', () => {
  const stocks = ['A','B','C'].map(symbol => ({ symbol }))
  const prices = { B: { change: -1 }, C: { change: 0 } }
  const order = mode => rankStocks(stocks, prices, mode).map(s => s.symbol).join('')
  assert.equal(order(1), 'CBA')
  assert.equal(order(-1), 'BCA')
  assert.equal(order(0), 'ABC')
})

import {outstanding} from '../base44/shared/credit.js'
const owner={email:'a@example.test',id:'u1'}
const start='2026-01-01T00:00:00Z'
const loan={id:'loan1',user_email:owner.email,status:'active',symbol:'INTC',created_date:start,principal:5000,apr:8.5}
const loans=(secured=[],legacy=[],days=0)=>outstanding({SecuredLoan:{filter:async()=>secured},Loan:{filter:async()=>legacy}},owner,Date.parse(start)+days*86400000)
test('5000 USD proceeds increase assets and liabilities equally even when used to buy another stock',async()=>{
  const prices={usd:1,usdt:1}
  const stocks={INTC:{price:100},PLTR:{price:50}}
  for(const currency of ['USD','USDT']){
    const rows=await loans([{...loan,currency}])
    for(const wallet of [{[currency.toLowerCase()]:5000},{pltr:100}]){
      const assets=portfolio({wallet_balances:wallet,locked_balances:{intc:100}},prices,stocks)
      assert.deepEqual(equity(assets,rows,prices),{gross:15000,principal:5000,interest:0,debt:5000,net:10000,reason:''})
    }
  }
})
test('daily interest, settled records, duplicate and foreign loan records',async()=>{
  const rows=await loans([loan,loan,{...loan,id:'b',status:'repaid'},{...loan,id:'c',user_email:'other'}],[],1)
  assert.equal(rows.length,1)
  assert.equal(rows[0].interest,1.16)
  assert.equal(equity({total:5000,missing:[]},rows,{}).debt,5001.16)
  assert.ok(equity({total:5000,missing:[]},rows,{}).net<0)
})
test('legacy metal partial balance uses its own currency, carry and interest date',async()=>{
  const rows=await loans([],[{id:'m',created_by_id:owner.id,status:'active',loan_asset:'SGD',loan_amount:3650,
    ledger_verified:true,interest_since:start,unpaid_interest:2,interest_rate:10}],2)
  assert.equal(equity({total:5000,missing:[]},rows,{sgd:.75}).net,2259.5)
  assert.equal(equity({total:5000,missing:[]},rows,{}).net,null)
})
test('uncertain posting or missing valuation cannot masquerade as debt-free equity',async()=>{
  for(const records of [null,await loans([{...loan,status:'opening'}]),await loans([{...loan,status:'closing'}])])
    assert.equal(equity({total:5000,missing:[]},records,{}).net,null)
  assert.equal(equity({total:5000,missing:['GBP']},[],{}).net,null)
  assert.equal(equity({total:5000,missing:[]},[],{}).net,5000)
})
