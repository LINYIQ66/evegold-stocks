import React from 'react'
import USD from 'flag-icons/flags/1x1/us.svg'
import CNH from 'flag-icons/flags/1x1/cn.svg'
import AUD from 'flag-icons/flags/1x1/au.svg'
import NZD from 'flag-icons/flags/1x1/nz.svg'
import SGD from 'flag-icons/flags/1x1/sg.svg'
import EUR from 'flag-icons/flags/1x1/eu.svg'
import GBP from 'flag-icons/flags/1x1/gb.svg'
import JPY from 'flag-icons/flags/1x1/jp.svg'
import HKD from 'flag-icons/flags/1x1/hk.svg'
import CAD from 'flag-icons/flags/1x1/ca.svg'
import TWD from 'flag-icons/flags/1x1/tw.svg'
import AED from 'flag-icons/flags/1x1/ae.svg'
import INR from 'flag-icons/flags/1x1/in.svg'
import MYR from 'flag-icons/flags/1x1/my.svg'
import THB from 'flag-icons/flags/1x1/th.svg'
import VND from 'flag-icons/flags/1x1/vn.svg'
import IDR from 'flag-icons/flags/1x1/id.svg'
import LAK from 'flag-icons/flags/1x1/la.svg'

const flags = {USD, CNH, AUD, NZD, SGD, EUR, GBP, JPY, HKD, CAD, TWD, AED, INR, MYR, THB, VND, IDR, LAK}

export default function CurrencyMark({code,size=32}){
  if(code==='USDT')return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32" className="shrink-0">
    <circle cx="16" cy="16" r="16" fill="#189677"/>
    <path fill="white" d="M7.5 7h17v3.6H18V25h-4V10.6H7.5z"/>
    <ellipse cx="16" cy="15" rx="11" ry="2.4" stroke="white" strokeWidth="1.4" fill="none"/>
  </svg>
  if(!Object.hasOwn(flags,code))return null
  return <img aria-hidden="true" alt="" width={size} height={size} src={flags[code]}
    className="rounded-full shrink-0 object-cover ring-1 ring-inset ring-slate-400/25"
    style={{width:size,height:size}}/>
}
