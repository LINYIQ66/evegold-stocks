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
