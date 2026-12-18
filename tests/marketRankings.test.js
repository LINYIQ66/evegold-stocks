import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

const src=readFileSync(new URL('../base44/functions/getMarketRankings/entry.ts',import.meta.url),'utf8').replace(/^import .*$/gm,'')
function mock(fetch,user=true){
  const ctx={Deno:{env:{get:()=>'fake'},serve:fn=>{ctx.handler=fn}},console:{warn:()=>{}},fetch,Response,URLSearchParams,AbortSignal,
    createClientFromRequest:()=>({auth:{me:async()=>user}})}
  vm.runInNewContext(src,ctx)
  return {ctx,run:(view='popular',period='day')=>ctx.handler({json:async()=>({view,period})})}
}
test('completed US sessions and calendar comparisons including month end and year change',()=>{
  const {ctx}=mock()
  assert.equal(ctx.completedDay(new Date('2026-12-18T18:00:00Z')),'2026-12-17')
  assert.equal(ctx.completedDay(new Date('2026-12-18T22:00:00Z')),'2026-12-18')
  assert.equal(ctx.baselineDate('2024-03-31','month'),'2024-02-29')
  assert.equal(ctx.baselineDate('2026-01-31','month'),'2025-12-31')
  assert.equal(ctx.baselineDate('2026-05-18','week'),'2026-05-11')
  assert.equal(ctx.baselineDate('2026-05-18','ytd'),'2025-12-31')
})
test('auth and validation before feeds, safe response on complete outage',async()=>{
  let calls=0
  const fail=async()=>{calls++;throw Error('private error')}
  assert.equal((await mock(fail,false).run()).status,401)
  assert.equal((await mock(fail).run('movers','bad')).status,400)
  assert.equal(calls,0)
  const r=await mock(fail).run()
  assert.equal(r.status,503)
  assert.doesNotMatch(await r.text(),/private error/)
})
test('grouped close skips exchange holidays and reuses cache for movers',async()=>{
  let calls=0
  const {run}=mock(async()=>{
    calls++
    return Response.json({results:calls===1?[]:[{T:'AAPL',c:calls===2?100:95,v:3000000,vw:99},{T:'MSFT',c:90,v:1000000,vw:88}]})
  })
  const popular=await (await run()).json()
  assert.equal(popular.feed,'grouped')
  assert.equal(popular.rows[0].turnover,297000000)
  const movers=await (await run('movers')).json()
  assert.equal(calls,3)
  assert.equal(movers.gainers.length,1)
  assert.equal(movers.losers.length,0)
})
test('rate limited grouped feed uses labelled historical bars for all periods',async()=>{
  const {run}=mock(async url=>{
    if(!url.includes('alpaca')) return new Response(null,{status:429})
    const p=new URL(url).searchParams
    assert.equal(p.get('adjustment'),'split')
    const end=Date.parse(p.get('end'))
    const make=sign=>Array.from({length:9},(_,i)=>({t:new Date(end-i*86400000).toISOString(),v:1000,vw:10,c:5000+sign*Math.floor((end-i*86400000)/86400000)/10}))
    return Response.json({bars:{AMZN:make(1),YINN:make(-1)}})
  })
  const popular=await (await run()).json()
  assert.equal(popular.coverage,2)
  assert.equal(popular.feed,'sip')
  for(const period of ['day','week','month','ytd']){
    const q=await (await run('movers',period)).json()
    assert.ok(q.baseline<q.asOf)
    assert.equal(q.gainers[0].symbol,'AMZN')
    assert.equal(q.losers[0].symbol,'YINN')
  }
})
