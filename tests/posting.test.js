import {wholeShareBuy,budgetBuy} from '../base44/shared/stockOrder.js'
import {activity,kind} from '../base44/shared/statement.js'
import {estimate,instrument,movement,stockBuyCap,tradeAmount} from '../src/lib/assetDesk.js'
import {transformSync} from 'esbuild'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {liveFx,bookFx,fxSymbols} from '../base44/shared/fxFeed.js'
import {freshFx,currentPrices,providerFx,fxKeys,swapQuote} from '../base44/shared/forex.js'
import {postWallet} from '../base44/shared/posting.js'

function fixture(name,initial={},fx={},secondary={}) {
  let revision=1
  let user={id:'u',email:'test@example.test',updated_date:'v1',wallet_balances:{usd:5550.98,usdt:100,crwv:3,gold:1,sgd:100,...initial}}
  const table=()=>{
    const rows=[]
    return {rows,create:r=>{const t={id:String(rows.length),updated_date:"created",...r};rows.push(t);return t},
      get:id=>rows[id],updateMany:(q,patch)=>{
        const matches=rows.filter(t=>Object.keys(q).every(k=>t[k]===q[k]))
        matches.forEach(t=>Object.assign(t,patch.$set))
        return {updated:matches.length}
      },
      update:(id,p)=>Object.assign(rows[id],p),filter:q=>rows.filter(t=>Object.keys(q).every(k=>t[k]===q[k]))}
  }
  const db={WalletPosting:table(),Transaction:table(),PlatformFee:table(),User:{
    filter:()=>[structuredClone(user)],update:(id,patch)=>{assert.equal(id,user.id);user={...user,...patch,updated_date:'v'+(++revision)}}
  }}
  const load=(name)=>{
    const c={liveFx,bookFx,fxSymbols,Response,AbortSignal,freshFx,currentPrices,providerFx,fxKeys,swapQuote,console,wholeShareBuy,budgetBuy,kind,secrets:{get:()=>'fixture'},postWallet,useAveBudget:()=>{},createClientFromRequest:()=>({auth:{me:()=>({...user,role:name==="executeLimitOrders"?"admin":"user"})},asServiceRole:{entities:db}}),
      Deno:{serve:fn=>{c.handler=fn},env:{get:()=>'fixture'}},
      fetch:async url=>({ok:true,json:async()=>url.includes('alpaca')?{trades:{MRNA:{p:247.56},SPCX:{p:151.21}}}:url.includes('metalprice')?{success:true,rates:{XAU:1/4000},...secondary}:url.includes('exchangerate')?
        {result:'success',base_code:'USD',time_last_update_unix:Date.now()/1000,conversion_rates:{SGD:1.3},...fx}:{data:{39478:{quote:{USD:{price:73.36}}},39471:{quote:{USD:{price:266.592385/1.003}}},39497:{quote:{USD:{price:54.15}}}}}})}
    const src=readFileSync(new URL('../base44/functions/'+name+'/entry.ts',import.meta.url),'utf8')
    vm.runInNewContext(transformSync(src.replace(/^import .*$/gm,'').replace('export default async function','handler=async function'),{loader:'ts'}).code,c)
    return c.handler
  }
  const handler=load(name)
  return {db,balances:()=>user.wallet_balances,run:async (b,other)=>(await (other?load(other):handler)({json:()=>({version:'v1',...b})})).json()}
}
for (const side of ['buy','sell']) for (const orderType of ['market','limit']) for(const currency of ['USD','USDT']){
  test([side,orderType,currency,'CRWV'].join(' '),async()=>{
    const f=fixture('executeStockTrade')
    const req={side,orderType,currency,symbol:'CRWV',spendAmount:currency==='USD'?4163.24:90,shares:side==='buy'?undefined:1,limitPrice:52}
    assert.equal((await f.run(req)).success,true)
    assert.equal((await f.run(req)).success,false)
    assert.equal(f.db.Transaction.rows.filter(r=>r.transaction_type==='swap').length,1)
    assert.equal(f.db.WalletPosting.rows[0].state,'posted')
    const b=f.balances()
    if(side==='buy'){
      const tx=f.db.Transaction.rows[0]
      const rate=orderType==='limit'?52:54.15*1.003
      const n=Math.floor(req.spendAmount*.999/rate)
      assert.equal(tx.amount_usd,wholeShareBuy(n,rate).amount)
      assert.ok(tx.amount_usd<req.spendAmount)
      assert.equal(b[currency.toLowerCase()],(currency==='USD'?5550.98:100)-tx.amount_usd)
      if(orderType==='market')assert.equal(b.crwv,3+n)
      else assert.equal(JSON.parse(tx.description).shares,n)
    } else assert.equal(b.crwv,2)
  })
}
for (const [fromAsset,toAsset] of [['USD','GOLD'],['GOLD','USD'],['SGD','USD'],['USD','SGD'],['USDT','USD']]){
  test(fromAsset+' to '+toAsset,async()=>{
    const f=fixture('executeSwap')
    const req={fromAsset,toAsset,amount:1}
    const start=f.balances()
    const result=await f.run(req)
    assert.equal(result.success,true)
    assert.equal(result.fee,0)
    const [trade]=f.db.Transaction.rows
    assert.equal(trade.fee_usd,0)
    assert.equal(trade.spread_rate,.003)
    assert.ok(trade.spread_usd>0)
    assert.equal(f.db.PlatformFee.rows.length,0)
    assert.equal(f.db.Transaction.rows.length,1)
    assert.equal(result.eveReward,0)
    assert.equal(f.balances()[fromAsset.toLowerCase()],start[fromAsset.toLowerCase()]-1)
    assert.equal(f.balances()[toAsset.toLowerCase()],start[toAsset.toLowerCase()]+result.netAmount)
    assert.equal(f.db.Transaction.rows[0].status,'completed')
    assert.equal((await f.run(req)).success,false)
    assert.equal(f.db.WalletPosting.rows.length,1)
  })
}
for(const abandoned of [true,false])test('open reservation '+(abandoned?'abandoned, unwritten: released':'recent: order refused as not placed'),async()=>{
  const f=fixture('executeStockTrade')
  f.db.WalletPosting.create({account:'u',operation:'legacySell:CRWV',version:'v1',state:'pending',
    created_date:abandoned?'2025-01-01T00:00:00Z':new Date().toISOString()})
  const result=await f.run({side:'sell',orderType:'market',currency:'USD',symbol:'CRWV',shares:1})
  assert.equal(result.success,abandoned)
  assert.equal(f.balances().crwv,abandoned?2:3)
  assert.equal(f.db.WalletPosting.rows[0].state,abandoned?'cancelled':'pending')
  if(!abandoned)assert.equal(result.review,false)
})
test('missing readback holds posting and prevents repeat',async()=>{
  const f=fixture('executeSwap')
  f.db.User.update=()=>{}
  const results=[]
  for(let i=0;i<2;i++) results.push(await f.run({fromAsset:'USD',toAsset:'GOLD',amount:1}))
  assert.deepEqual(results.map(r=>[r.success,r.review]),[[false,true],[false,false]])
  assert.deepEqual(f.db.Transaction.rows.map(t=>t.status),['processing_review','failed'])
  assert.equal(f.db.WalletPosting.rows[0].state,'pending')
})

