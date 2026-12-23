// Pure withdrawal rules, used by the form for instant feedback and by the server as the authority.
export const withdrawAssets = 'cnh usd usdt sgd hkd eur gbp aud nzd cad aed jpy twd myr thb vnd idr lak'.split(' ')
export const networks = ['usdt_trc20','usdt_erc20','usdt_sol']
// Bank-card identity match: name, ID number, card number and bank-reserved mobile.
export const cardChecks = ['name','idCard','bankCard','phone']
export const requiredChecks = asset => String(asset).toLowerCase()==='cnh' ? cardChecks : ['beneficiary']

const fields = {
  card:['beneficiaryName','idNumber','accountNumber','bankName','branch','phone'],
  bank:['beneficiaryName','bankName','swiftCode','accountNumber'],
  crypto:['walletAddress']
}
export const destinationKind = asset => asset==='cnh' ? 'card' : asset==='usdt' ? 'crypto' : 'bank'
export const destinationFields = asset => fields[destinationKind(asset)]

export function validCard(number) {
  if (!/^\d{16,19}$/.test(number)) return false
  let sum = 0
  for (let i = 0; i < number.length; i++) {
    let n = Number(number[number.length-1-i])
    if (i % 2) n = n*2 > 9 ? n*2-9 : n*2
    sum += n
  }
  return sum % 10 === 0
}

export function validChineseId(id, now=new Date()) {
  if (!/^[1-9]\d{16}[\dX]$/.test(id)) return false
  const day = id.slice(6,10)+'-'+id.slice(10,12)+'-'+id.slice(12,14)
  const born = new Date(day)
  if (Number.isNaN(born.getTime()) || born.toISOString().slice(0,10)!==day) return false
  const adult = new Date(born)
  adult.setUTCFullYear(adult.getUTCFullYear()+18)
  if (adult > now) return false
  const weights = [7,9,10,5,8,4,2,1,6,3,7,9,10,5,8,4,2]
  return '10X98765432'[weights.reduce((sum,w,i)=>sum+w*Number(id[i]),0)%11] === id[17]
}

export function cleanDestination(asset, raw) {
  return Object.fromEntries(destinationFields(asset).map(key=>{
    let value = typeof raw?.[key]==='string' ? raw[key].trim() : ''
    if (['accountNumber','phone','swiftCode','idNumber','walletAddress'].includes(key)) value = value.replace(/\s/g,'')
    if (key==='swiftCode' || key==='idNumber') value = value.toUpperCase()
    return [key,value]
  }))
}

// Returns the names of the fields that need correcting.
export function destinationErrors(asset, method, details) {
  const card = asset==='cnh'
  const rules = {
    beneficiaryName:v=>card ? /^[\p{Script=Han}·]{2,30}$/u.test(v) : v.length>=2 && v.length<=140,
    idNumber:v=>validChineseId(v),
    accountNumber:v=>card ? validCard(v) : /^[A-Za-z0-9-]{5,34}$/.test(v),
    bankName:v=>v.length>=2 && v.length<=100,
    branch:v=>v.length>=2 && v.length<=120,
    phone:v=>/^1[3-9]\d{9}$/.test(v),
    swiftCode:v=>/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v),
    walletAddress:v=>method==='usdt_erc20' ? /^0x[0-9a-fA-F]{40}$/.test(v) :
      method==='usdt_trc20' ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(v) : /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)
  }
  return destinationFields(asset).filter(key=>!rules[key](details[key]||''))
}

export const validAmount = n => typeof n==='number' && Number.isFinite(n) && n>0 &&
  Number.isSafeInteger(Math.round(n*100)) && Math.round(n*100)/100===n
export const available = n => Number.isFinite(n) && n>0 ? Math.floor(n*100+1e-7)/100 : 0
export const privateFile = uri => typeof uri==='string' && uri.length>0 && uri.length<=2048 && !/^(?:https?:|data:|javascript:|\/\/)/i.test(uri)

// Move money in exact cents where the balance is exact cents; keep older fractional balances untouched.
export function shift(before, delta) {
  const cents = Math.round(before*100)
  const after = cents/100===before ? (cents+Math.round(delta*100))/100 : before+delta
  return after<0 && after>-1e-6 ? 0 : after
}