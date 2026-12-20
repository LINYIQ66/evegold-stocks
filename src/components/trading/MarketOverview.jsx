import { useUi } from '@/components/common/LanguageProvider';
import React from 'react'
import { ChevronRight } from 'lucide-react'
import { AssetMark } from '@/components/common/MobileNav'
import { cashText } from '../../../base44/shared/statement.js'

const metals = { GOLD:'黄金', SILVER:'白银', PLATINUM:'铂金', PALLADIUM:'钯金' }
const currencies = { SGD:'新加坡元', EUR:'欧元', GBP:'英镑', JPY:'日元', HKD:'港元', CNH:'人民币', AUD:'澳元', CAD:'加元', NZD:'新西兰元', AED:'迪拉姆', TWD:'新台币', MYR:'马来西亚林吉特', THB:'泰铢', INR:'印度卢比' }

export function MarketRow({symbol, name, price, change, onSelect}) {
  const priced = Number.isFinite(price) && price>0
  return <button type="button" className="eve-quote" onClick={onSelect}>
    <AssetMark symbol={symbol}/>
    <span><b>{symbol}</b><small>{name}</small></span>
    <strong>{priced?'$'+cashText(price):'—'}</strong>
    {priced && Number.isFinite(change)
      ? <em data-sign={Math.sign(change)}>{change>0?'+':''}{change.toFixed(2)}%</em>
      : <ChevronRight className="text-slate-400" size={16}/>}
  </button>
}

export default function MarketOverview({ prices, priceChanges, onSymbolClick, fx=false }) {
  const ui = useUi();
  return <section className="eve-market-book">
    <h2>{fx?ui("外汇"):ui("贵金属")}<small>{fx?ui("USD / 单位"):ui("USD / 金衡盎司")}</small></h2>
    {Object.entries(fx?currencies:metals).map(([symbol,name])=>{
      const key=symbol.toLowerCase()
      if(fx && !prices[key])return null
      return <MarketRow key={key} symbol={symbol} name={name} price={prices[key]} change={fx?null:priceChanges?.[key]} onSelect={()=>onSymbolClick(symbol)}/>
    })}
    {fx&&!Object.keys(currencies).some(s=>prices[s.toLowerCase()])&&<p role="status">{ui("暂无外汇报价")}</p>}
  </section>
}