const amzn={quantityMode:'shares',shares:10,side:'buy',symbol:'AMZN',orderType:'market',currency:'USD'}
const preview=(currency,limit=null)=>estimate({asset:instrument('AMZN'),side:'buy',price:266.592385/1.003,currency,amount:10,byShares:true,limit})
for(const currency of ['USD','USDT']){
  const key=currency.toLowerCase()
  test(currency+' 10 AMZN equals exactly 10 across preview, execution, holding and statement',async()=>{
    const f=fixture('executeStockTrade',{[key]:10000,amzn:.25})
    const order=preview(currency)
    assert.equal(order.net,10)
    assert.equal(order.amount,2668.5924424424)
    assert.equal(order.fee,2.6685924424)
    const result=await f.run({...amzn,currency,maxSpend:order.amount})
    assert.equal(result.sharesReceived,10)
    assert.equal(result.spent,order.amount)
    assert.equal(f.balances().amzn,10.25)
    assert.equal(f.balances()[key],10000-order.amount)
    const row=activity(f.db.Transaction.rows[0])
    assert.equal(row.units,10)
    assert.equal(row.fee,order.fee)
    assert.deepEqual(movement(row),[order.amount,10])
  })
  test(currency+' exact-share limit releases price improvement once and books actual cost',async()=>{
    const f=fixture('executeStockTrade',{[key]:10000})
    const maxSpend=preview(currency,300).amount
    const order={...amzn,currency,orderType:'limit',limitPrice:300,maxSpend}
    assert.equal((await f.run(order)).success,true)
    assert.equal(f.balances()['frozen_'+key],maxSpend)
    const row=f.db.Transaction.rows[0]
    assert.equal(JSON.parse(row.description).shares,10)
    assert.equal((await f.run({},'executeLimitOrders')).executed,1)
    assert.equal((await f.run({},'executeLimitOrders')).executed,0)
    assert.equal(f.balances()['frozen_'+key],0)
    assert.equal(f.balances().amzn,10)
    assert.ok(Math.abs(10000-f.balances()[key]-preview(currency).amount)<1e-9)
    assert.equal(row.amount_usd,preview(currency).amount)
    assert.equal(row.fee_usd,preview(currency).fee)
    assert.equal(row.executed_quantity,10)
    assert.deepEqual(movement(activity(row)),[preview(currency).amount,10])
  })
}
test('reject stale caps, fractional shares, missing limits and invalid modes before posting',async()=>{
  const f=fixture('executeStockTrade')
  for(const changes of [{maxSpend:2668.59},{maxSpend:undefined},{shares:9.9999},{shares:10.000655},{shares:0},{shares:'10'},{shares:1e20},{spendAmount:3000},{quantityMode:'other'},{orderType:'limit',limitPrice:301},{currency:'USDT'}]){
    assert.equal((await f.run({...amzn,maxSpend:3000,...changes})).success,false)
  }
  assert.equal(f.db.WalletPosting.rows.length,0)
  assert.equal(f.db.Transaction.rows.length,0)
  const better=await f.run({...amzn,maxSpend:3000})
  assert.equal(better.sharesReceived,10)
  assert.equal(better.spent,preview('USD').amount)
})
test('below-market share limit stays pending, cannot silently reprice, cancel returns the reserve',async()=>{
  const f=fixture('executeStockTrade')
  const maxSpend=preview('USD',250).amount
  assert.equal((await f.run({...amzn,maxSpend,orderType:'limit',limitPrice:250})).success,true)
  assert.equal((await f.run({},'executeLimitOrders')).executed,0)
  assert.equal((await f.run({id:'0',action:'edit',price:300},'walletOperation')).success,false)
  assert.equal((await f.run({id:'0',action:'cancel'},'walletOperation')).success,true)
  assert.equal(f.balances().usd,5550.98)
  assert.equal(f.balances().frozen_usd,0)
  assert.equal(f.balances().amzn,undefined)
})

