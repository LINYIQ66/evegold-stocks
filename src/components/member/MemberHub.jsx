import React,{useState} from 'react'
import {ContactRound,MessagesSquare,ChartPie,ChevronDown} from 'lucide-react'
import Profile from './Profile'
import Community from './Community'
import Fractions from './Fractions'
import {useMemberLabels} from './labels'
import {legacyShares} from '../../../base44/shared/legacyShares'
import './member.css'

export default function MemberHub({user,settings,reload}){
  const t=useMemberLabels()
  const count=legacyShares(user.wallet_balances).length
  const [tab,choose]=useState(()=>new URLSearchParams(location.search).get('section')==='fractions'?'fractions':'')
  return <section className="mc">
    <div className="mc-nav">
      {[['profile',ContactRound],['community',MessagesSquare],['fractions',ChartPie]].map(([id,Icon])=>
        <button key={id} aria-pressed={tab===id} onClick={()=>choose(tab===id?'':id)}>
          <Icon size={23}/><strong>{t(id)}</strong>
          {id==='fractions'&&count>0?<small>{count}</small>:<ChevronDown size={14}/>}
        </button>)}
    </div>
    {tab&&<div className="mc-card">
      {tab==='profile'?<Profile/>:tab==='community'?<Community/>:
        <Fractions user={user} enabled={settings?.legacy_fraction_sale?.enabled===true} reload={reload}/>}
    </div>}
  </section>
}

export function MemberAdmin({settings,save}){
  const t=useMemberLabels()
  const [busy,lock]=useState(false),[msg,notify]=useState('')
  const enabled=settings?.legacy_fraction_sale?.enabled===true
  async function change(){
    lock(true)
    try{
      const r=await save('legacy_fraction_sale',{enabled:!enabled})
      notify(r.success?'saved':'failed')
    }catch{notify('failed')}finally{lock(false)}
  }
  return <section className="mc">
    <div className="mc-card"><div className="mc-line">
      <h3>{t('on')}</h3>
      <button role="switch" aria-label={t('on')} aria-checked={enabled} disabled={busy} onClick={change}><i/></button>
    </div><p>{t('rule')}</p>{msg&&<p role="status">{t(msg)}</p>}</div>
    <details className="mc-card"><summary className="font-bold cursor-pointer">{t('queue')}</summary><Community admin/></details>
  </section>
}
