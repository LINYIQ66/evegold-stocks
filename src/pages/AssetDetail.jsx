import {freshFx,swapQuote} from '../../base44/shared/forex.js'
import {useFreshFx} from '@/hooks/useFreshFx'
import { useUi } from '@/components/common/LanguageProvider';
import {useIsMobile} from '@/hooks/use-mobile'
import React,{useEffect,useState,useRef} from 'react'
import {Link,useParams} from 'react-router-dom'
import {ArrowLeft,RefreshCw,ArrowUpRight} from 'lucide-react'
import {User} from '@/entities/all'
import {getStockPrices} from '@/functions/getStockPrices'
import {getAlpacaPrices} from '@/functions/getAlpacaPrices'
import {getMetalPrices} from '@/functions/getMetalPrices'
import {getCryptoPrices} from '@/functions/getCryptoPrices'
import {getUserTransactions} from '@/functions/getUserTransactions'
import {getTradableFunds} from '@/functions/getTradableFunds'
import StockChart from '@/components/usstocks/StockChart'
import MetalChart from '@/components/trading/TradingViewChart'
import USStockPendingOrders from '@/components/usstocks/USStockPendingOrders'
import AssetArt from '@/components/common/AssetArt'
import AssetTicket from '@/components/AssetTicket'
import {instrument,display,tradeAmount,history,balance,movement} from '@/lib/assetDesk'
import { useLanguage } from "@/components/common/LanguageProvider";
import {creditLabel,walletUnits,stamp,availableQuantity,cashText,cashBalance} from '../../base44/shared/statement.js'
import '@/components/common/AssetDesk.css'

async function getQuote({type,key,symbol}){
  const time=Date.now()
  let q
  if(type==='stock'){
    const prices=await getStockPrices({}).catch(()=>null)
    q=prices?.data?.prices?.[symbol]
    if(!q?.price) q=(await getAlpacaPrices({symbols:symbol})).data?.prices?.[symbol]
  }else if(type==='reward') q={price:0.01}
  else if(key==='usd'||key==='usdt')q={price:1}
  else if(type==='crypto'){
    const {data}=await getCryptoPrices({})
    const coin=data?.coins?.find(c=>c.symbol===display(symbol))
    q={price:data?.prices?.[key],name:coin?.name,blocked:!coin||coin.tradable===false}
  }else{
    const {data}=await getMetalPrices()
    const updated=Date.parse(data.forexUpdatedAt)
    if(!data.success||data.fallback||(type!=='cash'&&data.metalSource!=='spot')||type==='cash'&&!freshFx(updated))return null
    q={price:data.prices[key],fxAt:type==='cash'?updated:null}
  }
  return Number.isFinite(q?.price)&&q.price>0?{...q,time}:null
}

const statuses={completed:'已成交',pending:'待处理',failed:'未成交',processing_review:'待核账'}
const types={deposit:'入金',withdrawal:'出金',loan:'借款',repayment:'还款',eve_reward:'奖励',interest:'利息',staking:'质押',unstaking:'解押',staking_reward:'质押收益',referral_commission:'邀约提成',referral_bonus:'邀约奖励'}
function Ledger({items}){
  const ui = useUi();
  const {copy}=useLanguage()
  return <section className="ad-box">
    <div className="flex justify-between items-center mb-3"><h2>{ui("近期流水")}</h2><Link to="/DailyStatement" className="text-teal-800 inline-flex items-center">{ui("完整账单")}<ArrowUpRight size={16}/></Link></div>
    <p className="text-xs text-slate-500 mb-2">{ui("新加坡时间 · 最近记录中与该资产相关的 10 笔。费用已含在净额中。")}</p>
    {!items?<p role="status">{ui("流水暂不可用")}</p>:!items.length?<p className="py-4">{ui("近期未查到相关记录")}</p>:items.slice(0,10).map(r=>{
      const legs=movement(r)
      return <details key={r.id} className="py-3 border-t">
        <summary className="cursor-pointer">
          <b>{r.swap?display(r.from)+' → '+display(r.to):creditLabel(r,copy)||ui(types[r.side]||r.side)}</b>
          <span className="float-right text-xs text-slate-600">{!r.swap&&r.status==='completed'?ui("已入账"):ui(statuses[r.status]||r.status)}</span>
          <span className="mt-1 block text-xs text-slate-500">{Number.isFinite(Date.parse(r.posted))?stamp(r.posted):'—'}</span>
          {legs&&<span className="block mt-1 break-words">−{tradeAmount(legs[0],r.from)} {display(r.from)}　<span className="text-teal-700">+{tradeAmount(legs[1],r.to)} {display(r.to)}</span></span>}
        </summary>
        <dl className="ad-summary">
          <div><dt>{ui("记录金额 · USD")}</dt><dd>{cashText(r.reported)}</dd></div>
          {r.fee!==0&&<div><dt>{ui("费用 · USD")}</dt><dd>{cashText(r.fee)}</dd></div>}
          <div><dt>{ui("流水号")}</dt><dd>{r.id}</dd></div>
          {r.reference&&<div><dt>{ui("关联号")}</dt><dd>{r.reference}</dd></div>}
        </dl>
        {r.flags.length>0&&<p className="text-amber-800">{r.flags.map(ui).join(' · ')}</p>}
      </details>
    })}
  </section>
}

