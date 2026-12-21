import {swapQuote} from '../../base44/shared/forex.js'
import {wholeShareBuy,budgetBuy} from '../../base44/shared/stockOrder.js'
import {activity,kind,code,cashText,cashBalance} from '../../base44/shared/statement.js'

const names={
  USD:'美元',SGD:'新加坡元',EUR:'欧元',GBP:'英镑',AUD:'澳元',NZD:'新西兰元',CAD:'加拿大元',AED:'阿联酋迪拉姆',
  JPY:'日元',HKD:'港元',TWD:'新台币',CNH:'人民币',INR:'印度卢比',MYR:'马来西亚林吉特',THB:'泰铢',VND:'越南盾',IDR:'印尼盾',LAK:'老挝基普',
  GOLD:'黄金',SILVER:'白银',PLATINUM:'铂金',PALLADIUM:'钯金',USDT:'Tether USD',EVE:'EVE 奖励代币',
  CRYPTO_BTC:'Bitcoin',CRYPTO_ETH:'Ethereum',CRWV:'CoreWeave',AAPL:'Apple',NVDA:'NVIDIA',MSFT:'Microsoft',TSLA:'Tesla'
}
const profiles={
  CRWV:'CoreWeave 提供面向人工智能训练和推理的云计算服务。关注算力需求、设备投资和客户集中度。',
  AAPL:'Apple 的业务包括消费电子设备、软件和数字服务。设备更新周期和服务收入会影响经营表现。',
  MSFT:'Microsoft 涵盖企业软件、云计算和个人计算业务。可关注云服务增长和基础设施支出。',
  NVDA:'NVIDIA 设计图形处理器和加速计算平台，应用包括数据中心、人工智能和游戏。',
  TSLA:'Tesla 的业务包括电动汽车和储能。交付量、售价及生产成本会影响利润。',
  AMZN:'Amazon 经营电商、广告和云计算服务，零售与云业务的盈利模式不同。',
  GOOGL:'Alphabet 旗下业务包括 Google 搜索、YouTube 和云服务，广告是主要收入来源之一。',
  META:'Meta 运营社交平台及广告服务，可关注用户活跃度、广告需求和算力投入。',
  AMD:'AMD 设计处理器和图形芯片，产品覆盖个人电脑、游戏与数据中心。',
  INTC:'Intel 从事处理器设计与半导体制造，可关注制程进展及工厂利用率。',
  MU:'Micron 生产存储芯片，行业供需和存储器价格会影响盈利。',
  SNDK:'SanDisk 提供闪存和存储产品，需求来自消费电子及企业客户。',
  MSTR:'Strategy 的业务涉及企业分析软件和比特币持有，价格也会受到融资活动影响。',
  PLTR:'Palantir 提供数据分析和人工智能软件，客户包括企业和政府机构。',
  HOOD:'Robinhood 提供线上金融交易服务，市场活跃度和利率变化会影响收入。',
  NFLX:'Netflix 提供流媒体娱乐服务，可关注会员收入、广告和内容成本。',
  ORCL:'Oracle 提供数据库、企业应用及云基础设施服务。',
  COIN:'Coinbase 提供数字资产交易与托管服务，收入受交易活跃度影响。',
  BABA:'Alibaba 经营电子商务和云服务，需留意跨市场交易及汇率风险。',
  GOLD:'黄金用于投资、珠宝和工业制造。美元汇率与实际利率变化都可能影响金价。',
  SILVER:'白银兼具贵金属与工业原料属性，光伏和电子制造需求也会影响银价。',
  PLATINUM:'铂金用于汽车催化剂、珠宝和工业生产，供应集中度较高。',
  PALLADIUM:'钯金常用于尾气催化剂，汽车产业需求和替代材料会影响价格。',
  CRYPTO_BTC:'比特币是一种采用工作量证明的数字资产。市场全天交易，价格波动可能很大。',
  CRYPTO_ETH:'ETH 是以太坊网络的原生资产，用于支付网络费用和参与质押。',
  USDT:'USDT 是以美元为锚的稳定币。平台按 1 USD 计价，市场价格可能偏离锚定值。',
  EVE:'平台交易奖励。可查看余额和奖励流水，暂不支持兑换。'
}
export const display=s=>s.replace(/^CRYPTO_/,'')
export function instrument(raw,ui=value=>value){
  const symbol=String(raw||'').toUpperCase()
  if(!/^(?:CRYPTO_[A-Z0-9]{2,15}|[A-Z][A-Z0-9.-]{0,14})$/.test(symbol)||['XAU','XAG','CHF','CNY','SKHYV','CRYPTO_USDT','CONSTRUCTOR'].includes(symbol))return null
  const type=kind(symbol)
  const [label,unit,art]={
    stock:['美股 / ETF','股','USStocks'],metal:['贵金属','金衡盎司','Physical'],crypto:['数字资产',display(symbol),'Staking'],
    cash:['货币',symbol,'Wallet'],reward:['平台奖励','EVE','Trading']
  }[type]
  return {symbol,type,label,unit,art,key:symbol.toLowerCase(),name:names[symbol],intro:profiles[symbol]||({
    stock:'美国上市股票或交易所交易基金。下单前请核对证券代码与名称。',
    crypto:'数字资产以代币数量记账。留意流动性和价格波动，停牌或缺少报价时无法兑换。',
    cash:ui('以原币记账，折算美元用于比较市值。兑换按两种货币的美元价格换算。')+(symbol==='CNH'?' '+ui('平台采用 CNY 参考汇率。'):'')
  })[type]}
}
export const assetUrl=s=>'/Asset/'+encodeURIComponent(String(s).toUpperCase())
export const precise=n=>!Number.isFinite(n)?'—':n!==0&&Math.abs(n)<1e-10?n.toExponential(5):n.toLocaleString('en-US',{maximumFractionDigits:10})
export const tradeAmount=(value,asset)=>cashBalance(asset)?cashText(value):precise(value)
export function balance(user,symbol,transactions=[]){
  const key=symbol.toLowerCase()
  const raw=user.wallet_balances?.[key]??0
  const locked=user.locked_balances?.[key]??0
  const frozen=user.wallet_balances?.['frozen_'+key]??0
  let pending=0
  for(const tx of transactions){
    if(tx.transaction_type!=='swap'||tx.status!=='pending')continue
    let m
    try{m=JSON.parse(tx.description)}catch{continue}
    if(!m?.symbol)continue
    if(m.side==='buy' && code(m.currency||'USDT')===symbol)pending+=Number(tx.amount_usd)
    if(m.side==='sell' && code(m.symbol)===symbol)pending+=Number(m.shares)
  }
  const extra=Math.max(0,pending-frozen)
  const valid=[raw,locked,frozen,pending].every(n=>Number.isFinite(n)&&n>=0) && extra<=raw+1e-9
  return {free:valid?Math.max(0,raw-extra):null,frozen:valid?Math.max(frozen,pending):null,locked,total:valid?raw+locked+frozen:null}
}
export function history(rows,symbol){
  return rows.map(activity).filter(r=>[r.asset,r.from,r.to].includes(symbol)).sort((a,b)=>Date.parse(b.posted)-Date.parse(a.posted))
}
export function movement(r){
  if(!r.swap||r.status!=='completed')return null
  if(r.source!=null && r.target!=null)return [r.source,r.target]
  if(r.units==null||r.reported==null||r.fee==null||r.flags.length)return null
  if(r.side==='buy'&&kind(r.to)==='stock')return [r.reported,r.units]
  if(r.side==='sell'&&kind(r.from)==='stock')return [r.units,r.reported-r.fee]
  return null
}
export function estimate({asset,side,currency,amount,price,limit,byShares=false}){
  const stock=asset.type==='stock'
  const buy=side==='buy'
  if(!['buy','sell'].includes(side)||!['USD','USDT'].includes(currency)||currency===asset.symbol||
     ![price,amount].every(v=>Number.isFinite(v)&&v>0)||asset.type==='reward')return null
  if(limit!=null && (!stock||!Number.isFinite(limit)||limit<=0))return null
  const quote=stock?null:swapQuote(buy?currency:asset.symbol,buy?asset.symbol:currency,buy?1:price,buy?price:1)
  if(!stock&&!quote)return null
  const rate=limit??(stock?price*(buy?1.003:0.997):buy?1/quote.rate:quote.rate)
  const from=buy?currency:asset.symbol,to=buy?asset.symbol:currency
  if(stock&&buy){
    const fill=byShares?wholeShareBuy(amount,rate):budgetBuy(amount,rate)
    return fill ? {...fill,byShares:true,budget:byShares?null:amount,from,to,rate,limit,side,currency,feeAsset:currency} : null
  }
  if(byShares || (stock && !Number.isSafeInteger(amount)))return null
  const gross=amount*(stock?rate:quote.rate)
  const fee=gross*(stock?0.001:quote.feeRate)
  const net=gross-fee
  if(!Number.isFinite(fee)||fee<0||![gross,net].every(v=>Number.isFinite(v)&&v>0))return null
  return {from,to,rate,amount,fee,feeAsset:stock?currency:to,net,limit,side,currency}
}