test('legacy budget limit buys whole units within the frozen budget and returns the remainder',async()=>{
  const f=fixture('executeStockTrade',{frozen_usd:3000})
  const row=f.db.Transaction.create({transaction_type:'swap',status:'pending',user_email:'test@example.test',amount_usd:3000,
    description:JSON.stringify({currency:'USD',side:'buy',symbol:'AMZN',limitPrice:300,shares:9.99})})
  assert.equal((await f.run({},'executeLimitOrders')).executed,1)
  assert.equal(row.amount_usd,wholeShareBuy(11,266.592385).amount)
  assert.equal(f.balances().amzn,11)
  assert.equal(f.balances().frozen_usd,0)
  assert.ok(Math.abs(f.balances().usd+row.amount_usd-8550.98)<1e-9)
})
for(const currency of ['USD','USDT']) for(const orderType of ['market','limit']){
  for(const [symbol,price,byShares,amount,expected] of [['MRNA',247.56,true,10,10],['SPCX',151.21,false,2523.22,16]]){
    test([symbol,currency,orderType,'whole units through booking'].join(' '),async()=>{
      const key=currency.toLowerCase()
      const f=fixture('executeStockTrade',{[key]:10000})
      const limit=orderType==='limit'?price*1.003:null
      const o=estimate({asset:instrument(symbol),price,limit,byShares,amount,currency,side:'buy'})
      assert.equal(o.net,expected)
      if(!byShares)assert.equal(o.amount,2429.0471271271)
      const res=await f.run({symbol,currency,side:'buy',orderType,limitPrice:limit,quantityMode:'shares',shares:o.net,maxSpend:o.amount})
      assert.equal(res.success,true)
      if(limit)assert.equal((await f.run({},'executeLimitOrders')).executed,1)
      assert.equal(f.balances()[symbol.toLowerCase()],expected)
      assert.equal(f.balances()[key],10000-o.amount)
      assert.deepEqual(movement(activity(f.db.Transaction.rows[0])),[o.amount,expected])
    })
  }
}
test('old target estimate cannot fall through to a 9 share fill, small budgets and fractional sells do not post',async()=>{
  const f=fixture('executeStockTrade',{mrna:12})
  for(const orderType of ['market','limit']){
    for(const params of [{side:'buy',spendAmount:2485.51,shares:9.9999906968},{side:'buy',spendAmount:1},{side:'sell',shares:1.1}]){
      const result=await f.run({symbol:'MRNA',currency:'USD',orderType,limitPrice:248.30268,...params})
      assert.equal(result.success,false)
    }
  }
  assert.equal(f.db.Transaction.rows.length,0)
  assert.equal(f.db.WalletPosting.rows.length,0)
})
test('whole-share budget boundary uses actual fee-inclusive charge',()=>{
  assert.equal(budgetBuy(2485.51,248.30268).net,9)
  assert.equal(budgetBuy(wholeShareBuy(10,248.30268).amount,248.30268).net,10)
  assert.equal(budgetBuy(123,248.30268),null)
})

