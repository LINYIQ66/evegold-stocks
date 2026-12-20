import {uiMessages} from './uiMessages.js'

const indices = {zh:0, en:1, id:2, vi:3, th:4}

// Translate only authored UI labels and enumerated statuses, never API values in transit.
export function createUiText({code,locale}) {
  const index = indices[code]
  const displayNames = new Intl.DisplayNames([locale], {type:'currency'})
  const date = new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'})
  const day = new Intl.DateTimeFormat(locale,{dateStyle:'medium'})
  function text(key) {
    if (typeof key !== 'string') return key
    if (/^[A-Z]{3} - /.test(key)) return key.slice(0,3)+' · '+text.currency(key.slice(0,3))
    return Object.hasOwn(uiMessages,key) ? uiMessages[key][index] : key
  }
  text.status = key => {
    const id = String(key ?? '').trim().toLowerCase().replaceAll(' ','_')
    return Object.hasOwn(uiMessages,id) ? text(id) : text(key)
  }
  text.date = (value,dateOnly=false) => {
    const time = new Date(value)
    if (!Number.isFinite(time.getTime())) return '—'
    return (dateOnly ? day : date).format(time)
  }
  text.currency = symbol => displayNames.of(symbol==='CNH'?'CNY':symbol)
  text.chartLocale = code==='zh'?'zh_CN':code
  return text
}
