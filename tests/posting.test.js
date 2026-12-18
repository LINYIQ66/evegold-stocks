import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {postWallet} from '../base44/shared/posting.js'

function fixture(name) {
  let user={id:'u',email:'test@example.test',updated_date:'v1',wallet_balances:{usd:5550.98,usdt:100,crwv:3,gold:1,sgd:100}}
  const table=()=>{
    const rows=[]
    return {rows,create:r=>{const t={id:String(rows.length),...r};rows.push(t);return t},
      update:(id,p)=>Object.assign(rows[id],p),filter:q=>rows.filter(t=>Object.keys(q).every(k=>t[k]===q[k]))}
  }
  const db={WalletPosting:table(),Transaction:table(),PlatformFee:table(),User:{
    filter:()=>[structuredClone(user)],update:(id,patch)=>{assert.equal(id,user.id);user={...user,...patch,updated_date:'v2'}}
  }}
  const c={Response,console,postWallet,useAveBudget:()=>{},createClientFromRequest:()=>({auth:{me:()=>user},asServiceRole:{entities:db}}),
    Deno:{serve:fn=>{c.handler=fn},env:{get:()=>'fixture'}},
    fetch:async url=>({ok:true,json:async()=>url.includes('metalprice')?{success:true,rates:{XAU:1/4000}}:url.includes('exchangerate')?
      {result:'success',time_last_update_unix:Date.now()/1000,conversion_rates:{SGD:1.3}}:{data:{39497:{quote:{USD:{price:54.15}}}}}})}
  const src=readFileSync(new URL('../base44/functions/'+name+'/entry.ts',import.meta.url),'utf8')
  vm.runInNewContext(src.replace(/^import .*$/gm,'').replace('export default async function','handler=async function'),c)
  return {db,balances:()=>user.wallet_balances,run:async b=>(await c.handler({json:()=>({version:'v1',...b})})).json()}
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
