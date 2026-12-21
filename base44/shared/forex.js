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

// Keep the same base in both directions. GOLD leads any pair. Fiat vs USD
// or USDT is quoted in dollars per unit, like the asset desk.
const priority=[...new Set(['eur','gbp','aud','nzd',...fxKeys,'usdt','usd'])]
export const SIDE_SPREAD=0.003
export function spreadBase(from,to){
  const a=from.toLowerCase(), b=to.toLowerCase()
  if(a==='gold'||b==='gold')return 'gold'
  const i=priority.indexOf(a), j=priority.indexOf(b)
  return i>=0&&j>=0?priority[Math.min(i,j)]:null
}

export function swapQuote(from,to,fromPrice,toPrice){
  if(![fromPrice,toPrice].every(n=>Number.isFinite(n)&&n>0)||from.toLowerCase()===to.toLowerCase())return null
  const base=spreadBase(from,to)
  const midRate=fromPrice/toPrice
  if(!Number.isFinite(midRate)||midRate<=0)return null
  if(!base)return {midRate,rate:midRate,feeRate:0.005,spread:0}
  const selling=from.toLowerCase()===base
  const mid=selling?midRate:toPrice/fromPrice
  const bid=mid*(1-SIDE_SPREAD)
  const ask=mid*(1+SIDE_SPREAD)
  const rate=selling?bid:1/ask
  if(![bid,ask,rate].every(n=>Number.isFinite(n)&&n>0))return null
  return {midRate,rate,bid,ask,base:base.toUpperCase(),selling,feeRate:0,spread:SIDE_SPREAD}
}
