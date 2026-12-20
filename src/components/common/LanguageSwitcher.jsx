import React from 'react'
import {Languages,ChevronDown} from 'lucide-react'
import {languages} from '@/lib/languages'
import {useLanguage} from './LanguageProvider'

export default function LanguageSwitcher({compact=false}){
  const {language,setLanguage,current}=useLanguage()
  return <label className={'eve-language'+(compact?' eve-language-mini':'')} title={current.name}>
    {!compact&&<Languages size={16} aria-hidden="true"/>}
    <span aria-hidden="true">{compact?current.short:current.name}</span>
    <ChevronDown size={compact?12:16} aria-hidden="true"/>
    <select aria-label={current.label} value={language} onChange={e=>setLanguage(e.target.value)}>
      {languages.map(({code,name,locale})=><option key={code} value={code} lang={locale}>{name}</option>)}
    </select>
  </label>
}
