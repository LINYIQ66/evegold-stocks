export const AUTO_CAP = 500000
export function cashKey(currency='USD') {
  if (!['USD','USDT'].includes(currency)) throw Error('无效币种')
  return currency.toLowerCase()
}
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
  if (!repay && loan.group === 'stock' && !Number.isSafeInteger(units)) throw Error('股票仅支持整股抵押')
  if (!(Number.isFinite(units) && units > 0 && Number(units.toFixed(8)) === units &&
    Number.isFinite(amount) && amount > 0 && Number(amount.toFixed(2)) === amount)) throw Error('金额或精度无效')
  const wallet = {...account.wallet_balances}
  const locked = {...account.locked_balances}
  const free = wallet[key] ?? 0
  const held = locked[key] ?? 0
  const cash = cashKey(loan.currency)
  const usd = wallet[cash] ?? 0
  if (![free,held,usd].every(n => Number.isFinite(n) && n >= 0)) throw Error('余额异常')
  if (repay) {
    if (usd < amount || held < units) throw Error('还款币种余额或锁仓数量不足')
  } else {
    if (free < units) throw Error('可用持仓不足')
    if (amount > AUTO_CAP) throw Error("超过单笔自动审批上限")
    if (amount > ceiling(units, price)) throw Error('超出最新可借额度，请刷新报价')
  }
  const delta = repay ? -units : units
  wallet[key] = Number((free - delta).toFixed(12))
  locked[key] = Number((held + delta).toFixed(12))
  wallet[cash] = Number((usd + (repay ? -amount : amount)).toFixed(12))
  return { wallet_balances: wallet, locked_balances: locked }
}

// Current loan snapshot, separate from period cash flows. Native units first.
export async function outstanding(db,account,now=Date.now()){
  if(!account?.id || !account.email) throw Error('Missing account')
  async function fetchRows(entity,query,metal){
    const found=new Map()
    for(let offset=0;offset<50000;offset+=500){
      const page=await entity.filter(query,'created_date',500,offset)
      if(!Array.isArray(page))throw Error('Missing loans')
      for(const row of page){
        const owned=row.user_email?row.user_email===account.email:metal&&row.created_by_id===account.id
        if(!owned||['repaid','cancelled','liquidated'].includes(row.status))continue
        if(!row.id)throw Error('Missing loan reference')
        found.set(row.id,liability(row,metal,now))
      }
      if(page.length<500)return [...found.values()]
    }
    throw Error('Incomplete loan data')
  }
  const owner={user_email:account.email}
  const lists=await Promise.all([
    fetchRows(db.SecuredLoan,{...owner,status:{$in:['active','opening','closing']}},false),
    fetchRows(db.Loan,{$or:[owner,{created_by_id:account.id}],status:{$in:['active','processing_review']}},true)
  ])
  return lists.flat()
}
function liability(row,metal,now){
  const currency=String(metal?row.loan_asset:row.currency??'USD').toUpperCase()
  const principal=metal?row.loan_amount:row.principal
  const apr=metal?row.interest_rate:row.apr
  const carry=metal?(row.unpaid_interest??0):0
  const start=Date.parse(metal?row.interest_since||row.created_date:row.created_date)
  const valid=row.status==='active'&&principal>0&&[principal,apr,carry,start].every(Number.isFinite)&&
    apr>=0&&carry>=0&&start<=now+60000&&/^[A-Z]{3,4}$/.test(currency)
  const days=Math.max(0,Math.floor((now-start)/86400000))
  const due=valid?(metal?principal+(carry+principal*apr*days/36500):amountDue(row,now)):null
  const ok=Number.isFinite(due)&&due>=principal
  return {id:row.id,currency,status:row.status,collateral:metal?row.collateral_asset:row.symbol,
    principal:ok?principal:null,interest:ok?(metal?due-principal:Math.round((due-principal)*100)/100):null,
    due:ok?due:null,legacy:metal&&row.ledger_verified!==true}
}
