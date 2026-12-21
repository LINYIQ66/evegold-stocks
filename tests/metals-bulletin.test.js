import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {quote,metals,positions,refresh,publicFeed,interval,day,policy,fx,rateDecision} from '../base44/shared/metalsBulletin.js'
const t=Date.UTC(2026,11,21,1)
const point=(price,time=t)=>({price,time})

test('rejects missing, stale, future or mismatched metal quotes',()=>{
  const row={price:2300,symbol:'XAU',currency:'USD',updatedAt:new Date(t).toISOString()}
  assert.deepEqual(quote(row,'XAU',t),point(2300))
  for(const change of [{currency:'EUR'},{symbol:'XAG'},{price:0},{price:null},{updatedAt:'bad'}]){
    assert.throws(()=>quote({...row,...change},'XAU',t))
  }
  assert.throws(()=>quote(row,'XAU',t-120000))
  assert.throws(()=>quote(row,'XAU',t+5*day))
  assert.throws(()=>metals(point(2300),point(25,t-600000)))
})

test('session moves are measured from observed prices and reset each UTC day',()=>{
  const first=metals(point(2000),point(25))
  const later=metals(point(2020,t+3600000),point(24,t+3600000),first.start)
  assert.match(later.stories[1].title.en,/\+1\.00%.*-4\.00%/)
  assert.match(first.stories[0].intro.zh,/80\.00/)
  assert.equal(metals(point(2010,t+day),point(20,t+day),first.start).stories.length,1)
})

test('cache preserves original source date on failure, expires stale data and retains internal archives',async()=>{
  let reads=0
  const providers={spot:async()=>{reads++;return metals(point(2000),point(25))}}
  const first=await refresh(null,providers,t)
  await refresh(first,providers,t+interval-1)
  assert.equal(reads,1)
  const failed=await refresh(first,{spot:async()=>{throw new Error('timeout')}},t+interval+1)
  assert.equal(publicFeed(failed,t+interval+1).delayed,true)
  assert.equal(failed.latest[0].date,new Date(t).toISOString())
  const expired=await refresh(failed,{spot:async()=>{throw Error()}},t+5*day)
  assert.equal(publicFeed(expired,t+5*day).quotes,null)
  assert.equal(expired.latest.length,0)
  assert.equal(expired.archive[0].id,first.latest[0].id)
  assert.equal(publicFeed(expired,t+32*day).archive.length,0)
})

test('a net short and its change are reported independently in both languages',()=>{
  const row=(name,d,n)=>({market_and_exchange_names:name+' - COMMODITY EXCHANGE INC.',report_date_as_yyyy_mm_dd:'2026-12-'+d,m_money_positions_long_all:String(n),m_money_positions_short_all:'200'})
  const data=positions(['GOLD','SILVER'].flatMap(k=>[row(k,15,150),row(k,'08',100)]))
  assert.match(data[1].title.zh,/-50/)
  assert.match(data[1].intro.en,/\+50/)
  assert.throws(()=>positions([]))
})

test('cross rates use the SGD and USD legs of one ECB observation',()=>{
  const xml=d=>'<Cube time="2026-12-'+d+'"><Cube currency="USD" rate="1.1"/><Cube currency="SGD" rate="1.43"/></Cube>'
  assert.match(fx(xml(18)+xml(17))[0].title.en,/1\.3000/)
  assert.throws(()=>fx(xml(18)))
})

test('stored content has no external URLs, and customer accounts cannot write the feed',()=>{
  const data=policy('<item><title>Federal Reserve issues FOMC statement</title><link>https://example.invalid</link><pubDate><![CDATA[Wed, 9 Dec 2026 19:00:00 GMT]]></pubDate></item>')
  assert.doesNotMatch(JSON.stringify(data),/https:|<link>/)
  const schema=JSON.parse(readFileSync('base44/entities/MetalsBulletin.jsonc','utf8'))
  for(const key of ['create','update','delete'])assert.equal(schema.rls[key],false)
  assert.doesNotMatch(readFileSync('src/components/trading/GoldBullionNews.jsx','utf8'),/iframe|target="_blank"|amt\.land/)
})

test('policy figures require a direct and unambiguous decision',()=>{
  const intro='The Committee decided to raise the target range for the federal funds rate '
  assert.match(rateDecision(intro+'by 1/4 percentage point to 3-1/2 to 3-3/4 percent').zh,/3.50%–3.75%/)
  assert.equal(rateDecision(intro+'to 3 to 1 percent'),null)
  assert.equal(rateDecision('Market participants expect rates to reach 3 percent'),null)
})
