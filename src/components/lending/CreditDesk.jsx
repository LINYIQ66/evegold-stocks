import { quantity } from '../../../base44/shared/statement.js';
import React, { useState, useRef } from 'react'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { base44 } from '@/api/base44Client'
import { AUTO_CAP, APR, LIMIT, amountDue, assets, ceiling, keyFor } from '../../../base44/shared/credit.js'

export const usd = n => Number.isFinite(n) ? n.toLocaleString('en-US',{style:'currency',currency:'USD'}) : '—'
const field = 'mt-2 block w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-base font-semibold focus:ring-2 focus:ring-teal-600'
const action = 'rounded-xl bg-teal-900 px-5 py-3 font-semibold text-white hover:bg-teal-800 disabled:opacity-40'
export const quote = (row, prices) => prices[keyFor(row.group,row.symbol)]
export default function CreditDesk({group,user,prices,rows,ready,refresh}) {
  const [currency,setCurrency]=useState('USD')
  const [choice,choose]=useState('')
  const [qty,setQty]=useState('')
  const [cash,setCash]=useState('')
  const [review,setReview]=useState(null)
  const [busy,setBusy]=useState(false)
  const [message,notify]=useState('')
  const submitting=useRef(false)
  const free=s => user?.wallet_balances?.[keyFor(group,s)] || 0
  const symbols=[...assets[group]].sort((a,b)=>Number(free(b)>0)-Number(free(a)>0))
  const symbol=choice || symbols[0]
  const price=quote({group,symbol},prices)
  const units=Number(qty)
  const principal=Number(cash)
  const value=units*price
  const max=Math.min(AUTO_CAP,ceiling(units,price))
  const ratio=value>0 ? principal/value*100 : 0
  const reason=user?.account_status==='suspended' || (user && user.kyc_status!=='approved') ? '借入前请先完成账户认证' : rows.some(r=>r.status!=='active') ? '有借据待核账，暂停重复办理，请联系客服' : !ready ? '账户或借据尚未加载，暂不可办理' : !price ? '暂无可用报价，请刷新' :
    !(units>0 && Number.isFinite(units) && units===Number(units.toFixed(8))) ? '请输入抵押数量，最多 8 位小数' :
    units>free(symbol) ? '可用持仓不足' : !(principal>0 && principal===Number(principal.toFixed(2))) ? '请输入借款金额，最多两位小数' :
    principal>AUTO_CAP ? '单笔自动审批上限为 500,000' : principal>max ? '借款超过抵押市值的 70%' : ''
  async function submit() {
    if (submitting.current || !review) return
    submitting.current=true
    setBusy(true)
    try {
      const {data}=await base44.functions.invoke('securedCredit',review)
      if (data?.success) {
        notify(review.action==='borrow'?'已借入 '+review.currency+'，抵押资产已锁定':'已结清，抵押资产已解锁')
        setQty('');setCash('')
      } else notify(data?.error || '状态未知，请核对借据后再操作')
    } catch { notify('未收到确认，请核对借据和余额，勿重复提交') }
    finally {
      setReview(null)
      await refresh()
      submitting.current=false
      setBusy(false)
    }
  }
  return <div className="space-y-4">
    <p className="text-sm text-slate-600">最高抵押率 70% · 单笔 ≤ 500,000 USD 或 USDT，审核通过后自动到账 · 仅限已认证账户。整股显示带 ⁺ 表示含零股，提交前请核对实际抵押数量。</p>
    {message && <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm">{message}</p>}
    <section className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
      <div className="rounded-2xl bg-white border p-5 space-y-4 text-sm">
        <h2 className="text-lg font-semibold">{group==='crypto'?'加密货币':'代币化美股'}抵押</h2>
        <label className="block">选择持仓
          <select className={field} value={symbol} onChange={e=>{choose(e.target.value);setQty('');setCash('')}}>
            {symbols.map(s=><option key={s} value={s}>{s}　可用 {quantity(free(s),keyFor(group,s))}</option>)}
          </select>
        </label>
        <div className="flex justify-between gap-2 text-slate-500">
          <span>单价 {usd(price)}</span><span>全部可借 {price ? usd(Math.min(AUTO_CAP,ceiling(free(symbol),price))) : '—'}</span>
        </div>
        <label className="block">抵押数量 · {symbol}
          <input type="number" inputMode="decimal" min="0" step="any" placeholder="0.00" className={field} value={qty} onChange={e=>setQty(e.target.value)}/>
        </label>
        <div className="grid grid-cols-4 gap-2">
          {[25,50,75,100].map(p=><button key={p} className="bg-slate-100 py-2 rounded-lg hover:bg-teal-100" disabled={!free(symbol)} onClick={()=>setQty(String(Math.floor(free(symbol)*p*1e6)/1e8))}>{p}%</button>)}
        </div>
        <label className="block">到账币种
          <select className={field} value={currency} onChange={e=>setCurrency(e.target.value)}><option>USD</option><option>USDT</option></select>
        </label>
        <label className="block">借入金额 · {currency}
          <input type="number" min="0" step=".01" inputMode="decimal" placeholder="0.00" className={field} value={cash} onChange={e=>setCash(e.target.value)}/>
        </label>
      </div>
      <div className="rounded-2xl bg-white border p-5 flex flex-col gap-4 text-sm">
        <div className="flex justify-between items-center">最高可借 · {currency}
          <button disabled={!max} onClick={()=>setCash(max.toFixed(2))} className="text-teal-800 bg-teal-50 rounded-lg px-3 py-2">填入上限</button>
        </div>
        <strong className="text-3xl break-all">{price && units>0 ? usd(max) : '—'}</strong>
        <div className="h-2 bg-slate-100 rounded-full relative">
          <div style={{width:Math.max(0,Math.min(100,ratio))+'%'}} className={'h-full rounded-full motion-safe:transition-all '+(principal>max?'bg-red-500':'bg-teal-600')}/>
          <span className="absolute -top-1 h-4 border-r-2 border-amber-600 left-[70%]"/>
        </div>
        {[['抵押市值',price && units>0 ? usd(value):'—'],['借款占比 / 上限',(principal>0 && value>0 ? ratio.toFixed(2)+'%' : '—')+' / '+LIMIT+'%'],['年利率',APR+'%'],['预计每日利息',principal>0 ? usd(principal*APR/36500):'—']].map(([k,v])=>
          <div key={k} className="flex justify-between gap-2"><span className="text-slate-500">{k}</span><b>{v}</b></div>)}
        <p className="text-xs text-slate-600 leading-5">价格下跌会提高借款占比。按完整 24 小时计单利，按 1 USDT = 1 USD 计算额度，原币一次性结清后解锁。提交时重新核价。</p>
        <p role="status" className="mt-auto text-amber-800">{reason}</p>
        <button disabled={busy || !!reason} className={action} onClick={()=>setReview({action:'borrow',currency,group,symbol,units,principal,version:user.updated_date})}>核对借款</button>
      </div>
    </section>
    <h2 className="font-semibold">加密货币与美股借据 · {rows.length}</h2>
    {!rows.length && <p className="text-sm text-slate-500">{ready?'暂无未结清借款':'借据暂不可用'}</p>}
    {rows.map(row=>{
      const denomination=row.currency||'USD'
      const amount=amountDue(row)
      const current=quote(row,prices)*row.units
      return <article key={row.id} className="flex flex-wrap gap-4 items-center rounded-xl bg-white border p-4 text-sm">
        <b>{row.units} {row.symbol}</b><span>本金 {usd(row.principal)} {denomination}</span>
        <span>当前占比 {current>0 ? (amount/current*100).toFixed(2)+'%':'—'}</span>
        {row.status==='active'?<button className={action+' sm:ml-auto'} disabled={!ready||busy||!(amount>0)||(user?.wallet_balances?.[denomination.toLowerCase()]||0)<amount} onClick={()=>setReview({action:'repay',currency:denomination,id:row.id,symbol:row.symbol,units:row.units,version:user.updated_date,amount})}>
          {(user?.wallet_balances?.[denomination.toLowerCase()]||0)<amount?denomination+' 不足 · 应还':'结清'} {usd(amount)}</button>:<span>待核账 · 请勿重试 · 借据 {row.id}</span>}
      </article>
    })}
    <Dialog open={!!review} onOpenChange={open=>{if(!open&&!busy)setReview(null)}}>
      <DialogContent>
        <DialogTitle>确认{review?.action==='borrow'?'借款':'结清'}</DialogTitle>
        <DialogDescription>{review?.action==='borrow'?
          '锁定 '+review.units+' '+review.symbol+'，借入 '+usd(review.principal)+' '+review.currency+'，年利率 '+APR+'%。':
          '从 '+review?.currency+' 余额扣除 '+usd(review?.amount)+'，释放 '+review?.units+' '+review?.symbol+'。'}</DialogDescription>
        <button disabled={busy} onClick={submit} className={action}>{busy?'处理中…':'确认提交'}</button>
      </DialogContent>
    </Dialog>
  </div>
}
