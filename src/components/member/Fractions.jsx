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
  const [receipt,setReceipt]=useState(null)
  const [error,warn]=useState('')
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)
  const chosen=rows.filter(r=>selected.includes(r.symbol))
  async function run(){
    if(lock.current||receipt||!enabled||!chosen.length)return
    lock.current=true
    setBusy(true)
    warn('')
    try{
      const {data}=await executeStockTrade({action:quote?'legacySell':'legacyPreview',currency:'USD',
        toleranceBps:quote?legacyToleranceBps:0,version:quote?.version||user.updated_date,items:quote?.lines||chosen})
      if(!data?.success){
        if(data?.review||(!data&&quote))setReceipt({review:true})
        else warn(t(data?.code||'failed')+' '+(data?.symbols||[]).join(', '))
        setQuote(null)
      }else if(quote){setReceipt(data);setQuote(null)}
      else setQuote(data)
    }catch{
      if(quote)setReceipt({review:true})
      else warn(t('failed'))
      setQuote(null)
    }finally{lock.current=false;setBusy(false)}
  }
  if(receipt)return <div role="status" className="space-y-3">
    <h3>{receipt.review?t('review'):t('done')+' '+cashText(receipt.total)+' USD'}</h3>
    {receipt.lines?.map(r=><p key={r.symbol}>{r.symbol} · {walletUnits(r.shares,r.symbol)} → {cashText(r.net)} USD</p>)}
    <small>{receipt.reference}</small><button onClick={()=>{setReceipt(null);select([]);reload()}}>{t('refresh')}</button>
  </div>
  return <>
    <p>{t('rule')}</p>
    {!quote&&<div className="mc-line">
      <button className="mc-main" disabled={!enabled||busy||!chosen.length} onClick={run}>{busy?'…':t('bulk')}</button>
      <button disabled={busy} onClick={()=>{select([]);warn('');reload()}}>{t('refresh')}</button>
    </div>}
    {!enabled&&<p role="status">{access===null?'…':t(access==='failed'?'failed':'disabled')}</p>}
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
        <p>{t('tolerance')}</p></div>}
      {error&&<p role="alert">{error}</p>}
      {enabled&&(quote||chosen.length>0)&&<div className="mc-line">
        {quote||error?<button disabled={busy} onClick={quote?()=>setQuote(null):reload}>{t(quote?'cancel':'refresh')}</button>:null}
        <button className="mc-main" disabled={busy||!chosen.length} onClick={run}>{busy?'…':t(quote?'confirm':'preview')}</button>
      </div>}
    </>}
  </>
}