test('HOOD snapshot amount as a strict cap rejects even a small upward tick without posting',async()=>{
  const f=fixture('executeStockTrade',{usd:10092.90})
  const snapshot=estimate({asset:instrument('HOOD'),price:73.47978/1.003,amount:16,byShares:true,currency:'USD',side:'buy'})
  assert.equal(snapshot.amount,1176.8533333333)
  const result=await f.run({side:'buy',symbol:'HOOD',currency:'USD',quantityMode:'shares',shares:16,orderType:'market',maxSpend:snapshot.amount})
  assert.equal(result.success,false)
  assert.match(result.error,/上限/)
  assert.equal(f.db.WalletPosting.rows.length,0)
})

const hoodQuote=(currency,extra={})=>estimate({asset:instrument('HOOD'),side:'buy',price:73.47978/1.003,amount:16,byShares:true,currency,...extra})
const hoodReq=(o,available)=>({side:'buy',symbol:'HOOD',currency:o.currency,quantityMode:'shares',shares:o.net,
  orderType:o.limit?'limit':'market',limitPrice:o.limit,maxSpend:stockBuyCap(o,available)})
for(const currency of ['USD','USDT']){
  const key=currency.toLowerCase()
  const live=wholeShareBuy(16,73.36*1.003)
  test(currency+' HOOD 16 shares at the higher server quote debit only actual cost and fee',async()=>{
    const available=10092.9012656258
    const f=fixture('executeStockTrade',{[key]:available})
    const o=hoodQuote(currency)
    assert.equal(tradeAmount(o.amount,currency),'1,176.85')
    assert.equal(tradeAmount(o.fee,currency),'1.18')
    assert.equal(tradeAmount(o.rate,currency),'73.48')
    assert.equal(tradeAmount(o.net,'HOOD'),'16')
    assert.ok(live.amount>o.amount)
    const req=hoodReq(o,available)
    const r=await f.run(req)
    assert.equal(r.success,true)
    assert.equal(r.sharesReceived,16)
    assert.equal(r.spent,live.amount)
    assert.equal(r.fee,live.fee)
    assert.equal(f.balances()[key],available-live.amount)
    assert.equal(f.balances().hood,16)
    assert.equal(f.db.Transaction.rows[0].exchange_rate,73.36*1.003)
    assert.deepEqual(movement(activity(f.db.Transaction.rows[0])),[live.amount,16])
    assert.equal((await f.run(req)).success,false)
    assert.equal(f.db.WalletPosting.rows.length,1)
  })
  test(currency+' exact funds clear, insufficient fee coverage cannot use frozen funds or an inflated cap',async()=>{
    const o=hoodQuote(currency)
    const f=fixture('executeStockTrade',{[key]:live.amount})
    assert.equal((await f.run(hoodReq(o,live.amount))).success,true)
    assert.equal(f.balances()[key],0)
    const small=fixture('executeStockTrade',{[key]:live.amount-.01,['frozen_'+key]:9000})
    const r=await small.run(hoodReq(o,10000))
    assert.equal(r.success,false)
    assert.match(r.error,/余额不足/)
    assert.equal(small.db.WalletPosting.rows.length,0)
    assert.equal(small.db.Transaction.rows.length,0)
  })
  test(currency+' budget stops at entered amount and a limit only reserves its agreed cost',async()=>{
    const under=hoodQuote(currency,{byShares:false,amount:1177})
    assert.equal(under.net,16)
    assert.equal(stockBuyCap(under,5000),1177)
    assert.equal(stockBuyCap(under,1100),null)
    const f=fixture('executeStockTrade',{[key]:5000})
    assert.equal((await f.run(hoodReq(under,5000))).success,false)
    assert.equal(f.db.WalletPosting.rows.length,0)
    const enough=hoodQuote(currency,{byShares:false,amount:1180})
    assert.equal((await f.run(hoodReq(enough,5000))).spent,live.amount)
    const limit=hoodQuote(currency,{limit:73})
    assert.equal(stockBuyCap(limit,5000),limit.amount)
    const held=fixture('executeStockTrade',{[key]:5000})
    assert.equal((await held.run(hoodReq(limit,5000))).success,true)
    assert.equal(held.balances()['frozen_'+key],limit.amount)
    assert.equal(held.balances().hood,undefined)
  })
}
test('ticket cash amounts have at most two decimals without changing noncash units',()=>{
  for (const cur of ['USD','USDT','JPY','SGD','EUR','GBP','HKD','CNH','MYR','IDR','VND']) {
    assert.equal(tradeAmount(1176.8533333333,cur),'1,176.85')
    assert.equal(tradeAmount(.00004,cur),'<0.01')
    assert.equal(tradeAmount(0,cur),'0.00')
  }
  assert.equal(tradeAmount(.12345678,'CRYPTO_BTC'),'0.12345678')
})

