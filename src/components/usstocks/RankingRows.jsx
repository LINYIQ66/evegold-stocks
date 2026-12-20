import { useUi } from '@/components/common/LanguageProvider';
import {cashText} from '../../../base44/shared/statement.js'
import {Link} from 'react-router-dom'
import {assetUrl,instrument} from '@/lib/assetDesk'
import React from 'react'

const turnover = n => n>=1e8 ? '$'+(n/1e8).toFixed(2)+'亿' : n>=1e4?'$'+(n/1e4).toFixed(2)+'万':'$'+Math.round(n)
const usd = value => '$'+cashText(value)
const cell='px-1.5 py-3 sm:px-3'
const wide='hidden sm:table-cell sm:p-3 text-right'
export default function RankingRows({rows,mode}) {
  const ui = useUi();
  if (!rows?.length) return <p className="p-6 text-sm text-slate-500">{ui("该时段暂无符合条件的证券。")}</p>
  const popular=mode==='popular'
  return <div className="overflow-x-auto">
    <table className="w-full text-xs sm:text-sm text-left tabular-nums whitespace-nowrap">
      <thead className="bg-slate-50 text-slate-500"><tr>
        <th className={cell}>#</th><th className={cell}>{ui("代码")}</th>
        <th className={cell+' text-right'}>{ui("收盘价")}</th><th className={wide}>{ui("成交量")}</th>
        <th className={cell+' text-right'}>{popular?ui("成交额估算"):ui("涨跌幅")}</th>
      </tr></thead>
      <tbody>{rows.map((row,i)=>{
        const volume=Math.round(row.volume).toLocaleString('en-US')
        return <tr key={row.symbol} className="border-t">
          <td className={cell+' text-slate-500'}>{i+1}</td>
          <td className={cell+' font-semibold text-slate-900'}>
            {instrument(row.symbol)?.type==='stock'?<Link className="block text-teal-800 underline underline-offset-4" to={assetUrl(row.symbol)}>{row.symbol} ↗</Link>:row.symbol}
            <small className="block text-slate-500 font-normal sm:hidden">{volume} {ui("股")}</small>
          </td>
          <td className={cell+' text-right'}>{usd(row.price)}</td>
          <td className={wide}>{volume}</td>
          <td className={cell+' text-right font-semibold'}>
            {popular?<><span className="sm:hidden">{turnover(row.turnover)}</span>
              <span className="hidden sm:inline">${Math.round(row.turnover).toLocaleString('en-US')}</span></>:
              <span className={row.change>0?'text-green-700':'text-red-600'}>{row.change>0?'+':''}{row.change.toFixed(2)}%</span>}
          </td>
        </tr>
      })}</tbody>
    </table>
  </div>
}
