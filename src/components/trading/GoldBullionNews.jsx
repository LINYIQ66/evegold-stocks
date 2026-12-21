import React, {useEffect, useState} from 'react'
import {Link, useParams, useSearchParams} from 'react-router-dom'
import {useQuery} from '@tanstack/react-query'
import {ArrowLeft, ArrowUpRight, Check, ChevronRight, Copy, RefreshCw} from 'lucide-react'
import {useAuth} from '@/lib/AuthContext'
import {base44} from '@/api/base44Client'
import {useLanguage} from '@/components/common/LanguageProvider'
import './metals-news.css'

const root='/MetalsNews'
const tags={
  all:['全部','All'], spot:['盘中','Markets'], gold:['黄金','Gold'],
  silver:['白银','Silver'], macro:['宏观','Economy']
}
function clock(value, lang) {
  if(!value)return '—'
  if(typeof value==='string' && value.length===10)return value
  return new Intl.DateTimeFormat(lang==='zh'?'zh-CN':'en-GB',{
    timeZone:'Asia/Singapore',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).format(new Date(value))+' SGT'
}

function Ingots(){
  return <svg aria-hidden="true" viewBox="0 0 180 124" className="eve-bars">
    <defs>{[['gold','#fff2bb','#d39b3e'],['silver','#fcffff','#91a9c4']].map(([id,a,b])=>
      <linearGradient key={id} id={'eve-'+id} x1="0%" y1="15%" x2="90%" y2="85%">
        <stop stopColor={b}/><stop offset=".47" stopColor={a}/><stop offset="1" stopColor={b}/>
      </linearGradient>)}</defs>
    {[['silver',15,40,'#526883','#c4d5e9'],['gold',2,10,'#9a6324','#f1bd61']].map(([m,x,y,d,l])=>
      <g key={m} transform={'translate('+x+' '+y+')'}>
        <path fill={d} d="M12 39 63 57 155 26 161 43 63 77 5 57Z"/>
        <path fill={l} d="M12 39 63 57 63 77 5 57Z"/>
        <path fill={'url(#eve-'+m+')'} stroke={l} d="M12 39 101 9 155 26 63 57Z"/>
        <text transform="matrix(1 -.335 1 .35 72 40)" fontWeight="800" fontSize="16" fill={d}>{m==='gold'?'Au':'Ag'}</text>
      </g>)}
  </svg>
}

function CopyLink({href,tr}){
  const [state,setState]=useState('')
  async function copy(){
    try{await navigator.clipboard.writeText(href);setState('ok')}
    catch{setState('select')}
  }
  return <div className="eve-news-share">
    <button type="button" onClick={copy}>{state==='ok'?<Check size={15}/>:<Copy size={15}/>}
      {state==='ok'?tr('链接已复制','Link copied'):tr('复制站内链接','Copy article link')}</button>
    {state==='select'&&<input aria-label={tr('站内链接','Article link')} readOnly value={href} onFocus={e=>e.target.select()}/>}
  </div>
}

export default function GoldBullionNews({standalone=false}){
  const {language}=useLanguage()
  const {isAuthenticated}=useAuth()
  const [params,setParams]=useSearchParams()
  const [edition,setEdition]=useState(null)
  const [group,setGroup]=useState('all')
  const {storyId}=useParams()
  const selected=standalone?params.get('lang'):edition
  const lang=['zh','en'].includes(selected)?selected:language==='zh'?'zh':'en'
  const tr=(zh,en)=>lang==='zh'?zh:en
  const tag=key=>tr(...tags[key])
  const path=(id='')=>root+(id?'/'+id:'')+'?lang='+lang
  const {data,error,isFetching,refetch}=useQuery({
    queryKey:['eve-metals-bulletin',isAuthenticated],staleTime:90000,refetchInterval:120000,refetchOnWindowFocus:true,
    queryFn:async()=>{
      const result=isAuthenticated
        ? (await base44.functions.invoke('getMetalsBulletin',{})).data
        : await (await base44.functions.fetch('getMetalsBulletin',{method:'GET'})).json()
      if(!Array.isArray(result?.items))throw Error('Unavailable')
      return result
    }
  })
  const items=data?.items||[]
  const quotes=data?.quotes
  const stale=error||data?.delayed||!quotes||Date.now()-Math.min(quotes.gold.time,quotes.silver.time)>600000
  const active=items.find(s=>s.id===storyId)
  const story=active||data?.archive?.find(s=>s.id===storyId)
  const list=items.filter(s=>group==='all'||s.group===group||(['silver','gold'].includes(group)&&s.group==='spot'))
  useEffect(()=>{
    if(!standalone)return
    const title=document.title
    document.title=(story?.title[lang]||tr('金银快讯','Gold & Silver News'))+' | EVE FINANCE'
    return ()=>{document.title=title}
  },[standalone,story,lang])
  useEffect(()=>{if(standalone)document.querySelector('.eve-page')?.scrollTo(0,0)},[standalone,storyId])
  const controls=<div className="eve-news-tools">
    {['zh','en'].map(l=><button type="button" key={l} aria-pressed={l===lang}
      onClick={()=>standalone?setParams({lang:l},{replace:true}):setEdition(l)}>{l==='zh'?'中文':'EN'}</button>)}
    <button type="button" className="eve-refresh" aria-label={tr('刷新快讯','Refresh news')} disabled={isFetching}
      onClick={()=>refetch()}><RefreshCw size={15}/></button>
  </div>
  const meta=s=><div className="eve-news-meta"><b>{tag(s.group)}</b><time dateTime={s.date}>{clock(s.date,lang)}</time></div>
  return <section id="metals-news" lang={lang} className={'eve-wire'+(standalone?' eve-wire-page':'')}>
    {standalone&&<div className="eve-wire-top"><Link to={storyId?path():'/Trading#metals-news'}>
      <ArrowLeft size={16}/>{storyId?tr('全部快讯','All stories'):tr('交易中心','Trading')}</Link>{controls}</div>}
    {!storyId&&<header className="eve-wire-head">
      <Ingots/>
      <div className="eve-wire-brand">EVE FINANCE <span>/</span> METALS</div>
      <div className="eve-wire-row"><h2>{tr('金银快讯','Gold & Silver News')}</h2>{!standalone&&controls}</div>
      {quotes&&<div className="eve-news-prices">{['gold','silver'].map(m=>
        <div key={m}><small>{tag(m)} · {m==='gold'?'XAU':'XAG'}</small>
          <strong>{quotes[m].price.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>)}
      </div>}
      {quotes&&<p className="eve-news-clock"><i className={stale?'late':''}/>
        {stale?tr('上次报价','Last quote'):tr('现货参考','Spot reference')} · USD/oz · {clock(Math.min(quotes.gold.time,quotes.silver.time),lang)}</p>}
    </header>}
    {!data&&isFetching?<p role="status" className="eve-news-empty">{tr('正在核对最新数据…','Checking the latest releases…')}</p>:
      !data||(!items.length&&!story)?<div role="status" className="eve-news-empty">
        {tr('暂时没有可核实的新数据。','No recent data could be verified.')} <button type="button" onClick={()=>refetch()}>{tr('重试','Try again')}</button>
      </div>:storyId?story?<article className="eve-news-story">
        <div className="eve-wire-brand">EVE FINANCE <span>/</span> METALS</div>
        {meta(story)}
        <h1>{story.title[lang]}</h1>
        {!active&&<small>{tr('历史快讯','Archived bulletin')}</small>}
        {active&&story.group==='spot'&&stale&&<small>{tr('报价延迟或已休市','Quote delayed or market closed')}</small>}
        <p>{story.intro[lang]}</p>
        <aside><strong>{tr('怎么看这组数据','Reading the figures')}</strong><p>{story.note[lang]}</p></aside>
        <footer>{tr('EVE 财经简报 · 数据来源','EVE FINANCE · Source')}　{story.source}
          <CopyLink key={story.id+lang} tr={tr} href={window.location.origin+path(story.id)}/>
        </footer>
      </article>:<p className="eve-news-empty">{tr('该快讯已过期或不存在。','This bulletin has expired or is unavailable.')} <Link to={path()}>{tr('查看最新快讯','Latest news')}</Link></p>:
      <div className="eve-news-body">
        <div className="eve-wire-row"><div className="eve-news-tabs">
          {Object.keys(tags).map(k=><button type="button" key={k} aria-pressed={k===group} onClick={()=>setGroup(k)}>{tag(k)}</button>)}
        </div>{!standalone&&<Link className="eve-more" to={path()}>{tr('全部快讯','All stories')}<ArrowUpRight size={14}/></Link>}</div>
        {(error||data.unavailable>0)&&<small role="status">{tr('部分来源暂不可用，请留意各条数据时间。','Some feeds are unavailable. Check the date of each item.')}</small>}
        <div className="eve-news-list">{list.slice(0,standalone?list.length:6).map(s=>
          <Link key={s.id} to={path(s.id)} className="eve-news-card">
            {meta(s)}<h3>{s.title[lang]}</h3><p>{s.intro[lang]}</p>
            <span>{s.source}<ChevronRight size={15}/></span>
          </Link>)}</div>
        {!list.length&&<p className="eve-news-empty">{tr('此栏目暂无新消息','No recent items in this section')}</p>}
        <div className="eve-news-foot">{tr('每 2 分钟检查 · 上次检查','Checks every 2 min · Last checked')} {clock(data.checked,lang)}
          {tr(' · 仅供参考，非交易报价',' · Indicative only, not trading quotes')}</div>
      </div>}
  </section>
}
