export const designs = {
  working:'company',trade:'company',equipment:'company',energy:'company',
  office:'property',logistics:'property',hospitality:'property',rental:'property'
}
export const galleryStates=['requested','visible','paused']
export const cycles=['1','3','6','12','end']
const cents=v=>BigInt(Math.round(Number(v)*100))
const decimal=v=>['number','string'].includes(typeof v)&&/^\d{1,12}(\.\d{1,2})?$/.test(String(v))
export function validDesign(key,sector){
  return typeof key==='string'&&Object.hasOwn(designs,key)&&designs[key]===sector
}
export function validTerms(d){
  return validDesign(d.design,d.sector)&&decimal(d.rate)&&+d.rate<=100&&cycles.includes(d.cycle)&&
    ['bullet','equal'].includes(d.amort)&&!(d.cycle==='end'&&d.amort==='equal')
}
// Monthly 30/360 accrual. Round cumulative interest to cents at each payment,
// so the sum of payments always reconciles with accrued interest.
export function cashPlan(d){
  if(!validTerms(d)||!decimal(d.amount)||+d.amount<=0||!/^\d{1,3}$/.test(String(d.months))||+d.months<1||+d.months>360)return null
  const n=+d.months,step=d.cycle==='end'?n:+d.cycle, count=Math.ceil(n/step)
  const initial=cents(d.amount),bps=cents(d.rate)
  let open=initial,accrual=0n,paid=0n,previous=0
  const rows=[]
  if(d.amort==='equal'&&initial<BigInt(count))return null
  for(let i=1;i<=count;i++){
    const month=Math.min(i*step,n)
    accrual+=open*bps*BigInt(month-previous)
    const cumulative=(accrual+60000n)/120000n
    const principal=i===count?open:d.amort==='equal'?initial/BigInt(count):0n
    const interest=cumulative-paid
    if(cumulative+initial>BigInt(Number.MAX_SAFE_INTEGER))return null
    open-=principal
    rows.push({month,principal:Number(principal),interest:Number(interest),due:Number(principal+interest),balance:Number(open)})
    previous=month;paid=cumulative
  }
  return {rows,interest:Number(paid),total:Number(initial+paid)}
}
export function profileFor(data){
  const title=data.headline?.trim(), description=data.teaser?.trim()
  if(!validDesign(data.design,data.sector)||!title||!description||title.length>72||description.length<12||description.length>300)return null
  if(/https?:|www\.|@|[<>%％]|\d{7,}/i.test(title+' '+description))return null
  return {title,description,sector:data.sector,region:data.region,design:data.design}
}
