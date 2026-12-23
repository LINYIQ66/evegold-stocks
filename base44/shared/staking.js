export const plans = Object.freeze({GOLD:4.5,SILVER:4.5,PLATINUM:4.5,PALLADIUM:4.5,USDT:4.5,BTC:2,ETH:2})
export const stakeKey = asset => ['BTC','ETH'].includes(asset)?'crypto_'+asset.toLowerCase():asset.toLowerCase()
// Historic stakes worth less than this, rewards included, are matched and released without staff.
export const autoReleaseLimit = 500000
export const annual = (amount,apr) => amount*apr/100
export function earned(row,now=Date.now()){
  const elapsed=now-Date.parse(row.start_date)
  if(!Number.isFinite(elapsed)||elapsed<0||!Number.isFinite(row.amount)||row.amount<=0||
    !Number.isFinite(row.apr)||row.apr<=0)return null
  return annual(row.amount,row.apr)*elapsed/31536000000
}
export function stakeTotals(rows,prices,now){
  let total=0,year=0,accrued=0
  const missing=new Set()
  for(const row of rows){
    const price=prices[stakeKey(row.asset)]
    const reward=earned(row,now)
    if(!Number.isFinite(price)||price<=0||reward===null){missing.add(row.asset);continue}
    total+=row.amount*price
    year+=annual(row.amount,row.apr)*price
    accrued+=reward*price
  }
  return missing.size?{missing:[...missing]}:{total,year,accrued,missing:[]}
}