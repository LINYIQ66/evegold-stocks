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
    const price = Number(key === 'eve' ? 0.01 : prices[key] || stocks[symbol]?.price)
    const value = price > 0 && Number.isFinite(price) ? units * price : null
    positions.push({ key, symbol: symbol.replace(/^CRYPTO_/, ''), value })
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
export function equity(assets,loans,prices){
  const gross=assets.missing.length||!Number.isFinite(assets.total)?null:assets.total
  const unknown={gross,net:null,principal:null,interest:null,debt:null}
  if(!Array.isArray(loans))return {...unknown,reason:'借据未能加载，请刷新核对'}
  let principal=0,interest=0
  for (const loan of loans){
    if(![loan.principal,loan.interest,loan.due].every(Number.isFinite))return {...unknown,reason:'存在处理中或资料不完整的借据，请核对'}
    const rate=['USD','USDT'].includes(loan.currency)?1:prices[loan.currency.toLowerCase()]
    if(!Number.isFinite(rate)||rate<=0)return {...unknown,reason:'缺少借款币种汇率 · '+loan.currency}
    principal+=loan.principal*rate
    interest+=loan.interest*rate
  }
  const debt=principal+interest
  return {gross,principal,interest,debt,net:gross===null?null:gross-debt,
    reason:gross===null?'部分持仓缺少报价，暂不显示净资产':loans.some(l=>l.legacy)?'含历史借据，抵押记录待核对':''}
}