// Freeze the customer's authorization at review. A refreshed quote must
// never increase the reviewed quantity, budget, or available cash ceiling.
export function stockBuyCap(order,available){
  if(!order?.byShares || order.side!=='buy' || !Number.isSafeInteger(order.net) || order.net<1 ||
     !Number.isFinite(available) || !Number.isFinite(order.amount) || order.amount<=0)return null
  const cap=order.limit!=null ? order.amount : order.budget ?? available
  return Number.isFinite(cap)&&cap>=order.amount&&cap<=available ? cap : null
}

export function stockList(user,defaults,current){
  const map=new Map()
  const add=(s,name,group)=>{
    const item=instrument(s)
    if(item?.type!=='stock')return
    const existing=map.get(item.symbol)
    if(!existing)map.set(item.symbol,{symbol:item.symbol,name:name||item.name||'',group})
    else if(!existing.name&&name)existing.name=name
  }
  for(const wallet of [user?.wallet_balances,user?.locked_balances]){
    for(const [key,qty] of Object.entries(wallet||{}))if(qty>0)add(code(key),'','持仓')
  }
  for(const stock of user?.stock_watchlist||[])add(stock.symbol,stock.name,'自选')
  for(const stock of defaults)add(stock.symbol,stock.name,'列表')
  add(current,'','当前')
  return [...map.values()]
}
export function appendWatchlist(existing,stock){
  const asset=instrument(stock.symbol)
  if(asset?.type!=='stock'||!Array.isArray(existing))throw Error('无效股票')
  if(existing.some(row=>code(row.symbol)===asset.symbol))return existing
  return [...existing,{symbol:asset.symbol,name:stock.name||asset.symbol}]
}
