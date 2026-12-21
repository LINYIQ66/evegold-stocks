import test from 'node:test'
import assert from 'node:assert/strict'
import {bookFx,liveFx,metalFx,validBook} from '../base44/shared/fxFeed.js'
const env={get:()=> 'test'}
const now=Math.floor(Date.now()/1000)
const daily={result:'success',base_code:'USD',conversion_rates:{AUD:1.55},time_last_update_unix:now-8000}
const live={success:true,base:'USD',timestamp:now-60,rates:{AUD:1.56,CNY:7.1}}
const mock=async url=>({ok:true,json:async()=>url.includes('metalprice')?live:daily})
test('fresh secondary covers the entire swap when primary can only mark the ledger',async()=>{
  const mark=await bookFx(mock,env,'aud')
  assert.ok(validBook(mark,'aud'))
  assert.equal(mark.rate,1/1.55)
  const quote=await liveFx(mock,env,['aud','cnh'])
  assert.equal(quote.source,'MetalpriceAPI')
  assert.deepEqual(quote.prices,{aud:1/1.56,cnh:1/7.1})
  assert.equal(Date.parse(quote.forexUpdatedAt),live.timestamp*1000)
  assert.equal(metalFx({...live,base:'EUR'}),null)
  assert.equal(metalFx({...live,timestamp:now-3601}),null)
  assert.equal(await liveFx(async()=>{throw Error('offline')},env,['aud']),null)
})
test('ECB daily reference does not depend on metals, API keys or client inputs',async()=>{
  const date=new Date().toISOString().slice(0,10)
  const mark=await bookFx(async url=>({ok:url.includes('providers=ECB'),json:async()=>[{date,base:'USD',quote:'AUD',rate:1.5}]}),{get:()=>null},'aud')
  assert.deepEqual(mark,{asset:'aud',rate:1/1.5,source:'ECB',asOf:date})
  assert.equal(validBook(mark,'aud',Date.now()+5*86400000),false)
})
