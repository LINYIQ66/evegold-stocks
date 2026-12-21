// Rates are USD per native unit. USD and the platform's USDT parity do not need FX.
export const FX_MAX_AGE_MS=60*60*1000
export const fxKeys='sgd cnh inr myr thb vnd idr lak eur gbp aud nzd jpy hkd twd cad aed'.split(' ')

export function freshFx(stamp,now=Date.now()){
  const time=typeof stamp==='number'?stamp:typeof stamp==='string'?Date.parse(stamp):NaN
  return Number.isFinite(time)&&time<=now+300000&&now-time<=FX_MAX_AGE_MS
}

export function providerFx(data,keys=fxKeys,now=Date.now()){
  if(data?.result!=='success'||data.base_code!=='USD')return null
  const time=data.time_last_update_unix!=null?Number(data.time_last_update_unix)*1000:Date.parse(data.time_last_update_utc)
  if(!freshFx(time,now))return null
  const prices={}
  for(const key of keys){
    if(!fxKeys.includes(key))return null
    const rate=data.conversion_rates?.[key==='cnh'?'CNY':key.toUpperCase()]
    if(Number.isFinite(rate)&&rate>0&&Number.isFinite(1/rate))prices[key]=1/rate
  }
  return Object.keys(prices).length?{prices,forexUpdatedAt:new Date(time).toISOString()}:null
}

export function currentPrices(prices,stamp,now=Date.now()){
  if(freshFx(stamp,now))return prices
  const safe={...prices}
  for(const key of fxKeys)delete safe[key]
  return safe
}

// One fee on the receiving leg, even for a gold / foreign currency pair.
const currencies=new Set(['usd','usdt',...fxKeys])
export function swapFeeRate(from,to){
  const a=from.toLowerCase(), b=to.toLowerCase()
  return (a==='gold'||b==='gold'||(currencies.has(a)&&currencies.has(b))) ? 0.003 : 0.005
}
