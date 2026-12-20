import { useUi } from '@/components/common/LanguageProvider';
import React,{useEffect,useState,useRef} from 'react'
import {useNavigate} from 'react-router-dom'
import {Check,ChevronDown,Plus,Search} from 'lucide-react'
import {Popover,PopoverTrigger,PopoverContent} from '@/components/ui/popover'
import {base44} from '@/api/base44Client'
import {searchStocks} from '@/functions/searchStocks'
import {instrument,assetUrl,stockList,appendWatchlist} from '@/lib/assetDesk'
import {US_STOCKS} from './StockMarketOverview'

export default function StockPicker({symbol,user,disabled=false,refresh,overview=false}){
  const ui = useUi();
  const navigate=useNavigate()
  const [open,setOpen]=useState(false)
  const [adding,setAdding]=useState(false)
  const [query,setQuery]=useState('')
  const [results,setResults]=useState([])
  const [loading,setLoading]=useState(false)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const input=useRef(null)
  const term=query.trim().toUpperCase()
  const local=stockList(user,US_STOCKS,symbol)
  const list=adding?results:local.filter(r=>[r.symbol,r.name,r.group].join(' ').toUpperCase().includes(term))
  useEffect(()=>{
    setResults([]);setError('');setLoading(false)
    if(!open||!adding||!term)return
    let active=true
    setLoading(true)
    const timer=setTimeout(async()=>{
      try{
        const {data}=await searchStocks({q:term})
        if(active)setResults((data?.results||[]).filter(r=>instrument(r.symbol)?.type==='stock').sort((a,b)=>Number(b.symbol===term)-Number(a.symbol===term)))
      }catch{if(active)setError(ui("股票搜索暂不可用，请稍后重试。"))}
      finally{if(active)setLoading(false)}
    },300)
    return ()=>{active=false;clearTimeout(timer)}
  },[term,adding,open])

  function choose(s){
    setOpen(false)
    if(overview||s!==symbol)navigate(assetUrl(s))
    else refresh?.()
  }
  async function save(stock){
    if(!user||saving)return
    setSaving(true);setError('')
    try{
      const latest=await base44.auth.me()
      if(!latest?.id||latest.id!==user.id)throw Error()
      const old=latest.stock_watchlist||[]
      const next=appendWatchlist(old,stock)
      if(next!==old){
        await base44.auth.updateMe({stock_watchlist:next})
        const saved=await base44.auth.me()
        if(!saved?.stock_watchlist?.some(r=>r.symbol===stock.symbol))throw Error()
      }
      choose(stock.symbol)
    }catch{setError(ui("未确认自选保存结果，请刷新列表核对。"))}
    finally{setSaving(false)}
  }
  function tab(add){setAdding(add);setQuery('');input.current?.focus()}
  return <Popover open={open} onOpenChange={v=>{if(!saving){setOpen(v);setAdding(false);setQuery('')}}}>
    <PopoverTrigger asChild>
      <button type="button" disabled={disabled} aria-label={(ui("交易") + " ")+symbol+(" " + ui("· 选择股票"))} className={'inline-flex items-center gap-2 rounded-xl font-bold px-3 py-2 '+(overview?'bg-amber-200 text-slate-950':'bg-blue-50 text-blue-900 border border-blue-100')}>
        {ui("交易")} {symbol}<ChevronDown size={17}/>
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" onOpenAutoFocus={e=>e.preventDefault()} collisionPadding={12} aria-label={ui("选择交易股票")} className="rounded-2xl p-3 shadow-xl overflow-y-auto" style={{width:'min(360px,calc(100vw - 28px))',maxHeight:'min(510px,var(--radix-popover-content-available-height))'}}>
      <div className="flex gap-1 bg-slate-100 rounded-lg p-1">
        {[false,true].map(add=><button key={String(add)} type="button" disabled={saving} aria-pressed={adding===add} onClick={()=>tab(add)} className={'flex-1 text-sm py-2 font-semibold rounded-md '+(adding===add?'bg-white text-blue-800 shadow-sm':'text-slate-600')}>{add?ui("+ 添加新股票"):ui("股票列表")}</button>)}
      </div>
      <label className="my-2 flex items-center gap-2 px-3 border rounded-xl">
        <Search className="text-slate-400" size={16}/><input ref={input} type="search" aria-label={ui("搜索股票代码或名称")} value={query} disabled={saving} onChange={e=>{setResults([]);setQuery(e.target.value)}} className="w-full bg-transparent py-2 text-base outline-none" placeholder={adding?ui("搜索代码或英文名称"):ui("筛选持仓、自选和常用股票")}/>
      </label>
      {error&&<p role="alert" className="text-sm text-rose-800 p-2">{error}</p>}
      {loading||saving?<p className="p-3 text-sm" role="status">{saving?ui("保存自选中…"):ui("正在搜索…")}</p>:
        !list.length&&!error?<p className="p-3 text-sm text-slate-600">{adding?(term?ui("没有匹配的可交易股票"):ui("输入代码，添加到自选后打开详情页。")):ui("列表中没有匹配项")}</p>:null}
      {!loading&&list.map(row=>{
        const watched=user?.stock_watchlist?.some(s=>s.symbol===row.symbol)
        const add=adding&&!watched
        return <button key={row.symbol} type="button" onClick={()=>add?save(row):choose(row.symbol)} disabled={saving||add&&!user} className="w-full flex items-center text-left gap-3 p-2 min-h-12 hover:bg-blue-50 rounded-lg disabled:opacity-60">
          <span className="min-w-0 flex-1"><b className="text-sm">{row.symbol}</b><span className="block text-xs truncate text-slate-500">{row.name}</span></span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700">{add?<><Plus size={14}/>{ui("添加自选")}</>:<>{row.symbol===symbol&&<Check size={14}/>}{row.group||ui("已自选")}</>}</span>
        </button>
      })}
      {!adding&&<button className="w-full mt-1 text-sm font-semibold p-2 text-blue-800 bg-blue-50 rounded-lg" onClick={()=>{setAdding(true);input.current?.focus()}}>{ui("搜索并添加新股票")}</button>}
    </PopoverContent>
  </Popover>
}
