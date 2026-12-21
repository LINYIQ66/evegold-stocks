import test from 'node:test'
import assert from 'node:assert/strict'
import {stockList,appendWatchlist,instrument,assetUrl,balance,estimate,history,movement} from '../src/lib/assetDesk.js'

test('routes preserve crypto namespace and exclude reserved keys',()=>{
  assert.equal(assetUrl('crypto_btc'),'/Asset/CRYPTO_BTC')
  assert.equal(instrument('BTC').type,'stock')
  assert.equal(instrument('CRYPTO_BTC').type,'crypto')
  for(const s of ['frozen_usd','../../Wallet','__proto__','CRYPTO_USDT','']) assert.equal(instrument(s),null)
})
test('available inventory excludes funds reserved or locked, without duplicating freezes',()=>{
  const user={wallet_balances:{crwv:3.5,frozen_crwv:2},locked_balances:{crwv:4}}
  const tx=shares=>({transaction_type:'swap',status:'pending',description:JSON.stringify({side:'sell',symbol:'CRWV',shares})})
  assert.deepEqual(balance(user,'CRWV',[tx(2)]),{free:3.5,frozen:2,locked:4,total:9.5})
  assert.deepEqual(balance(user,'CRWV',[tx(3)]),{free:2.5,frozen:3,locked:4,total:9.5})
  assert.equal(balance(user,'CRWV',[tx(12)]).free,null)
})
const base={asset:instrument('CRWV'),side:'buy',price:54.15,currency:'USD',amount:4163.24}
test('stock estimate fits whole shares including the fee within the budget',()=>{
  const b=estimate(base)
  assert.equal(b.net,76)
  assert.ok(b.amount<base.amount)
  assert.ok(Math.abs(b.fee-b.amount*.001)<1e-10)
  assert.ok(Math.abs(b.net*b.rate+b.fee-b.amount)<1e-9)
  const s=estimate({...base,currency:'USDT',side:'sell',amount:5})
  assert.equal(s.to,'USDT')
  assert.equal(s.rate,base.price*.997)
  assert.ok(Math.abs(s.net+s.fee-s.rate*5)<1e-10)
  assert.equal(estimate({...base,limit:50}).rate,50)
})
test('swap fees are denominated in the target asset and never subtracted twice',()=>{
  for(const [symbol,price] of [['GOLD',4000],['SGD',.75],['CRYPTO_BTC',50000]]){
    const asset=instrument(symbol)
    const b=estimate({...base,asset,price,amount:1000})
    assert.equal(b.feeAsset,symbol)
    const crypto=symbol==='CRYPTO_BTC'
    assert.ok(Math.abs(b.net*price-(crypto?995:1000/1.003))<1e-8)
    if(!crypto)assert.equal(b.fee,0)
    const s=estimate({...base,asset,price,amount:b.net,side:'sell'})
    assert.ok(Math.abs(s.net-(crypto?990.025:1000*.997/1.003))<1e-8)
    assert.equal(s.feeAsset,'USD')
  }
})
test('missing and invalid quotes cannot produce an order',()=>{
  for(const price of [null,0,-5,Infinity,NaN])assert.equal(estimate({...base,price}),null)
  assert.equal(estimate({...base,asset:instrument('EVE')}),null)
  assert.equal(estimate({...base,asset:instrument('USD')}),null)
  assert.equal(estimate({...base,limit:0}),null)
})
test('account history uses executed date, matched symbol, actual units and net proceeds',()=>{
  const row={id:'a',transaction_type:'swap',from_asset:'CRWV',to_asset:'USDT',amount_usd:100,fee_usd:.1,executed_quantity:2,exchange_rate:50,status:'completed',created_date:'2026-01-02'}
  const rows=history([row,{...row,id:'b',created_date:'2025-12-20',executed_at:'2026-03-12'},{...row,from_asset:'AAPL'}],'CRWV')
  assert.deepEqual(rows.map(r=>r.id),['b','a'])
  assert.deepEqual(movement(rows[0]),[2,99.9])
  assert.equal(movement({...rows[0],status:'pending'}),null)
  assert.equal(movement({...rows[0],fee:null}),null)
})

test('picker lists available, locked and frozen holdings only once before watchlist and defaults',()=>{
  const user={wallet_balances:{usd:1,crypto_btc:2,pltr:1,frozen_intc:3},locked_balances:{intc:5,gold:3},stock_watchlist:[{symbol:'MSFT',name:'Microsoft'}]}
  const list=stockList(user,[{symbol:'INTC',name:'Intel'},{symbol:'AAPL'}],'INTC')
  assert.deepEqual(list.map(r=>r.symbol),['PLTR','INTC','MSFT','AAPL'])
  assert.equal(list[1].name,'Intel')
  assert.equal(list[1].group,'持仓')
  assert.equal(list[2].group,'自选')
})
test('watchlist never silently adds a second copy or a wallet currency',()=>{
  const list=appendWatchlist([],{symbol:'intc',name:'Intel'})
  assert.equal(appendWatchlist(list,{symbol:'INTC'}),list)
  assert.throws(()=>appendWatchlist(list,{symbol:'USD'}))
  assert.throws(()=>appendWatchlist(list,{symbol:'crypto_btc'}))
  assert.equal(appendWatchlist(list,{symbol:'PLTR'}).length,2)
  assert.equal(list.length,1)
})
