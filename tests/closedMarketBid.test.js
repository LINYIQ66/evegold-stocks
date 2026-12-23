import test from 'node:test'
import assert from 'node:assert/strict'
import {fractionPrices} from '../base44/shared/legacyShares.js'

const ago=minutes=>new Date(Date.now()-minutes*60000).toISOString()
const recent=stamp=>{const age=Date.now()-Date.parse(stamp);if(!Number.isFinite(age)||age< -300000||age>3600000)throw Error('Stale price')}
const snap=(close,bid,minutes,day=600)=>({dailyBar:{c:close,t:ago(day)},latestQuote:{bp:bid,t:ago(minutes)}})
const run=(feeds,trade={p:6.12,t:ago(330)})=>
  fractionPrices(['XMAX'],[],async()=>null,async()=>({trades:{XMAX:trade}}),recent,async()=>feeds)

test('outside regular hours the best recent bid near the close is used',async()=>{
  assert.equal((await run([{XMAX:snap(6.12,5.21,30)},{XMAX:snap(6.11,6.1,13,60000)}])).get('XMAX'),6.1)
})
test('a fresh trade is used without asking for closed-market quotes',async()=>{
  const quotes=await fractionPrices(['XMAX'],[],async()=>null,async()=>({trades:{XMAX:{p:6.2,t:ago(1)}}}),recent,
    async()=>{throw Error('not needed')})
  assert.equal(quotes.get('XMAX'),6.2)
})
test('stale, distant, missing or unanchored bids stay unavailable',async()=>{
  for(const feeds of [
    [{XMAX:snap(6.12,6.1,90)},null],
    [{XMAX:snap(6.12,5.21,5)},{XMAX:snap(6.12,7,5)}],
    [{XMAX:snap(6.12,6.1,5,10*1440)},null],
    [null,{XMAX:snap(6.12,6.1,5)}],
    [null,null]
  ])assert.equal((await run(feeds)).has('XMAX'),false)
})