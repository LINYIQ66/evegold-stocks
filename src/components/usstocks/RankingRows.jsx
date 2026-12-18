import {Link} from 'react-router-dom'
import {assetUrl,instrument} from '@/lib/assetDesk'
import React from 'react'

const turnover = n => n>=1e8 ? '$'+(n/1e8).toFixed(2)+'亿' : n>=1e4?'$'+(n/1e4).toFixed(2)+'万':'$'+Math.round(n)
const usd = value => '$'+value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4})
const cell='px-1.5 py-3 sm:px-3'
const wide='hidden sm:table-cell sm:p-3 text-right'
export default function RankingRows({rows,mode}) {
  if (!rows?.length) return <p className="p-6 text-sm text-slate-500">该时段暂无符合条件的证券。</p>
  const popular=mode==='popular'
  return <div className="overflow-x-auto">
    <table className="w-full text-xs sm:text-sm text-left tabular-nums whitespace-nowrap">
      <thead className="bg-slate-50 text-slate-500"><tr>
        <th className={cell}>#</th><th className={cell}>代码</th>
        <th className={cell+' text-right'}>收盘价</th><th className={wide}>成交量</th>
        <th className={cell+' text-right'}>{popular?'成交额估算':'涨跌幅'}</th>
      </tr></thead>
      <tbody>{rows.map((row,i)=>{
        const volume=Math.round(row.volume).toLocaleString('en-US')
        return <tr key={row.symbol} className="border-t">
          <td className={cell+' text-slate-500'}>{i+1}</td>
          <td className={cell+' font-semibold text-slate-900'}>
            {instrument(row.symbol)?.type==='stock'?<Link className="block text-teal-800 underline underline-offset-4" to={assetUrl(row.symbol)}>{row.symbol} ↗</Link>:row.symbol}
            <small className="block text-slate-500 font-normal sm:hidden">{volume} 股</small>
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