function Detail({asset}){
  const ui = useUi();
  const {symbol,type,art,label,name,intro,unit}=asset
  const stock=type==='stock'
  const [snapshot,setQuote]=useState(null)
  const validFx=useFreshFx(snapshot?.fxAt)
  const quote=snapshot?.fxAt&&!validFx?null:snapshot
  const [fund,setFund]=useState(null)
  const [user,setUser]=useState(null)
  const [rows,setRows]=useState(null)
  const [loading,setLoading]=useState(true)
  const [exact,setExact]=useState(false)
  const version=useRef(0)
  const quotes=useRef(0)
  async function market(){
    const n=++quotes.current
    const q=await getQuote(asset).catch(()=>null)
    if(n===quotes.current)setQuote(q)
  }
  async function reload(){
    const n=++version.current
    setLoading(true)
    let timer
    try{
      const [u,t]=await Promise.race([
        Promise.all([User.me(),getUserTransactions({})]),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),15000)})
      ])
      if(n===version.current){
        setUser(u)
        setRows(Array.isArray(t?.data?.transactions)?t.data.transactions:null)
      }
    }catch{if(n===version.current){setUser(null);setRows(null)}}
    finally{clearTimeout(timer);if(n===version.current)setLoading(false)}
  }
  function refresh(){void market();void reload()}
  useEffect(()=>{
    window.scrollTo(0,0)
    document.querySelector('.eve-page')?.scrollTo(0,0)
    refresh()
    if(stock)getTradableFunds({query:symbol,page:1}).then(r=>setFund(r.data?.funds?.find(f=>f.symbol===symbol))).catch(()=>{})
    const timer=setInterval(()=>{if(!document.hidden)void market()},30000)
    window.addEventListener('focus',refresh)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh);quotes.current++;version.current++}
  },[symbol])
  const position=user&&rows?balance(user,symbol,rows):{}
  const mobile=useIsMobile()
  const price=quote?.price
  const twoWay=symbol==='GOLD'||(type==='cash'&&!['USD','USDT'].includes(symbol))
  const pairPrice=twoWay&&swapQuote(symbol,'USD',price,1)
  const lot=symbol==='GOLD'?1:10000
  const value=position.total!=null&&price?position.total*price:null
  const items=rows?history(rows,symbol):null
  const fmt=n=>exact&&!cashBalance(symbol)&&Number.isFinite(n)?String(n):walletUnits(n,symbol)
  const marketUrl=stock?'/USStocks?symbol='+encodeURIComponent(symbol):type==='reward'?'/Wallet':'/Trading'
  const title=fund?.name||(name && (type==='cash' && symbol.length===3?ui.currency(symbol):ui(name)))||quote?.name||user?.stock_watchlist?.find(s=>s.symbol===symbol)?.name
  return <div className="asset-desk min-h-screen"><div className="mx-auto max-w-6xl">
    <nav className="flex gap-4 items-center pb-3">
      <Link to={marketUrl} className="flex gap-1 items-center"><ArrowLeft size={16}/>{stock?ui("美股市场"):type==='reward'?ui("钱包"):ui("交易中心")}</Link>
      <Link to="/Wallet">{ui("持仓")}</Link>
      <button className="ml-auto flex items-center gap-2" onClick={refresh} disabled={loading}><RefreshCw size={15}/>{loading?ui("加载中"):ui("刷新")}</button>
    </nav>
    <header className={'ad-banner ad-'+type}>
      <AssetArt page={art} size={86}/>
      <div className="min-w-0"><p>{fund?'ETF · '+(ui(fund.category)||ui("基金")):stock?ui("代币化美股 / ETF"):ui(label)}　/　{ui(unit)}</p>
        <h1>{display(symbol)}</h1>{title&&title!==display(symbol)&&<div>{title}</div>}
      </div>
      <div className="ad-price">{twoWay?<><p>{lot.toLocaleString('en-US')} {symbol} · USD</p>
        <div className="text-sm font-bold">{ui("买入价")} {pairPrice?cashText(pairPrice.ask*lot):'—'} · {ui("卖出价")} {pairPrice?cashText(pairPrice.bid*lot):'—'}</div></>:<><p>{type==='reward'?ui("奖励估值"):ui("市场价格")} · USD</p><b>{cashText(price)}</b></>}
        <p>{quote?(ui("获取于") + " ")+new Date(quote.fxAt||quote.time).toLocaleTimeString('zh-CN',{hour12:false}):ui("等待有效报价")}</p>
      </div>
    </header>
    <div className="ad-grid">
      <div className="ad-info">
        <section className="ad-box">
          <div className="flex items-center justify-between gap-2"><h2>{ui("我的持仓")}</h2>
          {!cashBalance(symbol)&&<button className="text-teal-800 text-xs" aria-pressed={exact} onClick={()=>setExact(!exact)}>{exact?ui("标准显示"):ui("查看精确数量")}</button>}</div>
          <div className="ad-stats">
            {[[stock?ui("总股数"):ui("总数量"),fmt(position.total)],[ui("估值 · USD"),value==null?'—':value>0&&value<.01?'<0.01':value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})],[ui("可用"),exact?fmt(position.free):availableQuantity(position.free,symbol,walletUnits)],[ui("挂单冻结"),fmt(position.frozen)],[ui("抵押 / 质押"),fmt(position.locked)]].map(([k,v])=><div key={k}><p>{k}</p><b>{v}</b></div>)}
          </div>
          {stock&&<p className="text-xs text-slate-500 mt-3">{[position.free,position.frozen,position.locked].some(n=>Number.isFinite(n)&&!Number.isInteger(n))?ui("含历史零股，已计入估值。点“查看精确数量”可核对。"):''}{ui("买卖仅限整股。冻结与锁定部分不可卖出。")}</p>}
        </section>
        <section className="ad-box">
          <details open={!mobile} className="eve-asset-intro"><summary className="cursor-pointer font-bold text-base">{ui("资产介绍")}</summary>
          <p className="text-slate-600 leading-6 mt-2">{fund?[fund.exchange,ui(fund.category),ui(fund.sector),ui("基金价格会受持仓表现、跟踪误差和流动性影响。")].filter(Boolean).join(' · '):ui(intro)}</p></details>
          {stock&&<div className="ad-quotes"><span>{ui("预估买价")} <b>{price?cashText(price*1.003):'—'}</b></span><span>{ui("预估卖价")} <b>{price?cashText(price*.997):'—'}</b></span></div>}
        </section>
      </div>
      {type!=='reward'&&<AssetTicket asset={asset} quote={quote} user={user} rows={rows} loading={loading} reload={refresh}/>}
      <div className="ad-history">
        {price&&(stock||type==='metal')&&<section className="ad-box">
          <h2 className="mb-3">{ui("市场走势")} <span className="text-xs text-slate-500 font-normal">TradingView</span></h2>
          <div className="h-[320px]">{stock?<StockChart symbol={symbol}/>:<MetalChart symbol={symbol}/>}</div>
        </section>}
        {stock&&rows&&<USStockPendingOrders transactions={rows.filter(r=>[r.from_asset,r.to_asset].includes(symbol))} onRefresh={refresh} allPrices={{[symbol]:quote}} livePrice={price}/>}
        <Ledger items={items}/>
      </div>
    </div>
  </div></div>
}
export default function AssetDetail(){
  const ui = useUi();
  const asset=instrument(useParams().symbol,ui)
  return asset?<Detail asset={asset} key={asset.symbol}/>:<div className="p-8">{ui("不支持此资产代码。")}<Link className="underline" to="/Wallet">{ui("返回钱包")}</Link></div>
}