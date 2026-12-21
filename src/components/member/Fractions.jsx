import React,{useRef,useState} from 'react'
import {executeStockTrade} from '@/functions/executeStockTrade'
import {legacyShares,legacyToleranceBps} from '../../../base44/shared/legacyShares'
import {cashText,walletUnits} from '../../../base44/shared/statement'
import {useMemberLabels} from './labels'

export default function Fractions({user,enabled,access,reload}){
  const t=useMemberLabels()
  const rows=legacyShares(user.wallet_balances)
  const [selected,select]=useState([])
  const [quote,setQuote]=useState(null)
  const storageKey='legacySale:'+user.id
  const [receipt,setReceipt]=useState(()=>{
    try{const requestId=sessionStorage.getItem(storageKey);return requestId?{review:true,requestId}:null}
    catch{return null}
  })
  const [error,warn]=useState('')
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)
  const chosen=rows.filter(r=>selected.includes(r.symbol))
  const reloadRef=useRef(reload)
  reloadRef.current=reload
  const pendingId=receipt?.review&&receipt.requestId
  React.useEffect(()=>{
    if(!pendingId)return
    let stopped=false,timer,tries=0
    const deadline=setTimeout(()=>{if(!stopped)setReceipt(prev=>prev?.review?{...prev,delayed:true}:prev)},30000)
    async function check(){
      try{
        const {data}=await executeStockTrade({action:'legacyStatus',requestId:pendingId})
        if(stopped)return
        if(data?.success||data?.code==='notSold'){
          clearTimeout(deadline)
          try{sessionStorage.removeItem(storageKey)}catch{/* storage unavailable */}
          setReceipt(data.success?data:null)
          if(!data.success)warn(t('notSold'))
          select([])
          void reloadRef.current()
          return
        }
      }catch{/* Only retry the status read. */}
      if(stopped)return
      if(++tries<45)timer=setTimeout(check,tries<10?3000:30000)
    }
    timer=setTimeout(check,1200)
    return ()=>{stopped=true;clearTimeout(timer);clearTimeout(deadline)}
  },[pendingId,storageKey])
  async function run(){
    if(lock.current||receipt||!enabled||!chosen.length)return
    const requestId=quote?crypto.randomUUID():undefined
    lock.current=true
    setBusy(true)
    warn('')
    if(requestId)try{sessionStorage.setItem(storageKey,requestId)}catch{/* in-memory recovery */}
    try{
      const {data}=await executeStockTrade({action:quote?'legacySell':'legacyPreview',currency:'USD',requestId,
        toleranceBps:quote?legacyToleranceBps:0,version:quote?.version||user.updated_date,items:quote?.lines||chosen})
      if(quote&&(data?.review||!data||(!data.success&&!data.code))){
        setReceipt({review:true,requestId,reference:data?.reference})
      }else{
        if(requestId)try{sessionStorage.removeItem(storageKey)}catch{/* storage unavailable */}
        if(!data?.success){
          warn(t(data?.code||'failed')+' '+(data?.symbols||[]).join(', '))
          if(['notSold','changed'].includes(data?.code))void reload()
        }else if(quote){
          setReceipt(data)
          select([])
          void reload()
        }else setQuote(data)
      }
      if(quote)setQuote(null)
    }catch{
      if(quote)setReceipt({review:true,requestId})
      else warn(t('failed'))
      setQuote(null)
    }finally{lock.current=false;setBusy(false)}
  }
  if(receipt)return <div role="status" className="space-y-3">
    <h3>{receipt.review?t(receipt.delayed?'review':'checking'):t('done')+' '+cashText(receipt.total)+' USD'}</h3>
    {receipt.lines?.map(r=><p key={r.symbol}>{r.symbol} · {walletUnits(r.shares,r.symbol)} → {cashText(r.net)} USD</p>)}
    <small>{receipt.reference||receipt.requestId}</small>
    <a className="mc-main block text-center rounded-xl p-3" href="/Wallet">{t('walletLink')}</a>
  </div>
  return <>
    <p>{t('rule')}</p>
    {!quote&&<div className="mc-line">
      <button className="mc-main" disabled={!enabled||busy||!chosen.length} onClick={run}>{busy?'…':t('bulk')}</button>

    </div>}
    {!enabled&&<p role="status">{access===null?'…':t(access==='failed'?'failed':'disabled')}</p>}
    {error&&<p role="alert">{error}</p>}
    {!rows.length?<p>{t('noneAvailable')}</p>:<>
      {!quote&&<div className="mc-line"><button disabled={!enabled||busy} onClick={()=>select(selected.length?[]:rows.slice(0,30).map(r=>r.symbol))}>{t(selected.length?'clear':'all')}</button><small>{chosen.length} · {t('limit')}</small></div>}
      <div className="mc-lots">{(quote?.lines||rows).map(r=><label key={r.symbol}>
        {!quote&&<input type="checkbox" checked={selected.includes(r.symbol)} disabled={!enabled||busy||selected.length>=30&&!selected.includes(r.symbol)}
          onChange={e=>select(e.target.checked?[...selected,r.symbol]:selected.filter(s=>s!==r.symbol))}/>}
        <b>{r.symbol}</b><span>{walletUnits(r.shares,r.symbol)}</span>
        {quote&&<small>@ {cashText(r.bid)} → {cashText(r.net)} USD</small>}
      </label>)}</div>
      {quote&&<div className="mc-total"><p>{t('fee')} · {cashText(quote.lines.reduce((a,r)=>a+r.fee,0))} USD</p>
        <b>{t('net')} · {cashText(quote.total)} USD</b>
</div>}
      {enabled&&(quote||chosen.length>0)&&<div className="mc-line">
        {quote&&<button disabled={busy} onClick={()=>setQuote(null)}>{t('cancel')}</button>}
        <button className="mc-main" disabled={busy||!chosen.length} onClick={run}>{busy?'…':t(quote?'confirm':'preview')}</button>
      </div>}
    </>}
  </>
}
