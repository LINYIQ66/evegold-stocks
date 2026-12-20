import React, { useState, lazy, Suspense, createContext, useContext, useId } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, Globe2, Building2, Landmark, Layers, FileCheck2, ArrowLeft } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { useLanguage } from '@/components/common/LanguageProvider'
import { canApply } from '../../../base44/shared/privateMarkets'
import { emptyBook } from './market'
import Exchange from './Exchange'
import './private.css'

const Applications=lazy(()=>import('./Applications'))
const Context=createContext(null)
export const usePM=()=>useContext(Context)
export function Back({onClick,children}){
  return <button type="button" className="pm-back" onClick={onClick}><ArrowLeft size={16}/>{children}</button>
}

// Original skyline. Each district is a separate plane so perspective and lighting stay crisp.
export function Skyline({city=0}){
  const key='eve'+useId().replaceAll(':','')
  const fill=n=>'url(#'+key+n+')'
  const theme=[['#adffea','#24ada2'],['#ffe7af','#e39c54'],['#a4caff','#7090eb']][city%3]
  return <svg viewBox="0 0 360 240" className="pm-sky" aria-hidden="true">
    <defs>
      <linearGradient id={key+'city'} x2="0.2" y2="1"><stop stopColor={theme[0]}/><stop offset="1" stopColor={theme[1]} stopOpacity=".13"/></linearGradient>
      <linearGradient id={key+'shade'} x2="0.85" y2="1"><stop stopColor={theme[1]}/><stop offset="1" stopColor="#112b40"/></linearGradient>
      <radialGradient id={key+'sun'}><stop stopColor={theme[0]} stopOpacity=".6"/><stop offset="1" stopColor={theme[0]} stopOpacity="0"/></radialGradient>
      <pattern id={key+'glass'} width="6" height="7" patternUnits="userSpaceOnUse"><path d="M0 0H6M0 0V7" stroke="#063444" strokeWidth="1.6" opacity=".56"/></pattern>
    </defs>
    <circle cx="211" cy="123" r="120" fill={fill('sun')}/>
    {[85,102,120].map(r=><circle key={r} cx="211" cy="123" r={r} stroke={theme[0]} opacity=".24" fill="none" strokeDasharray={r===120?'2 4':undefined}/>)}
    <g className="pm-orbit"><circle cx="211" cy="21" r="4" fill="#ffdc93"/><circle cx="211" cy="21" r="9" fill="#ffdc93" opacity=".2"/></g>
    <path fill={fill('shade')} d="M34 177L192 124 357 169 218 236Z"/>
    <path fill="none" stroke={theme[0]} strokeWidth="1.4" d="M34 177L218 229 357 169M67 166L246 216M102 154L277 201M160 213L311 156M110 199L255 145" opacity=".54"/>
    {[[95,165,45,29],[155,165,79,33],[255,148,72,31],[201,167,132,38],[290,166,60,28],[128,185,61,36],[242,190,95,39],[181,201,45,32]].map(([x,y,h,w],i)=>{
      const height=h+(city?((i+city)*13)%35-8:0)
      return <g key={i} transform={'translate('+x+' '+(y-height)+')'}>
        <path d={'M0 0l'+w+' 9v'+height+'l-'+w+' -9z'} fill={fill('city')}/>
        <path d={'M0 0l'+w+' 9v'+height+'l-'+w+' -9z'} fill={fill('glass')}/>
        <path d={'M'+w+' 9l18 -9v'+height+'l-18 9z'} fill={fill('shade')}/>
        <path d={'M0 0l18 -9 '+w+' 9 -18 9z'} fill={theme[0]}/>
        <path d={'M'+w+' 9v'+height} stroke={theme[0]} opacity=".75"/>
      </g>
    })}
    <path className="pm-beam" d="M56 142Q185 56 324 92" stroke="#fce7ae" strokeDasharray="5 6" fill="none"/>
  </svg>
}

export default function PrivateMarkets(){
  const {user}=useAuth()
  const {language,locale,copy:t}=useLanguage()
  const [params,setParams]=useSearchParams()
  const [book,setBook]=useState(emptyBook)
  const guard=React.useRef(null)
  const reduced=useReducedMotion()
  const fixed=new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:2}).format
  const admin=user?.role==='admin', apply=canApply(user?.role)
  const tabs=[['market',t('新发行','Issues'),Globe2],['secondary',t('二级市场','Resale'),Layers],['portfolio',t('我的债券','Portfolio'),Landmark],
    ...(apply?[['apply',t('企业发布台','Studio'),Building2],['gallery',t('项目展厅','Gallery'),Globe2]]:[]),...(admin?[['review',t('管理后台','Admin'),FileCheck2]]:[])]
  const tab=tabs.some(([key])=>key===params.get('tab'))?params.get('tab'):'market'
  const amount=(value,currency='SGD')=>Number.isFinite(value)?new Intl.NumberFormat(locale,{style:'currency',currency,currencyDisplay:'code',maximumFractionDigits:2,minimumFractionDigits:0}).format(value):'—'
  const go=(next,extra={})=>{
    if(guard.current&&!guard.current())return
    setParams({tab:next,...extra})
    window.scrollTo(0,0)
    document.querySelector('.eve-page')?.scrollTo(0,0)
  }
  const finance=['apply','review','gallery'].includes(tab)
  const detail=params.get('id')
  return <Context.Provider value={{t,locale,language,fixed,user,admin,amount,tab,go,guard,detail,book,setBook}}>
    <div className="pm min-h-screen"><div className="pm-inner">
      <div className="pm-top"><span><Globe2 size={16}/> EVE　/　PRIVATE MARKETS</span><span className="pm-dot">{tab==='gallery'?t('项目简介','Profiles'):finance?t('申请管理','Applications'):t('演练环境','Simulation')}</span></div>
      {!detail&&tab==='market'&&<header className="pm-hero">
        <Skyline/>
        <div><span className="pm-kicker">EVE　 /　 GLOBAL CREDIT</span>
        <h1>{t('私人资本市场','Private markets')}</h1>
        <p>{t('企业融资与房地产项目，查看条款和现金流。','Explore business and property projects and review their cash flows.')}</p>
        {apply&&<button className="pm-cta" onClick={()=>go('apply')}>{t('企业发布台','Issuer studio')} <ArrowUpRight size={17}/></button>}</div>
      </header>}
      <nav className="pm-tabs" aria-label={t('私人市场','Private markets')}>
        {tabs.map(([key,title,Icon])=><button key={key} aria-current={tab===key?'page':undefined} onClick={()=>go(key)}><Icon size={17}/>{title}</button>)}
      </nav>
      <motion.div key={tab+(detail||'')} initial={reduced?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.24}}>
        <Suspense fallback={<div role="status" className="pm-loading">EVE ···</div>}>
          {finance?<Applications/>:<Exchange/>}
        </Suspense>
      </motion.div>
    </div></div>
  </Context.Provider>
}
