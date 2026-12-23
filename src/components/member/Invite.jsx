import React,{useEffect,useState} from 'react'
import {Copy,Link2} from 'lucide-react'
import {useMemberLabels} from './labels'
import {callMember} from './service'
import InviteJoin from './InviteJoin'
import InviteFriends from './InviteFriends'

const site='https://app.evemetal.com/Account?ref='
const usd=n=>'$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})

export default function Invite(){
  const t=useMemberLabels()
  const [data,set]=useState(null)
  const [message,notify]=useState('')
  useEffect(()=>{
    let live=true
    callMember('referral').then(r=>{if(live)set(r)}).catch(()=>{if(live)notify('failed')})
    return ()=>{live=false}
  },[])
  if(!data)return <p role="status">{message?t(message):'…'}</p>
  const copy=text=>navigator.clipboard.writeText(text).then(()=>notify('refCopied'),()=>notify('failed'))
  return <div>
    <h3>{t('refTitle')}</h3>
    <p>{t('refBonus')}</p>
    <div className="mc-code">
      <small>{t('refMine')}</small>
      <strong>{data.code}</strong>
      <div className="mc-line">
        <button onClick={()=>copy(data.code)}><Copy size={16}/>{t('refCopyCode')}</button>
        <button className="mc-main" onClick={()=>copy(site+data.code)}><Link2 size={16}/>{t('refCopyLink')}</button>
      </div>
      <small role="status">{message&&t(message)}</small>
    </div>
    <div className="mc-stats">
      {[['refPeople',data.friends.length],['refCommission',usd(data.commission)],['refReward',usd(data.bonus)]].map(([key,value])=>
        <div key={key}><small>{t(key)}</small><strong>{value}</strong></div>)}
    </div>
    <InviteJoin data={data} update={set} usd={usd}/>
    <InviteFriends friends={data.friends} usd={usd}/>
    <p>{t('refRules')}</p>
  </div>
}