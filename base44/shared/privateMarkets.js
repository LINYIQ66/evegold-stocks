import {validDesign,cashPlan,cycles,profileFor} from './projectTerms.js'
// All monetary inputs use major currency units. Indicative scenarios never grant credit.
export const currencies = ['SGD','USD','HKD','EUR','GBP','JPY','AUD','CAD','AED','MYR','CNH','CHF','INR','IDR','THB','NZD']
export const sectors=['company','property']
export const categories=['registration','accounts','collateral','other']
export const stages=['draft','submitted','review','changes','diligence','ready','declined','withdrawn']
export const canApply=role=>['admin','user','customer_admin','dealer'].includes(role)
export const editable=s=>['draft','changes'].includes(s)
export const reviewMoves={submitted:['review','changes'],review:['diligence','changes','declined'],diligence:['ready','changes','declined']}
export const textLimits={company:120,registration:60,project:110,purpose:1200,repayment:900,contact:100,location:150,assumptions:500,headline:72,teaser:300}
export const amounts=['amount','income','cash','debt','factor','months','revenue']
const round=n=>Math.round(n*100)/100
export function sanitize(raw) {
  if (!raw || typeof raw!=='object'||Array.isArray(raw)) throw Error('invalid')
  const data={}
  for(const [key,limit] of Object.entries(textLimits)){
    const v=raw[key]??''
    if(typeof v!=='string'||v.length>limit||/[\x00-\x08\x0b-\x1f]/.test(v))throw Error('invalid')
    data[key]=v.trim()
  }
  if(!currencies.includes(raw.currency)||!sectors.includes(raw.sector)||!/^[A-Z]{2}$/.test(raw.region)||typeof raw.region!=='string')throw Error('invalid')
  Object.assign(data,{currency:raw.currency,sector:raw.sector,region:raw.region})
  for(const k of amounts){
    const n=raw[k]
    if(n==null||n===''){data[k]='';continue}
    if(!['string','number'].includes(typeof n)||!/^\d{1,12}(\.\d{1,2})?$/.test(String(n)))throw Error('invalid')
    data[k]=Number(n)
  }
  if(data.sector==='property'){data.cash='';data.revenue=''}
  else data.location=''
  if(raw.design!=null){
    if(!validDesign(raw.design,data.sector)||!cycles.includes(raw.cycle)||!['equal','bullet'].includes(raw.amort))throw Error('invalid')
    const rate=raw.rate??''
    if(rate!==''&&(!['number','string'].includes(typeof rate)||!/^\d{1,3}(\.\d{1,2})?$/.test(String(rate))||+rate>100))throw Error('invalid')
    Object.assign(data,{design:raw.design,rate:rate===''?'':Number(rate),cycle:raw.cycle,amort:raw.amort})
  }
  return data
}

export function missingFields(data){
  const keys=['company','project','registration','purpose','repayment','contact','assumptions']
  if(data.sector==='property')keys.push('location')
  const bad=keys.filter(k=>!data[k]?.trim())
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contact))bad.push('contact')
  for(const k of ['amount','income','factor','months']) if(!(Number(data[k])>0))bad.push(k)
  if(!Number.isInteger(Number(data.months))||data.months>360)bad.push('months')
  if(data.debt===''||data.debt==null)bad.push('debt')
  if(data.sector==='company'){
    if(data.cash===''||data.cash==null)bad.push('cash')
    if(!(Number(data.revenue)>0))bad.push('revenue')
  }
  if(data.factor>100 || data.factor<0.1)bad.push('factor')
  if(data.design&&!cashPlan(data))bad.push('rate')
  if((data.headline||data.teaser)&&!profileFor(data))bad.push('teaser')
  return [...new Set(bad)]
}

// Property: annual NOI / cap rate. Company: enterprise value + cash - debt.
// Reported ratio uses gross property or enterprise value, never equity as denominator.
export function estimateProject(d){
  if(!d||['income','factor','amount','debt',...(d.sector==='company'?['cash']:[])].some(k=>d[k]===''||!Number.isFinite(+d[k])||+d[k]<0))return null
  if(+d.income<=0||+d.amount<=0||+d.factor<0.1||+d.factor>100)return null
  const property=d.sector==='property'
  const gross=property?Number(d.income)*100/d.factor:d.income*d.factor
  if(!Number.isFinite(gross)||gross>9e13)return null
  const range=[.8,1,1.2].map(scale=>round(gross*scale))
  if(!range[0]||!range.every(n=>Number.isSafeInteger(Math.round(n*100))))return null
  return {low:range[0],base:range[1],high:range[2],equity:round(gross+(property?0:Number(d.cash))-Number(d.debt)),
    ratio:round((Number(d.debt)+Number(d.amount))/gross*100),stressRatio:round((Number(d.debt)+Number(d.amount))/(gross*.8)*100),
    method:property?'NOI_CAP':'EV_EBITDA',version:1}
}
export function analysisMetrics(data,v){
  return {method:v.method,factor:Number(data.factor),months:Number(data.months),postDebtPercent:v.ratio,
    down20DebtPercent:v.stressRatio,negativeEquity:v.equity<0,
    ...(data.sector==='company'?{marginPercent:round(data.income/data.revenue*100)}:{})}
}
export function canMove(row,who,to){
  if(row.owner_id===who.id)return to==='withdrawn'&&['submitted','review','changes','diligence'].includes(row.stage)
  if(who.role!=='admin'||!Object.hasOwn(reviewMoves,row.stage)||!reviewMoves[row.stage].includes(to))return false
  if(to==='ready'&&row.events?.findLast(e=>e.stage==='diligence')?.actor===who.id)return false
  return true
}
