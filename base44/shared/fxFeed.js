import {fxKeys,providerFx} from './forex.js'

const code=k=>k==='cnh'?'CNY':k.toUpperCase()
const valid=n=>Number.isFinite(n)&&n>0&&Number.isFinite(1/n)
const hour=3600000
async function json(fetcher,url){
  try{
    const r=await fetcher(url,{cache:'no-store',signal:AbortSignal.timeout(4500)})
    if(r.ok)return await r.json()
  }catch{ /* No keys or provider payloads in logs. */ }
  return null
}
function standard(fetcher,env){
  const key=env.get('EXCHANGERATE_API_KEY')
  return key?json(fetcher,'https://v6.exchangerate-api.com/v6/'+encodeURIComponent(key)+'/latest/USD'):null
}
export function metalFx(data,keys=fxKeys){
  if(data?.success!==true||data.base!=='USD'||!Number.isFinite(data.timestamp))return null
  return providerFx({base_code:data.base,result:'success',time_last_update_unix:data.timestamp,conversion_rates:data.rates},keys)
}
export const fxSymbols=fxKeys.map(code).join(',')

// No cross composed from different timestamps. Settlement always fetches again.
export async function liveFx(fetcher,env,keys,metalRequest){
  const primary=providerFx(await standard(fetcher,env),keys)
  const complete=q=>q&&keys.every(k=>valid(q.prices[k]))
  if(complete(primary))return {...primary,source:'ExchangeRate-API'}
  const key=env.get('METALPRICEAPI_KEY')
  const raw=metalRequest?await metalRequest:key?await json(fetcher,
    'https://api.metalpriceapi.com/v1/latest?api_key='+encodeURIComponent(key)+'&base=USD&currencies='+fxSymbols):null
  const other=metalFx(raw,keys)
  if(complete(other)||Object.keys(other?.prices||{}).length>Object.keys(primary?.prices||{}).length)
    return {...other,source:'MetalpriceAPI'}
  return primary?{...primary,source:'ExchangeRate-API'}:null
}

// Daily accounting marks never enter the trading price map. Preserve the bank's
// actual observation date (no fabricated midnight quote). Allow a long weekend.
export function validBook(mark,asset,now=Date.now()){
  if(!fxKeys.includes(asset)||mark?.asset!==asset||!valid(mark.rate))return false
  if(mark.source==='ECB'){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(mark.asOf))return false
    const day=Date.parse(mark.asOf)
    return day<=now&&now-day<5*24*hour&&new Date(day).toISOString().slice(0,10)===mark.asOf
  }
  const stamp=Date.parse(mark.asOf)
  return mark.source==='ExchangeRate-API'&&stamp<=now+300000&&now-stamp<=26*hour
}
export async function bookFx(fetcher,env,asset){
  if(!fxKeys.includes(asset))return null
  const data=await standard(fetcher,env)
  if(data?.result==='success'&&data.base_code==='USD'&&Number.isFinite(data.time_last_update_unix)){
    const time=data.time_last_update_unix*1000
    const units=data.conversion_rates?.[code(asset)]
    if(valid(units)&&time>0&&time<=Date.now()+300000){
      const mark={asset,source:'ExchangeRate-API',rate:1/units,asOf:new Date(time).toISOString()}
      if(validBook(mark,asset))return mark
    }
  }
  const rows=await json(fetcher,'https://api.frankfurter.dev/v2/rates?providers=ECB&base=USD&quotes='+code(asset))
  const row=Array.isArray(rows)&&rows.length===1?rows[0]:null
  if(row?.base!=='USD'||row.quote!==code(asset)||!valid(row.rate))return null
  const mark={asset,source:'ECB',rate:1/row.rate,asOf:row.date}
  return validBook(mark,asset)?mark:null
}
