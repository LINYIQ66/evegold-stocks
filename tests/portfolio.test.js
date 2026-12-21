import test from 'node:test'
import assert from 'node:assert/strict'
import {freshFx,currentPrices,providerFx} from '../base44/shared/forex.js'
import { equity, portfolio, rankStocks, walletView, walletMoney, walletQuotes } from '../src/lib/portfolio.js'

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

test('single currency defaults to native amount without needing a rate',()=>{
  for(const [key,sign] of [['aud','A$'],['nzd','NZ$'],['usdt','₮']]){
    const user={wallet_balances:{[key]:280000,['frozen_'+key]:10000,usd:0},locked_balances:{[key]:10000}}
    const view=walletView(user,{},{},[],'bad preference')
    assert.equal(view.currency,key.toUpperCase())
    assert.equal(view.value.net,300000)
    assert.equal(walletMoney(view.currency,'en-US')(view.value.net),sign+'300,000.00')
    assert.equal(view.canSelect(view.currency),true)
  }
})
test('wallet currency changes convert assets and outstanding debt exactly once',()=>{
  const user={wallet_balances:{aud:300000}}
  const rates={aud:.65,nzd:.6,cnh:.125}
  const quote=(currency,loans=[])=>walletView(user,rates,{},loans,currency).value.net
  assert.equal(quote('USD'),195000)
  assert.equal(quote('CNH'),1560000)
  assert.equal(walletMoney('NZD','en-US')(quote('NZD')),'NZ$325,000.00')
  assert.equal(quote('CNH',[{currency:'USD',principal:5000,interest:2,due:5002}]),(195000-5002)*8)
  assert.equal(walletView(user,{},{},[],'USD').value.net,null)
  assert.equal(walletView(user,{},{},[{principal:20,interest:0,due:20}]).value.net,null)
  assert.equal(user.wallet_balances.aud,300000)
  assert.equal(walletView({wallet_balances:{aud:1,nzd:2}},rates,{},[]).currency,'USD')
})
test('60 minute FX boundary, future clock skew, fallback and missing rates',()=>{
  const now=Date.parse('2026-12-21T01:00:00Z')
  const feed={success:true,prices:{aud:.65,nzd:0,gold:4000},metalSource:'spot',forexUpdatedAt:new Date(now-3600000).toISOString()}
  const {prices,fxAt}=walletQuotes(feed,{sgd:1},now)
  assert.equal(prices.aud,.65)
  assert.equal(prices.nzd,undefined)
  assert.equal(prices.sgd,undefined)
  assert.equal(freshFx(now+300001,now),false)
  assert.equal(walletQuotes(feed,{},now+1).prices.aud,undefined)
  assert.equal(walletQuotes({...feed,fallback:true},{},now).prices.aud,undefined)
  assert.equal(walletQuotes({...feed,forexUpdatedAt:null},{},now).fxAt,null)
  assert.deepEqual(currentPrices(prices,fxAt,now+1),{usd:1,usdt:1,gold:4000})
  const fx=providerFx({base_code:'USD',result:'success',time_last_update_unix:fxAt/1000,conversion_rates:{CNY:8,AUD:1.5,NZD:2}},undefined,now)
  assert.deepEqual(fx.prices,{aud:1/1.5,nzd:.5,cnh:.125})
})
