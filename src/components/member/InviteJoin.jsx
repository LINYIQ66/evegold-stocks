import React,{useState} from 'react'
import {useMemberLabels} from './labels'
import {callMember} from './service'

export default function InviteJoin({data,update,usd}){
  const t=useMemberLabels()
  const [code,setCode]=useState(()=>(new URLSearchParams(location.search).get('ref')||'').slice(0,8).toUpperCase())
  const [busy,lock]=useState(false)
  const [error,fail]=useState('')
  async function join(e){
    e.preventDefault()
    lock(true)
    fail('')
    try{update(await callMember('referralJoin',{code}))}
    catch(e){fail(e.message)}
    finally{lock(false)}
  }
  if(data.joined){
    const {deposited,traded,qualified,paid}=data.joined
    if(paid)return <p className="mc-total">{t('refPaid')}</p>
    const state=done=>t(done?'refDone':'refTodo')
    return <section className="mc-total">
      <h3>{t('refProgress')}</h3>
      {[['refDeposit',qualified?t('refDone'):usd(deposited)+' / '+usd(2000)],['refTrade',state(traded)],['refKyc',state(data.verified)]].map(([key,value])=>
        <div className="mc-line" key={key}><span>{t(key)}</span><strong>{value}</strong></div>)}
    </section>
  }
  if(!data.canJoin)return code&&code!==data.code?<p role="alert">{t('refOld')}</p>:null
  return <form onSubmit={join}>
    <label>{t('refEnter')}
      <input value={code} required minLength={8} maxLength={8} autoCapitalize="characters" autoComplete="off"
        onChange={e=>setCode(e.target.value.toUpperCase())}/></label>
    <div className="mc-line"><small>{t('refOnce')}</small><button className="mc-main" disabled={busy}>{busy?'…':t('refConfirm')}</button></div>
    {error&&<p role="alert">{t(error)}</p>}
  </form>
}