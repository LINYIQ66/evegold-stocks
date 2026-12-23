import React,{useState} from 'react'
import {ContactRound,MessagesSquare,ChartPie,ChevronDown,Gift} from 'lucide-react'
import Invite from './Invite'
import Profile from './Profile'
import Community from './Community'
import Fractions from './Fractions'
import {useMemberLabels} from './labels'
import {SystemSetting} from '@/entities/all'
import {legacyShares,saleEnabled} from '../../../base44/shared/legacyShares'
import './member.css'

function useSaleAccess(active,revision){
  const [access,set]=useState(null)
  React.useEffect(()=>{
    let live=true
    set(null)
    if(active)SystemSetting.filter({setting_key:'legacy_fraction_sale'},'-created_date',2)
      .then(rows=>{if(live)set(saleEnabled(rows))})
      .catch(()=>{if(live)set('failed')})
    return ()=>{live=false}
  },[active,revision])
  return access
}

export default function MemberHub({user,reload}){
  const t=useMemberLabels()
  const count=legacyShares(user.wallet_balances).length
  const [tab,choose]=useState(()=>{
    const params=new URLSearchParams(location.search)
    return params.get('ref')?'invite':params.get('section')==='fractions'?'fractions':''
  })
  const [revision,refresh]=useState(0)
  const access=useSaleAccess(tab==='fractions',revision)
  return <section className="mc">
    <div className="mc-nav">
      {[['profile',ContactRound],['community',MessagesSquare],['fractions',ChartPie],['invite',Gift]].filter(([id])=>id!=='fractions'||count||tab===id).map(([id,Icon])=>
        <button key={id} className={id==='invite'?'mc-invite':undefined} aria-pressed={tab===id} onClick={()=>choose(tab===id?'':id)}>
          <Icon size={23}/><strong>{t(id)}</strong>
          {id==='fractions'&&count>0?<small>{count}</small>:<ChevronDown size={14}/>}
        </button>)}
    </div>
    {tab&&<div className="mc-card">
      {tab==='profile'?<Profile/>:tab==='community'?<Community/>:tab==='invite'?<Invite/>:
        <Fractions user={user} enabled={access===true} access={access} reload={()=>{refresh(v=>v+1);return reload()}}/>}
    </div>}
  </section>
}

export function MemberAdmin({settings,save}){
  const t=useMemberLabels()
  const [busy,lock]=useState(false),[msg,notify]=useState('')
  const access=useSaleAccess(true,settings)
  const enabled=access===true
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
      <button role="switch" aria-label={t('on')} aria-checked={enabled} disabled={busy||typeof access!=='boolean'} onClick={change}><i/></button>
    </div><p>{t('rule')}</p>{access==='failed'&&<p role="alert">{t('failed')}</p>}{msg&&<p role="status">{t(msg)}</p>}</div>
    <details className="mc-card"><summary className="font-bold cursor-pointer">{t('queue')}</summary><Community admin/></details>
  </section>
}