test('FX settlement rejects old or invalid feeds before journaling',async()=>{
  for(const feed of [{time_last_update_unix:Date.now()/1000-3601},{time_last_update_unix:null},{base_code:'EUR'},{conversion_rates:{SGD:-1}}]){
    const f=fixture('executeSwap',{},feed)
    const result=await f.run({fromAsset:'SGD',toAsset:'USD',amount:50})
    assert.equal(result.success,false)
    assert.equal(f.balances().sgd,100)
    assert.equal(f.db.WalletPosting.rows.length,0)
    assert.equal(f.db.Transaction.rows.length,0)
  }
})
test('FX expiry never suppresses a valid, independent spot metal quote',async()=>{
  const f=fixture('getMetalPrices',{},{time_last_update_unix:Date.now()/1000-3601})
  const data=await f.run({})
  assert.equal(data.forexUpdatedAt,null)
  assert.equal(data.prices.sgd,undefined)
  assert.equal(data.prices.gold,4000)
})

test('AUD to CNH uses the CNY cross bid once and never posts an extra fee',async()=>{
  const f=fixture('executeSwap',{aud:300000},{conversion_rates:{AUD:1.54697861,CNY:6.7083895}})
  const result=await f.run({fromAsset:'AUD',toAsset:'CNH',amount:300000,feeRate:0.9,exchangeRate:999})
  assert.equal(result.success,true)
  const [trade]=f.db.Transaction.rows
  assert.equal(trade.reference_exchange_rate.toFixed(9),'4.336446190')
  assert.equal(result.exchangeRate,trade.reference_exchange_rate*.997)
  assert.equal(result.fee,0)
  assert.equal(result.netAmount.toFixed(2),'1297031.06')
  assert.equal(f.balances().aud,0)
  assert.equal(f.balances().cnh,result.netAmount)
  assert.equal(f.db.PlatformFee.rows.length,0)
  assert.deepEqual(activity(trade).flags,[])
})
test('FX and gold have one bid and ask per pair, including gold vs FX',()=>{
  for(const [a,b] of [['NZD','CNH'],['GOLD','AUD'],['GOLD','SILVER'],['GOLD','CRYPTO_BTC'],['USDT','USD']]){
    const sale=swapQuote(a,b,100,1),buy=swapQuote(b,a,1,100)
    assert.equal(sale.feeRate,0)
    assert.equal(buy.feeRate,0)
    assert.equal(sale.rate.toFixed(2),'99.70')
    assert.equal((1/buy.rate).toFixed(2),'100.30')
    assert.equal(buy.bid,sale.bid)
    assert.equal(buy.ask,sale.ask)
    assert.ok(sale.rate*buy.rate<1)
  }
  for(const [a,b] of [['USD','SILVER'],['CRYPTO_BTC','AUD']]){
    assert.equal(swapQuote(a,b,1,10).feeRate,.005)
    assert.equal(swapQuote(b,a,10,1).rate,10)
  }
})
test('gold purchases divide by the ask and sales multiply by the bid',async()=>{
  for(const buy of [true,false]){
    const f=fixture('executeSwap')
    const amount=buy?4012:1
    const o=estimate({asset:instrument('GOLD'),currency:'USD',amount,side:buy?'buy':'sell',price:4000})
    const result=await f.run({fromAsset:o.from,toAsset:o.to,amount})
    assert.equal(result.netAmount,o.net)
    assert.ok(Math.abs(result.netAmount-(buy?1:3988))<1e-9)
  }
})

test('fresh secondary executes AUD to CNH when the primary has a daily accounting rate only',async()=>{
  const timestamp=Math.floor(Date.now()/1000)-300
  const f=fixture('executeSwap',{aud:300000},{time_last_update_unix:timestamp-7200},
    {base:'USD',timestamp,rates:{AUD:1.55,CNY:6.7}})
  const result=await f.run({fromAsset:'AUD',toAsset:'CNH',amount:300000})
  assert.equal(result.success,true)
  assert.equal(f.balances().aud,0)
  assert.ok(Math.abs(f.balances().cnh-300000*6.7/1.55*.997)<1e-8)
  const [tx]=f.db.Transaction.rows
  assert.equal(tx.fx_source,'MetalpriceAPI')
  assert.equal(Date.parse(tx.fx_as_of),timestamp*1000)
  assert.equal(tx.status,'completed')
  assert.equal(f.db.WalletPosting.rows[0].state,'posted')
})