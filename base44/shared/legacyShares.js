import {kind} from './statement.js'

// Derive the residue from the decimal balance, avoiding 2.1 - 2 = 0.10000000000000009.
export function legacyShares(balances={}){
  const rows=[]
  for(const [key,n] of Object.entries(balances)){
    const symbol=key.toUpperCase()
    if(!/^[a-z][a-z0-9.-]{0,14}$/.test(key)||kind(key)!=='stock'||['SKHYV','XPT','XPD'].includes(symbol))continue
    if(!Number.isFinite(n)||n<=0||Number.isInteger(n))continue
    const shares=n<1?n:Number('0.'+String(n).split('.')[1])
    if(shares>0&&shares<1)rows.push({symbol,shares})
  }
  return rows
}

// Roll out to legacy holders only. An explicit admin stop always takes precedence.
export function saleEnabled(settings){
  return Array.isArray(settings)&&(settings.length===0||
    (settings.length===1&&settings[0]?.setting_value?.enabled===true))
}

export const legacyToleranceBps=50
export async function legacyOrder({db,user,body,price,postWallet,spread,feeRate}){
  const reject=(code='invalid')=>({success:false,code})
  const checkEnabled=async()=>{
    const settings=await db.SystemSetting.filter({setting_key:'legacy_fraction_sale'},'-created_date',2)
    return saleEnabled(settings)
  }
  const preview=body.action==='legacyPreview'
  if(!preview&&body.action!=='legacySell')return reject()
  if(!user?.email||!user.id||!body.version||body.currency!=='USD'||!await checkEnabled())return reject('disabled')
  const accounts=await db.User.filter({email:user.email})
  const account=accounts[0]
  if(accounts.length!==1||account.id!==user.id||!account.updated_date||(!preview&&account.updated_date!==body.version))return reject('changed')
  if(account.kyc_status!=='approved'||!['active','pending',undefined,null].includes(account.account_status))return reject('restricted')
  if(user.account_status==='suspended')return reject('restricted')
  const balances={...account.wallet_balances}
  const available=legacyShares(balances)
  const items=body.items
  if(!Array.isArray(items)||!items.length||items.length>30||new Set(items.map(r=>r?.symbol)).size!==items.length)return reject()
  for(const item of items){
    if(!available.some(r=>r.symbol===item?.symbol&&r.shares===item.shares))return reject('changed')
    if(!preview&&(!Number.isFinite(item.net)||item.net<=0))return reject()
  }
  const startedAt=Date.now()
  const lines=[]
  for(let i=0;i<items.length;i+=6){
    const group=await Promise.all(items.slice(i,i+6).map(async ({symbol,shares})=>{
      const mid=await price(symbol,true).catch(()=>null)
      if(!Number.isFinite(mid)||mid<=0)return {symbol,shares,unavailable:true}
      const bid=mid*(1-spread),gross=shares*bid,fee=gross*feeRate,net=gross-fee
      if(!Number.isFinite(net)||net<=0||fee<=0)return {symbol,shares,unavailable:true}
      return {symbol,shares,bid,gross,fee,net}
    }))
    lines.push(...group)
  }
  if(Date.now()-startedAt>60000)return reject('timeout')
  if(lines.some(r=>r.unavailable))return {...reject('noQuote'),symbols:lines.filter(r=>r.unavailable).map(r=>r.symbol)}
  const total=lines.reduce((n,r)=>n+r.net,0)
  if(!Number.isFinite(total))return reject()
  // A preview never posts. Bind confirmation to the version actually read here.
  if(preview)return {success:true,lines,total,version:account.updated_date}
  // Clients without the new confirmation disclosure retain their original floor.
  const bps=body.toleranceBps??0
  if(bps!==0&&bps!==legacyToleranceBps)return reject()
  const floor=1-bps/10000
  const below=lines.filter((r,i)=>r.net<items[i].net*floor-Number.EPSILON*items[i].net*4)
  if(below.length)return {...reject('slippage'),symbols:below.map(r=>r.symbol)}
  const usd=balances.usd??0,eve=balances.eve??0
  const reward=lines.reduce((n,r)=>n+r.fee*100,0)
  if(!Number.isFinite(usd)||!Number.isFinite(eve)||usd+total<=usd||eve+reward<=eve)return reject('precision')
  for(const r of lines)balances[r.symbol.toLowerCase()]=Math.floor(balances[r.symbol.toLowerCase()])
  balances.usd=usd+total
  balances.eve=eve+reward
  if(!await checkEnabled())return reject('disabled')
  // One conditional wallet update per batch. Incomplete ledger writes stay pending for review.
  try{
    const ticket=await postWallet(db,account,{wallet_balances:balances},'legacySell:'+lines.map(r=>r.symbol).join(','),true)
    for(const r of lines){
      await db.Transaction.create({transaction_type:'swap',user_email:account.email,reference_id:ticket.id,
        from_asset:r.symbol,to_asset:'USD',amount_usd:r.gross,fee_usd:r.fee,exchange_rate:r.bid,
        source_quantity:r.shares,target_quantity:r.net,executed_quantity:r.shares,status:'completed',
        description:JSON.stringify({side:'sell',symbol:r.symbol,shares:r.shares,currency:'USD',legacyFraction:true,toleranceBps:bps,previewNet:items.find(i=>i.symbol===r.symbol).net})})
    }
    await db.Transaction.create({transaction_type:'eve_reward',user_email:account.email,reference_id:ticket.id,
      to_asset:'EVE',amount_usd:reward/100,eve_amount:reward,status:'completed'})
    await ticket.finish()
    return {success:true,lines,total,reference:ticket.id}
  }catch{return {success:false,review:true,code:'review'}}
}
