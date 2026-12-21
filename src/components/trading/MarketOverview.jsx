import {swapQuote} from '../../../base44/shared/forex.js'
import { useUi } from '@/components/common/LanguageProvider';
import React from 'react'
import { ChevronRight } from 'lucide-react'
import { AssetMark } from '@/components/common/MobileNav'
import { cashText } from '../../../base44/shared/statement.js'

const metals = { GOLD:'黄金', SILVER:'白银', PLATINUM:'铂金', PALLADIUM:'钯金' }
const currencies = { SGD:'新加坡元', EUR:'欧元', GBP:'英镑', JPY:'日元', HKD:'港元', CNH:'人民币', AUD:'澳元', CAD:'加元', NZD:'新西兰元', AED:'迪拉姆', TWD:'新台币', MYR:'马来西亚林吉特', THB:'泰铢', INR:'印度卢比' }

export function MarketRow({symbol, name, price, change, onSelect}) {
  const ui=useUi()
  const fx=Object.hasOwn(currencies,symbol)
  const pair=(fx||symbol==='GOLD')&&swapQuote(symbol,'USD',price,1)
  const lot=fx?10000:1
  const priced = Number.isFinite(price) && price>0
  return <button type="button" className="eve-quote" onClick={onSelect}>
    <AssetMark symbol={symbol}/>
    <span><b>{symbol}</b><small>{fx?ui.currency(symbol):ui(name)}</small></span>
    {pair?<span className="text-right text-xs">
      <b className="block text-emerald-700">{ui("买入价")} {cashText(pair.ask*lot)}</b>
      <b className="block text-red-700">{ui("卖出价")} {cashText(pair.bid*lot)}</b>
    </span>:<strong>{priced?'$'+cashText(price):'—'}</strong>}
    {!pair && priced && Number.isFinite(change)
      ? <em data-sign={Math.sign(change)}>{change>0?'+':''}{change.toFixed(2)}%</em>
      : <ChevronRight className="text-slate-400" size={16}/>}
  </button>
}

export default function MarketOverview({ prices, priceChanges, onSymbolClick, fx=false }) {
  const ui = useUi();
  return <section className="eve-market-book">
    <h2>{fx?ui("外汇"):ui("贵金属")}<small>{fx?ui("USD / 10,000 单位"):ui("USD / 金衡盎司")}</small></h2>
    {Object.entries(fx?currencies:metals).map(([symbol,name])=>{
      const key=symbol.toLowerCase()
      if(fx && !prices[key])return null
      return <MarketRow key={key} symbol={symbol} name={name} price={prices[key]} change={fx?null:priceChanges?.[key]} onSelect={()=>onSymbolClick(symbol)}/>
    })}
    {fx&&!Object.keys(currencies).some(s=>prices[s.toLowerCase()])&&<p role="status">{ui("暂无外汇报价")}</p>}
  </section>
}
