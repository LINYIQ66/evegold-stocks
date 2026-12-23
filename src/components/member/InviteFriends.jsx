import React from 'react'
import {useLanguage} from '@/components/common/LanguageProvider'
import {useMemberLabels} from './labels'

export default function InviteFriends({friends,usd}){
  const t=useMemberLabels()
  const {locale}=useLanguage()
  return <section>
    <h3>{t('refFriends')}</h3>
    {!friends.length&&<p>{t('refEmpty')}</p>}
    <ul className="mc-friends">{friends.map(f=><li key={f.id}>
      <span><strong>{f.name}</strong><small>{new Date(f.date).toLocaleDateString(locale)} · {t(f.qualified?'refQualified':'refWaiting')}</small></span>
      <span><small>{t('refCommission')}</small><strong>{usd(f.commission)}</strong></span>
    </li>)}</ul>
  </section>
}