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
// A successful wallet write changes updated_date before any ledger rows are created.
// Only close abandoned, unmodified reservations, never replay a trade.
async function expireUnwritten(db,user,ticket){
  if(!ticket?.id||ticket.account!==user.id||ticket.state!=='pending'||
     !/^legacySell:[0-9a-f-]{36}$/.test(ticket.operation)||
     !(Date.parse(ticket.created_date)<Date.now()-15*60000)||
     !(Date.parse(ticket.version)<=Date.parse(ticket.created_date)))return false
  const entries=await db.Transaction.filter({reference_id:ticket.id},'-created_date',1)
  if(entries.length)return false
  const accounts=await db.User.filter({email:user.email})
  if(accounts.length!==1||accounts[0].id!==ticket.account||accounts[0].updated_date!==ticket.version)return false
  const result=await db.WalletPosting.updateMany({id:ticket.id,account:user.id,state:'pending',version:ticket.version,operation:ticket.operation},
    {$set:{state:'cancelled'}})
  return result?.updated===1
}

// Outside regular hours the last trade is too old, but live bids still exist.
// Use the best recent bid, and only when it is within 5% of the latest regular close:
// thin sessions can show bids far away from the market. The first feed supplies that close.
export function closedMarketBid(feeds,symbol,recent,now=Date.now()){
  const bar=feeds[0]?.[symbol]?.dailyBar
  if(!(bar?.c>0&&now-Date.parse(bar.t)<6*86400000))return null
  const bids=feeds.map(feed=>feed?.[symbol]?.latestQuote).filter(quote=>{
    try{recent(quote?.t)}catch{return false}
    return Number.isFinite(quote.bp)&&Math.abs(quote.bp/bar.c-1)<=.05
  }).map(quote=>quote.bp)
  return bids.length?Math.max(...bids):null
}

// One quote snapshot per provider per request. Never reuse the preview on confirmation.
export async function fractionPrices(symbols,stocks,cmc,alpaca,recent,closedFeeds){
  const primary=stocks.filter(s=>symbols.includes(s.symbol))
  const secondary=symbols.filter(symbol=>!primary.some(s=>s.symbol===symbol))
  const quotes=new Map()
  const accept=(symbol,price,time)=>{
    try{recent(time)}catch{return}
    if(Number.isFinite(price)&&price>0)quotes.set(symbol,price)
  }
  async function exchange(list){
    if(!list.length)return
    const data=await alpaca(list).catch(()=>null)
    for(const symbol of list){
      const row=data?.trades?.[symbol]
      accept(symbol,row?.p,row?.t)
    }
  }
  await Promise.all([exchange(secondary),(async()=>{
    if(!primary.length)return
    const reply=await cmc(primary.map(s=>s.id)).catch(()=>null)
    for(const {id,symbol} of primary){
      const row=reply?.data?.[id]?.quote?.USD
      accept(symbol,row?.price,row?.last_updated)
    }
    await exchange(primary.map(s=>s.symbol).filter(symbol=>!quotes.has(symbol)))
  })()])
  const missing=symbols.filter(symbol=>!quotes.has(symbol))
  if(closedFeeds&&missing.length){
    const feeds=await closedFeeds(missing)
    for(const symbol of missing){
      const bid=closedMarketBid(feeds,symbol,recent)
      if(bid)quotes.set(symbol,bid)
    }
  }
  return quotes
}

export async function legacyOrder({db,user,body,price,batchPrice,postWallet,spread,feeRate}){
  const reject=(code='invalid')=>({success:false,code})
  const request=body.requestId
  if(request!==undefined&&(typeof request!=='string'||!/^[0-9a-f-]{36}$/.test(request)))return reject()
  const operation=request?'legacySell:'+request:null
  if(body.action==='legacyStatus'){
    if(!operation||!user?.id||!user.email)return reject()
    const tickets=await db.WalletPosting.filter({account:user.id,operation},'-created_date',2)
    if(tickets.length!==1)return reject('review')
    const ticket=tickets[0]
    if(ticket.state==='cancelled'||await expireUnwritten(db,user,ticket))return reject('notSold')
    if(ticket.state!=='posted')return {...reject('review'),reference:ticket.id}
    const entries=await db.Transaction.filter({user_email:user.email,reference_id:ticket.id,status:'completed'},'created_date',32)
    const lines=entries.filter(r=>r.transaction_type==='swap'&&r.to_asset==='USD')
      .map(r=>({symbol:r.from_asset,shares:r.source_quantity,net:r.target_quantity}))
    if(!lines.length||lines.length+1!==entries.length||!entries.some(r=>r.transaction_type==='eve_reward')||
      lines.some(r=>!Number.isFinite(r.net)||r.net<=0))return reject('review')
    return {success:true,reference:ticket.id,lines,total:lines.reduce((n,r)=>n+r.net,0)}
  }
  const checkEnabled=async()=>{
    const settings=await db.SystemSetting.filter({setting_key:'legacy_fraction_sale'},'-created_date',2)
    return saleEnabled(settings)
  }
  const preview=body.action==='legacyPreview'
  if(!preview&&body.action!=='legacySell')return reject()
  if(!user?.email||!user.id||!body.version||body.currency!=='USD')return reject('disabled')
  const [enabled,accounts]=await Promise.all([checkEnabled(),db.User.filter({email:user.email})])
  if(!enabled)return reject('disabled')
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
  if(preview){
    const prior=await db.WalletPosting.filter({account:user.id,state:'pending'},'created_date',50)
    for(const row of prior.filter(r=>r.operation?.startsWith('legacySell:'))){
      if(!await expireUnwritten(db,user,row))return reject('openBatch')
    }
  }
  const startedAt=Date.now()
  const quotes=batchPrice?await batchPrice(items.map(r=>r.symbol)):null
  const lines=[]
  for(let i=0;i<items.length;i+=6){
    const group=await Promise.all(items.slice(i,i+6).map(async ({symbol,shares})=>{
      const mid=quotes?quotes.get(symbol):await price(symbol,true).catch(()=>null)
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
  // Older clients retain their original floor.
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
  // One reserved wallet update per batch. Incomplete ledger writes stay pending for review.
  let ticket
  try{
    ticket=await postWallet(db,account,{wallet_balances:balances},operation||'legacySell:'+lines.map(r=>r.symbol).join(','),true)
    const journal=lines.map(r=>({transaction_type:'swap',user_email:account.email,reference_id:ticket.id,
        from_asset:r.symbol,to_asset:'USD',amount_usd:r.gross,fee_usd:r.fee,exchange_rate:r.bid,
        source_quantity:r.shares,target_quantity:r.net,executed_quantity:r.shares,status:'completed',
        description:JSON.stringify({side:'sell',symbol:r.symbol,shares:r.shares,currency:'USD',legacyFraction:true,toleranceBps:bps,previewNet:items.find(i=>i.symbol===r.symbol).net})}))
    journal.push({transaction_type:'eve_reward',user_email:account.email,reference_id:ticket.id,
      to_asset:'EVE',amount_usd:reward/100,eve_amount:reward,status:'completed'})
    const saved=await db.Transaction.bulkCreate(journal)
    if(!Array.isArray(saved)||saved.length!==journal.length||saved.some(r=>!r.id))throw Error('Journal incomplete')
    await ticket.finish()
    return {success:true,lines,total,reference:ticket.id}
  }catch(error){
    if(!ticket&&error?.notPosted)return reject('notSold')
    console.error('legacySell',request,ticket?.id,ticket?'journal':'wallet',error?.stage,error?.status||error?.response?.status||error?.name)
    return {success:false,review:true,code:'review',reference:ticket?.id}
  }
}