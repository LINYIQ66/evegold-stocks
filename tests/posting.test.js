import {wholeShareBuy} from '../base44/shared/stockOrder.js'
import {activity} from '../base44/shared/statement.js'
import {estimate,instrument,movement} from '../src/lib/assetDesk.js'
import {transformSync} from 'esbuild'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {postWallet} from '../base44/shared/posting.js'

function fixture(name,initial={}) {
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
    const c={Response,console,wholeShareBuy,secrets:{get:()=>'fixture'},postWallet,useAveBudget:()=>{},createClientFromRequest:()=>({auth:{me:()=>({...user,role:name==="executeLimitOrders"?"admin":"user"})},asServiceRole:{entities:db}}),
      Deno:{serve:fn=>{c.handler=fn},env:{get:()=>'fixture'}},
      fetch:async url=>({ok:true,json:async()=>url.includes('metalprice')?{success:true,rates:{XAU:1/4000}}:url.includes('exchangerate')?
        {result:'success',time_last_update_unix:Date.now()/1000,conversion_rates:{SGD:1.3}}:{data:{39471:{quote:{USD:{price:266.592385/1.003}}},39497:{quote:{USD:{price:54.15}}}}}})}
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
    const req={side,orderType,currency,symbol:'CRWV',spendAmount:currency==='USD'?4163.24:50,shares:1,limitPrice:52}
    assert.equal((await f.run(req)).success,true)
    assert.equal((await f.run(req)).success,false)
    assert.equal(f.db.Transaction.rows.filter(r=>r.transaction_type==='swap').length,1)
    assert.equal(f.db.WalletPosting.rows[0].state,'posted')
    const b=f.balances()
    if(side==='buy')assert.equal(b[currency.toLowerCase()],(currency==='USD'?5550.98:100)-req.spendAmount)
    else assert.equal(b.crwv,2)
    if(orderType==='market'&&side==='buy')assert.ok(Math.abs(b.crwv-3-req.spendAmount*.999/(54.15*1.003))<1e-9)
  })
}
for (const [fromAsset,toAsset] of [['USD','GOLD'],['GOLD','USD'],['SGD','USD'],['USD','SGD'],['USDT','USD']]){
  test(fromAsset+' to '+toAsset,async()=>{
    const f=fixture('executeSwap')
    const req={fromAsset,toAsset,amount:1}
    const start=f.balances()
    const result=await f.run(req)
    assert.equal(result.success,true)
    assert.equal(f.balances()[fromAsset.toLowerCase()],start[fromAsset.toLowerCase()]-1)
    assert.equal(f.balances()[toAsset.toLowerCase()],start[toAsset.toLowerCase()]+result.netAmount)
    assert.equal(f.db.Transaction.rows[0].status,'completed')
    assert.equal((await f.run(req)).success,false)
    assert.equal(f.db.WalletPosting.rows.length,1)
  })
}
test('missing readback holds posting and prevents repeat',async()=>{
  const f=fixture('executeSwap')
  f.db.User.update=()=>{}
  for(let i=0;i<2;i++) assert.equal((await f.run({fromAsset:'USD',toAsset:'GOLD',amount:1})).review,true)
  assert.ok(f.db.Transaction.rows.every(t=>t.status==='processing_review'))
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

test('legacy limit buy without a mode continues to spend the original amount',async()=>{
  const f=fixture('executeStockTrade')
  assert.equal((await f.run({currency:'USD',side:'buy',symbol:'AMZN',orderType:'limit',limitPrice:300,spendAmount:3000})).success,true)
  const row=f.db.Transaction.rows[0]
  const meta=JSON.parse(row.description)
  delete meta.quantityMode
  row.description=JSON.stringify(meta)
  assert.equal((await f.run({},'executeLimitOrders')).executed,1)
  assert.equal(row.amount_usd,3000)
  assert.ok(Math.abs(f.balances().amzn-3000*.999/266.592385)<1e-10)
})
