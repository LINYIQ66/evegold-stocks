import React,{useEffect,useState} from 'react'
import {personal,corporate} from '../../../base44/shared/members'
import {useMemberLabels} from './labels'
import {callMember} from './service'
import {ShieldCheck} from 'lucide-react'

export default function Profile(){
  const t=useMemberLabels()
  const [data,set]=useState(null)
  const [message,notify]=useState('')
  const [original,setOriginal]=useState('')
  const [busy,lock]=useState(false)
  useEffect(()=>{
    let active=true
    callMember('profile').then(r=>{if(active){set(r);setOriginal(r.details.type)}}).catch(()=>{if(active)notify('failed')})
    return ()=>{active=false}
  },[])
  if(!data)return <p role="status">{message?t(message):'…'}</p>
  const details=data.details
  const change=(k,v)=>{set({...data,details:{...details,[k]:v}});notify('')}
  async function save(e){
    e.preventDefault()
    if(original==='company'&&details.type==='personal'&&!window.confirm(t('changeType')))return
    lock(true)
    try{
      const r=await callMember('save',{details,version:data.version})
      set(r);setOriginal(r.details.type)
      notify('saved')
    }catch(e){notify(e.message)}finally{lock(false)}
  }
  const fields=keys=><div className="mc-fields">{keys.map(k=>{
    const wide=['bio','businessScope'].includes(k)
    const required=['alias','registration','legalName','jurisdiction','representative'].includes(k)
    const Field=wide?'textarea':'input'
    return <label className={wide?'mc-wide':''} key={k}>{t(k)}{required?' *':''}
      <Field value={details[k]||''} required={required} maxLength={wide?500:k==='alias'?32:160}
        type={k==='founded'?'date':k==='businessEmail'?'email':k==='businessPhone'?'tel':'text'}
        onChange={e=>change(k,e.target.value)}/></label>
  })}</div>
  return <form onSubmit={save}>
    <fieldset disabled={busy}>
      <div className="mc-line"><div className="mc-tabs">{['personal','company'].map(v=><button type="button" key={v} aria-pressed={(details.type||'personal')===v} onClick={()=>change('type',v)}>{t(v)}</button>)}</div></div>
      <p><ShieldCheck size={16} className="inline mr-1"/>{t('privacy')}</p>
      {details.type==='company'&&<>{fields(corporate)}<h3>{t('personal')}</h3></>}
      {fields(personal)}
      <div className="mc-line"><span role="status">{message&&t(message)}</span><button className="mc-main">{busy?'…':t('save')}</button></div>
    </fieldset>
  </form>
}
