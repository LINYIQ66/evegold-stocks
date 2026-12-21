import { freshFx } from '../../base44/shared/forex.js'
export function portfolio(user, prices, stocks) {
  const wallet = user?.wallet_balances || {}
  const locked = user?.locked_balances || {}
  const keys = new Set([...Object.keys(wallet), ...Object.keys(locked)].map(k => k.replace(/^frozen_/, '')))
  const positions = []
  let total = 0
  for (const key of keys) {
    // Pending orders reserve existing funds. Only separately booked freezes add to raw balances.
    const units = Number(wallet[key] || 0) + Number(wallet['frozen_' + key] || 0) + Number(locked[key] || 0)
    if (!(units > 0)) continue
    const symbol = key.toUpperCase()
    const price = Object.hasOwn(currencySigns,symbol) ? usdRate(symbol,prices)
      : Number(key==='eve'?0.01:prices[key]||stocks[symbol]?.price)
    const value = price > 0 && Number.isFinite(price) ? units * price : null
    positions.push({ key, units, price, symbol: symbol.replace(/^CRYPTO_/, ''), value })
    total += value ?? 0
  }
  positions.sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  return { total, positions, missing: positions.filter(p => p.value === null) }
}

export function rankStocks(stocks, quotes, mode) {
  if (!mode) return stocks
  return [...stocks].sort((a, b) => {
    const x = quotes[a.symbol]?.change
    const y = quotes[b.symbol]?.change
    if (!Number.isFinite(x)) return Number.isFinite(y) ? 1 : 0
    return Number.isFinite(y) ? mode * (y - x) : -1
  })
}

// A missing loan feed is not an empty loan book. Never clamp negative equity.
export function equity(assets,loans,prices,currency='USD'){
  const gross=assets.missing.length||!Number.isFinite(assets.total)?null:assets.total
  const unknown={gross,net:null,principal:null,interest:null,debt:null}
  if(!Array.isArray(loans))return {...unknown,reason:'借据未能加载，请刷新核对'}
  let principal=0,interest=0
  for (const loan of loans){
    if(![loan.principal,loan.interest,loan.due].every(Number.isFinite))return {...unknown,reason:'存在处理中或资料不完整的借据，请核对'}
    const rate=unitPrice(loan.currency,prices,currency)
    if(!Number.isFinite(rate)||rate<=0)return {...unknown,reason:'缺少借款币种汇率 · '+loan.currency}
    principal+=loan.principal*rate
    interest+=loan.interest*rate
  }
  const debt=principal+interest
  return {gross,principal,interest,debt,net:gross===null?null:gross-debt,
    reason:gross===null?'部分持仓缺少报价，暂不显示净资产':loans.some(l=>l.legacy)?'含历史借据，抵押记录待核对':''}
}

// Wallet valuation is a read-only presentation. Every FX quote is USD per unit.
// The platform stores renminbi under CNH using the CNY reference quote.
export const currencySigns = {
  USD:'$', CNH:'¥', AUD:'A$', NZD:'NZ$', SGD:'S$', EUR:'€', GBP:'£', JPY:'JP¥',
  HKD:'HK$', CAD:'C$', TWD:'NT$', AED:'AED', INR:'₹', MYR:'RM', THB:'฿',
  VND:'₫', IDR:'Rp', LAK:'₭', USDT:'₮'
}
export const walletCurrencies=Object.keys(currencySigns)

// Match the server's maximum age and clock skew. Crypto quotes cannot fill fiat gaps.
export function walletQuotes(data,crypto={},now=Date.now()){
  const feed=data?.success && !data.fallback ? data : {}
  const stamp=Date.parse(feed.forexUpdatedAt)
  const usable=freshFx(stamp,now)
  const prices={...crypto,...feed.prices,usd:1,usdt:1}
  if(feed.metalSource!=='spot'){
    for(const key of ['gold','silver','platinum','palladium'])delete prices[key]
  }
  for(const code of walletCurrencies){
    if(code==='USD'||code==='USDT')continue
    const key=code.toLowerCase()
    if(!usable || !Number.isFinite(feed.prices?.[key]) || feed.prices[key]<=0)delete prices[key]
  }
  return {prices,fxAt:usable?stamp:null}
}

function usdRate(code,prices) {
  if(code==='USD'||code==='USDT')return 1
  const rate=prices[code.toLowerCase()]
  return Number.isFinite(rate)&&rate>0 ? rate : null
}

function unitPrice(symbol,prices,currency,usdPrice) {
  if(typeof symbol!=='string')return null
  if(symbol===currency)return 1
  const base=usdRate(currency,prices)
  const quote=Object.hasOwn(currencySigns,symbol)?usdRate(symbol,prices):usdPrice
  return base && Number.isFinite(quote) && quote>0 ? quote/base : null
}

export function walletView(user,prices,stocks,loans,preference='auto'){
  const assets=portfolio(user,prices,stocks)
  const only=assets.positions.length===1?assets.positions[0].key.toUpperCase():null
  const automatic=walletCurrencies.includes(only)?only:'USD'
  const selected=walletCurrencies.includes(preference)?preference:'auto'
  const currency=selected==='auto'?automatic:selected
  const priceIn=(symbol,price)=>unitPrice(symbol,prices,currency,price)
  const positions=assets.positions.map(row=>{
    const rate=priceIn(row.key.toUpperCase(),row.price)
    return {...row,value:rate===null?null:row.units*rate}
  }).sort((a,b)=>(b.value??0)-(a.value??0))
  const missing=positions.filter(row=>row.value===null)
  const total=positions.reduce((sum,row)=>sum+(row.value??0),0)
  const value=equity({total,missing},loans,prices,currency)
  return {currency,automatic,selected,priceIn,positions,missing,value,
    total:missing.length && missing.length===positions.length ? null : total,
    canSelect:code=>code===only||Boolean(usdRate(code,prices))}
}

export function walletMoney(currency,locale){
  const sign=currencySigns[currency]
  const format=new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:2})
  return n=>{
    if(!Number.isFinite(n))return '—'
    const amount=n!==0&&Math.abs(n)<0.01?'<0.01':format.format(Math.abs(n))
    return (n<0?'−':'')+sign+(/[a-z]$/i.test(sign)?' ':'')+amount
  }
}
