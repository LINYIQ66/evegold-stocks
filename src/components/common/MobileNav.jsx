import LanguageSwitcher from './LanguageSwitcher'
import React, { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight, Search, Menu, Globe2, Headphones, ChartNoAxesCombined, Wallet, ArrowLeftRight, Landmark, CircleUserRound, House } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { useSidebar } from '@/components/ui/sidebar'
import { assetUrl, instrument, display, stockList } from '@/lib/assetDesk'
import { useLanguage } from './LanguageProvider'
import './Mobile.css'

const icons = { PrivateMarkets:Globe2, Home: House, Wallet, Trading: ArrowLeftRight, USStocks: ChartNoAxesCombined, Lending: Landmark, Account: CircleUserRound }
const assets = ['GOLD','CRYPTO_BTC','CRYPTO_ETH','USDT','SILVER','PLATINUM','PALLADIUM','USD','SGD','EUR','HKD','JPY','GBP','AUD','CAD','CNH','EVE']
const equities = ['NVDA','AAPL','TSLA','MSFT','AMZN','META','GOOGL','PLTR','INTC','HOOD','CRWV','SPY','QQQ'].map(symbol=>({symbol}))
const letters = { BTC:'₿', ETH:'♦', GOLD:'Au', SILVER:'Ag', PLATINUM:'Pt', PALLADIUM:'Pd', USD:'$', USDT:'₮', EUR:'€', GBP:'£', JPY:'¥' }
const colors = { GOLD:'#b17910', BTC:'#ef8a0a', USD:'#008766', USDT:'#0b937e', ETH:'#525ddc', EVE:'#ad791a', SILVER:'#697993' }
export function AssetMark({symbol}) {
  const code = display(symbol)
  const hue = Array.from(code).reduce((n,c)=>n*7+c.charCodeAt(0),0)%360
  return <span className="eve-mark" aria-hidden="true" style={{backgroundColor:colors[code] || 'hsl('+hue+' 52% 36%)'}}>{letters[code] || code.slice(0,2)}</span>
}

function MenuButton({dock=false}) {
  const {openMobile,setOpenMobile,menuOpener}=useSidebar()
  const {copy}=useLanguage()
  return <button type="button" className={dock?'eve-dock-menu':'eve-menu-open'}
    aria-label={copy('全部菜单','Menu')} aria-haspopup="dialog" aria-expanded={openMobile}
    onClick={event=>{
      menuOpener.current=event.currentTarget
      setOpenMobile(true)
    }}>
    <span aria-hidden="true"><Menu size={dock?22:27} strokeWidth={2.4}/></span>
    {dock&&copy('菜单','Menu','Menu','Menu','เมนู')}
  </button>
}

export function MobileHeader({ user, onSupport }) {
  const {copy}=useLanguage()
  const [open,setOpen] = useState(false)
  const [term,setTerm] = useState('')
  const query = term.trim().toUpperCase()
  const stocks = open ? stockList(user,equities) : []
  const results = open ? [...new Set([...assets,...stocks.map(item=>item.symbol),
    ...Object.keys({...user?.wallet_balances,...user?.locked_balances}).map(k=>k.replace(/^frozen_/,'').toUpperCase()).filter(k=>instrument(k)?.type!=='stock')])]
    .map(instrument).map(item=>item?.type==='stock'?{...item,name:stocks.find(s=>s.symbol===item.symbol)?.name || item.name}:item).filter(item=>item && [item.symbol,item.name,item.label].join(' ').toUpperCase().includes(query)) : []
  const title = copy('搜索资产','Find assets')
  return <header className="eve-head md:hidden">
    <MenuButton/>
    <Link to="/Home" className="eve-wordmark">
      <img alt="" src="https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/a0d6759fb_Screenshot2025-08-23105026.png"/>
      EVE FINANCE
    </Link>
    <LanguageSwitcher compact/>
    <button aria-label={title} onClick={()=>{setTerm('');setOpen(true)}}><Search/></button>
    <button aria-label={copy('联系客服','Support')} onClick={onSupport}><Headphones/></button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="w-[94vw] rounded-2xl p-5 gap-3">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{copy('常用资产、持仓与自选美股','Popular assets, holdings and watchlist')}</DialogDescription>
        <input type="search" className="bg-slate-100 rounded-xl px-4 h-12 w-full text-base" aria-label={title} placeholder="BTC, AAPL, GOLD…" value={term} onChange={e=>setTerm(e.target.value)}/>
        <div className="max-h-[45dvh] overflow-y-auto">
          {results.map(({symbol,name})=><Link key={symbol} className="flex items-center gap-3 py-2 border-b" to={assetUrl(symbol)} onClick={()=>setOpen(false)}>
            <AssetMark symbol={symbol}/><strong>{display(symbol)}</strong><span className="text-xs text-slate-500 truncate">{name}</span><ArrowUpRight size={16} className="ml-auto"/>
          </Link>)}
          {!results.length && <p className="py-4">{copy('没有匹配的资产','No matching assets')}</p>}
          <Link to="/USStocks" onClick={()=>setOpen(false)} className="block py-4 font-semibold text-teal-800">{copy('浏览更多美股','Explore US stocks')} →</Link>
        </div>
      </DialogContent>
    </Dialog>
  </header>
}

export function MobileNav({items,page,user}) {
  const {language}=useLanguage()
  const short={Home:["Home","Beranda","Trang chủ","หน้าหลัก"],Wallet:["Wallet","Dompet","Ví","กระเป๋า"],USStocks:["Stocks","Saham","Cổ phiếu","หุ้น"],Trading:["Trade","Transaksi","Giao dịch","ซื้อขาย"],PrivateMarkets:["Private","Privat","Tư nhân","เอกชน"],Lending:["Loans","Pinjaman","Vay","สินเชื่อ"],Account:["Account","Akun","Tài khoản","บัญชี"]}
  const {pathname} = useLocation()
  const current = page==='AssetDetail' ? (instrument(pathname.split('/').pop())?.type==='stock'?'USStocks':'Trading') : page
  const routes = [user?'Wallet':'Home','USStocks','Trading','PrivateMarkets','Lending','Menu','Account']
  return <nav aria-label="EVE Finance" className="eve-dock md:hidden">
    {routes.map(route=>{
      if(route==='Menu')return <MenuButton key={route} dock/>
      const item = items.find(i=>i.page===route)
      const Icon = icons[route]
      return item && <Link key={route} to={item.url} aria-current={current===route?'page':undefined} data-route={route}
        onClick={()=>{window.scrollTo(0,0);document.querySelector(".eve-page")?.scrollTo(0,0)}}>
        <span><Icon size={22} strokeWidth={current===route?2.45:1.85}/></span>{short[route]?.[['en','id','vi','th'].indexOf(language)]||item.title}
      </Link>
    })}
  </nav>
}
