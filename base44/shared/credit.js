export const APR = 8.5
export const LIMIT = 70
export const assets = {
  crypto: ['BTC','ETH','SOL','BNB','XRP','ADA','DOGE','AVAX','LINK','LTC'],
  stock: ['AAPL','MSFT','NVDA','AMZN','GOOGL','META','TSLA','AMD','INTC','SNDK','MU','MSTR','PLTR','HOOD','NFLX','ORCL','COIN','BABA','CRWV']
}

export function keyFor(group, symbol) {
  if (!Object.hasOwn(assets, group) || !assets[group].includes(symbol)) throw Error('不支持此抵押物')
  return (group === 'crypto' ? 'crypto_' : '') + symbol.toLowerCase()
}

// Round down to cents before displaying or authorizing any principal.
function decimal(n) {
  const [mantissa, exponent = '0'] = String(n).split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  return [BigInt(whole + fraction), Number(exponent) - fraction.length]
}

export function ceiling(units, price) {
  if (![units,price].every(n => Number.isFinite(n) && n > 0)) return 0
  const [u, a] = decimal(units)
  const [p, b] = decimal(price)
  const scale = 10n ** BigInt(Math.abs(a+b))
  const product = u * p * BigInt(LIMIT)
  const cents = Number(a+b < 0 ? product / scale : product * scale)
  return Number.isSafeInteger(cents) ? cents / 100 : 0
}

export function amountDue(loan, now = Date.now()) {
  const days = Math.max(0, Math.floor((now - Date.parse(loan.created_date)) / 86400000))
  return Math.round(loan.principal * (100 + days * loan.apr / 365)) / 100
}

export function balances(account, loan, amount, repay, price) {
  const key = keyFor(loan.group, loan.symbol)
  const units = loan.units
  if (!(Number.isFinite(units) && units > 0 && Number(units.toFixed(8)) === units &&
    Number.isFinite(amount) && amount > 0 && Number(amount.toFixed(2)) === amount)) throw Error('金额或精度无效')
  const wallet = {...account.wallet_balances}
  const locked = {...account.locked_balances}
  const free = wallet[key] ?? 0
  const held = locked[key] ?? 0
  const usd = wallet.usd ?? 0
  if (![free,held,usd].every(n => Number.isFinite(n) && n >= 0)) throw Error('余额异常')
  if (repay) {
    if (usd < amount || held < units) throw Error('美元余额或锁仓数量不足')
  } else {
    if (free < units) throw Error('可用持仓不足')
    if (amount > ceiling(units, price)) throw Error('超出最新可借额度，请刷新报价')
  }
  const delta = repay ? -units : units
  wallet[key] = Number((free - delta).toFixed(12))
  locked[key] = Number((held + delta).toFixed(12))
  wallet.usd = Number((usd + (repay ? -amount : amount)).toFixed(12))
  return { wallet_balances: wallet, locked_balances: locked }
}
