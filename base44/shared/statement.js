const cash = new Set('USD USDT EUR GBP SGD JPY TWD NZD HKD AUD CAD AED CNH CNY INR MYR THB VND IDR LAK CHF'.split(' '))
const metals = new Set(['GOLD','SILVER','PLATINUM','PALLADIUM','XAU','XAG'])
export const code = key => String(key || '').replace(/^frozen_/i,'').toUpperCase()
export function kind(key) {
  const s=code(key)
  if (s.startsWith('CRYPTO_') || s==='USDT') return 'crypto'
  if (metals.has(s)) return 'metal'
  if (cash.has(s)) return 'cash'
  return s==='EVE' ? 'reward' : 'stock'
}
export function quantity(n,key) {
  if(!Number.isFinite(n)) return '—'
  if(cashBalance(key))return cashText(n)
  const type=kind(key)
  const digits=type==='stock'?0:type==='crypto'?4:2
  const rounded=type==='stock'?Math.trunc(n):n
  const text=rounded.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})
  if(n && Number(text.replaceAll(',',''))===0) return (n<0?'−':'')+'<'+(10**-digits).toFixed(digits)
  return text + (type==='stock' && rounded!==n?'⁺':'')
}
const moneyFormat=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
export function cashText(n){
  if(!Number.isFinite(n))return '—'
  if(n!==0&&Math.abs(n)<0.01)return (n<0?'−':'')+'<0.01'
  return moneyFormat.format(n)
}
export function walletUnits(n,key) {
  if(!Number.isFinite(n)) return '—'
  if(kind(key)!=='stock')return quantity(n,key)
  if(Number.isInteger(n))return n.toLocaleString('en-US')
  return Math.abs(n)<1e-20?String(n):n.toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:20})
}
// Available cash must never suggest more spendable cents than the wallet holds.
const spendable = new Intl.NumberFormat('en-US',{
  minimumFractionDigits:2,maximumFractionDigits:2,roundingMode:'trunc'
})
export const cashBalance = key => cash.has(code(key)) || code(key)==='CRYPTO_USDT'
// Format monetary fragments of old generated descriptions at read time only.
export function currencyNote(value){
  if(typeof value!=='string')return ''
  const note=value.trim()
  if(note.startsWith('{')){
    try {
      const order=JSON.parse(note)
      if(order.limitPrice&&order.symbol&&['buy','sell'].includes(order.side))
        return [order.symbol,order.side==='buy'?'限价买入':'限价卖出',cashText(order.limitPrice),order.currency].join(' ')
    }catch{ /* Unstructured memo */ }
  }
  return value.replace(/(\$)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{3,}(?:e[+-]?\d+)?)(?=\s|$|[^\w])/gi,(all,prefix,raw,at,line)=>{
    const asset=line.slice(at+all.length).match(/^\s+([A-Z]+)\b/)?.[1]
    return prefix||cashBalance(asset)?(prefix||'')+cashText(Number(raw.replaceAll(",",""))):all
  })
}
export function availableQuantity(n,key,other=quantity) {
  if (!Number.isFinite(n)) return '—'
  if (!cashBalance(key)) return other(n,key)
  return spendable.format(n)
}
export const daySG = time => new Date(new Date(time).getTime()+28800000).toISOString().slice(0,10)
export const stamp = time => new Date(Date.parse(time)+28800000).toISOString().slice(0,19).replace('T',' ')
export function period(start,end) {
  const parse = value=>{
    if(typeof value!=='string'||!/^20\d\d-\d\d-\d\d$/.test(value)) throw Error('日期格式错误')
    const t=Date.parse(value+'T00:00:00+08:00')
    if(!Number.isFinite(t)||daySG(t)!==value) throw Error('无效日期')
    return t
  }
  const lo=parse(start), hi=parse(end)+86400000
  if(hi<=lo || hi-lo>366*86400000) throw Error('请选择 1 至 366 天')
  return {$gte:new Date(lo).toISOString(),$lt:new Date(hi).toISOString()}
}
export function positions(user) {
  const w=user.wallet_balances||{}, l=user.locked_balances||{}
  const keys=[...new Set([...Object.keys(w),...Object.keys(l)].map(k=>k.replace(/^frozen_/i,'')))]
  return keys.map(k=>{
    const free=Number(w[k]??0),frozen=Number(w['frozen_'+k]??0),locked=Number(l[k]??0)
    return {symbol:code(k),free,frozen,locked,total:free+frozen+locked}
  }).filter(r=>r.free||r.frozen||r.locked).sort((a,b)=>a.symbol.localeCompare(b.symbol))
}
// Project incoming funds for customers without changing the audit trail.
function lockedCredit(tx) {
  return tx.creditLocked===true || /^(?:admin credit locked\b|added .+ to locked balance\b)/i.test(String(tx.description||'').trim())
}
export function customerTransaction(tx) {
  if(tx.transaction_type!=='deposit') return tx
  const result={...tx,creditLocked:lockedCredit(tx)}
  for(const field of ['description','created_by','created_by_id','admin_notes','admin_email']) delete result[field]
  return result
}
export function creditLabel(row,copy=(_zh,en)=>en) {
  if((row.transaction_type??row.side)!=='deposit') return null
  return lockedCredit(row)
    ? copy('账户入账（已锁定）','Account credit (locked)','Dana masuk (terkunci)','Ghi có tài khoản (đã khóa)','เงินเข้าบัญชี (ล็อก)')
    : copy('账户入账','Account credit','Dana masuk','Ghi có tài khoản','เงินเข้าบัญชี')
}
export function activity(tx) {
  let m={}
  try { m=JSON.parse(tx.description)||{} } catch { /* legacy text */ }
  const from=code(tx.from_asset),to=code(tx.to_asset)
  const type=tx.transaction_type
  const funding=['deposit','withdrawal'].includes(type)
  const swap=type==='swap'
  const side=swap?(m.side==='buy'||m.side==='sell'?m.side:
    cash.has(from)&&!cash.has(to)?'buy':cash.has(to)&&!cash.has(from)?'sell':'swap'):type
  const asset=code(tx.asset)||(side==='buy'?to:side==='sell'?from:type==='deposit'?to||from:from||to)
  const fee=Number.isFinite(tx.fee_usd)?tx.fee_usd:null
  const amount=Number.isFinite(tx.amount_usd)?tx.amount_usd:null
  const price=Number.isFinite(tx.exchange_rate)&&tx.exchange_rate>0?tx.exchange_rate:null
  const flags=[]
  if(tx.status==='processing_review') flags.push('待核账')
  if(tx.status==='completed' && (amount===null || amount<0)) flags.push('金额待核')
  if(swap && tx.status==='completed' && (!from||!to||!price)) flags.push('成交信息不全')
  if(swap && tx.status==='completed' && (fee===null || fee<0 || fee>amount)) flags.push('费用待核')
  if(funding && tx.status==='completed' && !tx.reference_id) flags.push('未关联申请号')
  if(funding && !asset) flags.push('缺少币种')
  const text=String(tx.description||'')
  const native=tx.native_amount??(funding&&asset==='USD'?amount:null)
  if(funding && asset!=='USD' && tx.native_amount==null) flags.push('原币金额待核')
  const match=text.match(/^([0-9.e+-]+) [A-Z0-9_]+ → .*?; ([0-9.e+-]+) [A-Z0-9_]+ fee .*?; ([0-9.e+-]+) [A-Z0-9_]+ net$/i)
  let units=tx.executed_quantity??(side==='buy'?m.sharesReceived:side==='sell'?m.shares:null)
  const source=tx.source_quantity ?? (match?Number(match[1]):null)
  const target=tx.target_quantity ?? (match?Number(match[3]):null)
  if(side==='buy' && target!=null)units=target
  if(side==='sell' && source!=null)units=source
  if(match && side!=='swap') units=Number(side==='buy'?match[3]:match[1])
  if(!Number.isFinite(units)) units=null
  if(swap && tx.status==='completed' && units===null && !match &&
      !(Number.isFinite(source)&&source>0&&Number.isFinite(target)&&target>0)) flags.push('缺成交数量')
  const executed=tx.executed_at||m.executedAt
  const posted=Number.isFinite(Date.parse(executed)) ? executed : tx.created_date
  return {id:tx.id,created:tx.created_date,posted,side,from,to,asset,units,source,target,fee,price,status:tx.status,
    amount:funding?native:amount,currency:funding?asset||'UNKNOWN':'USD',flags,
    reference:tx.reference_id||'',reported:amount,funding,swap,...(type==='deposit'?{creditLocked:lockedCredit(tx)}:{})}
}
// Legacy non-USD rows may carry a native amount in amount_usd; never label it USD.
export function transactionAmount(tx){
  if(!['deposit','withdrawal'].includes(tx.transaction_type))return cashText(tx.amount_usd)+' USD'
  const row=activity(tx)
  return quantity(row.amount,row.currency)+' '+row.currency
}
export function summarize(rows) {
  const funds=new Map()
  let buys=0,sells=0,fees=0,trades=0,exceptions=0,completed=0
  for(const r of rows){
    if(r.flags.length) exceptions++
    if(r.status!=='completed') continue
    completed++
    if(r.fee>0) fees+=r.fee
    if(r.funding && r.currency!=='UNKNOWN' && r.amount>0){
      const f=funds.get(r.currency)||{currency:r.currency,inbound:0,outbound:0}
      if(r.side==='deposit')f.inbound+=r.amount
      else f.outbound+=r.amount
      funds.set(r.currency,f)
    }
    if(!r.swap) continue
    trades++
    if(r.side==='buy' && r.amount>0) buys+=r.amount
    if(r.side==='sell' && r.amount>0) sells+=r.amount
  }
  return {funds:[...funds.values()],buys,sells,fees,trades,exceptions,completed}
}
export function csvCell(value) {
  const raw=String(value??'')
  const safe=typeof value==='string' && /^[\s\u0000-\u001f]*[=+@-]/.test(raw)?"'"+raw:raw
  return '"'+safe.replaceAll('"','""')+'"'
}
