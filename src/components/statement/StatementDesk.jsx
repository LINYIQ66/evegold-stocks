import { useUi } from '@/components/common/LanguageProvider';
import React, {useEffect,useRef,useState} from 'react'
import {base44} from '@/api/base44Client'
import { useLanguage } from "@/components/common/LanguageProvider";
import {creditLabel,csvCell,daySG,availableQuantity,quantity,stamp,cashText as money,cashBalance} from '../../../base44/shared/statement.js'
import {ArrowDownToLine,FileText,RefreshCw} from 'lucide-react'
import '@/components/common/Desk.css'

const labels={buy:'买入',sell:'卖出',swap:'兑换',deposit:'入金',withdrawal:'出金',loan:'借款',repayment:'还款',liquidation:'清算',staking:'质押',unstaking:'解押',staking_reward:'质押收益',eve_reward:'EVE 奖励',interest:'利息',referral_commission:'邀约提成',referral_bonus:'邀约奖励',physical_redemption:'实物兑换',pending:'待处理',approved:'已审批',rejected:'已拒绝',completed:'已完成',failed:'失败或撤销',processing_review:'待核账'}
const label=k=>labels[k]||k||'—'
const units=(n,key)=>cashBalance(key)?money(n):n
const button='inline-flex justify-center items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50'
const input='min-w-0 border rounded-lg bg-white px-3 py-2 text-sm'
const save=(file,name)=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(file)
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function Grid({head,rows}){
  const ui = useUi();
  const [page,setPage]=useState(0)
  useEffect(()=>setPage(0),[rows])
  const part=rows.slice(page*30,page*30+30)
  return <div className="rounded-xl border bg-white overflow-hidden">
    <div className="overflow-auto max-h-[630px]">
      <table className="w-full text-sm whitespace-nowrap text-right">
        <thead className="sticky top-0 bg-slate-100 text-xs text-slate-600"><tr>{head.map(h=><th key={h} className="p-3 first:text-left">{ui(h)}</th>)}</tr></thead>
        <tbody>{part.map((row,i)=><tr key={i} className="border-t hover:bg-teal-50/50">{row.map((cell,j)=>
          <td key={j} className="px-3 py-3 first:text-left align-top">{cell??'—'}</td>)}</tr>)}</tbody>
      </table>
      {!rows.length&&<p className="p-6 text-center text-slate-500">{ui("此范围没有记录")}</p>}
    </div>
    {rows.length>30&&<div className="flex gap-3 items-center justify-end border-t p-2 text-xs">
      <button className={button} disabled={!page} onClick={()=>setPage(page-1)}>{ui("上一页")}</button>
      {page+1} / {Math.ceil(rows.length/30)} · {rows.length} {ui("条")}
      <button className={button} disabled={(page+1)*30>=rows.length} onClick={()=>setPage(page+1)}>{ui("下一页")}</button>
    </div>}
  </div>
}

function Details({report:r}){
  const ui = useUi();
  const {copy}=useLanguage()
  const business=x=>(!r.admin && creditLabel(x,copy)) || ui(label(x.side))
  const [category,setCategory]=useState('全部')
  const [search,find]=useState('')
  const [status,select]=useState('')
  const [exact,toggle]=useState(false)
  const categories={'全部':()=>true,'资金':x=>x.funding,'买卖与兑换':x=>x.swap,'手续费':x=>x.fee>0,'借贷':x=>['loan','repayment','liquidation'].includes(x.side),'收益与质押':x=>['interest','staking','unstaking','staking_reward','eve_reward','referral_commission','referral_bonus'].includes(x.side),'待核对':x=>x.flags.length>0}
  const rows=r.rows.filter(x=>categories[category](x)&&(!status||x.status===status)&&[x.id,x.from,x.to,x.asset,ui(label(x.side)),business(x),x.reference].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const exportRows=()=>{
    const fields=['posted','created','id','status','side','from','to','asset','units','source','target','price','amount','currency','reported','fee','reference','flags']
    const records=rows.map(x=>[r.ref,r.email,...fields.map(f=>Array.isArray(x[f])?x[f].map(flag=>r.admin?flag:ui(flag)).join(' / '):x[f])])
    const body=[['statement_id','account',...fields.map(f=>f==='fee'?'fee_usd':f==='reported'?'raw_amount_usd_field':f)],...records].map(line=>line.map(csvCell).join(',')).join('\r\n')
    save(new Blob(['\ufeff',body],{type:'text/csv;charset=utf-8'}),r.ref+'.csv')
  }
  const s=r.summary
  return <div className="space-y-5">
    <section className="engraving rounded-2xl p-5 sm:p-7">
      <p className="text-xs text-amber-200 tracking-wide">{r.ref}　/　SGT</p>
      <h2 className="text-xl font-semibold mt-2 break-all">{r.email}</h2>
      <p className="text-sm mt-1">{r.start} {ui("至")} {r.end}　{ui("· 生成于")} {stamp(r.generated)}</p>
      {r.end>=daySG(r.generated)&&<p className="mt-2 text-amber-100 text-xs">{ui("当前期间尚未结束，数据截至生成时。")}</p>}
    </section>
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      {[['买入金额 · USD',money(s.buys)],['卖出总额 · USD',money(s.sells)],['已记录费用 · USD',money(s.fees)],['已成交 / 待核对',s.trades+' / '+s.exceptions]].map(([k,v])=>
        <div className="bg-white border rounded-xl p-4" key={k}><p className="text-xs text-slate-500">{ui(k)}</p><strong className="block mt-2 text-xl break-all">{v}</strong></div>)}
    </div>
    <p className="text-xs leading-5 text-slate-600">{ui("汇总按全期已完成流水计算。费用只统计明确记录的美元费用，不重复扣减，不含未单列的点差。成交额和奖励基数不代表投资盈亏。")}</p>
    <h3 className="text-lg font-semibold">{ui("资金出入 · 原币")}</h3>
    <Grid head={['资产','已入账','已出账','净流入']} rows={s.funds.map(f=>[f.currency,money(f.inbound),money(f.outbound),money(f.inbound-f.outbound)])}/>
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="mr-auto text-lg font-semibold">{ui("交易流水 ·")} {rows.length}</h3>
      <button className={button} disabled={!rows.length} onClick={exportRows}><ArrowDownToLine size={15}/>{ui("筛选结果 CSV")}</button>
    </div>
    <div className="flex flex-wrap gap-2">
      {Object.keys(categories).map(k=><button key={k} aria-pressed={k===category} className={button+' aria-pressed:bg-teal-900 aria-pressed:text-white'} onClick={()=>setCategory(k)}>{ui(k)}</button>)}
      <select aria-label={ui("交易状态")} className={input} value={status} onChange={e=>select(e.target.value)}><option value="">{ui("所有状态")}</option>{[...new Set(r.rows.map(x=>x.status))].map(k=><option key={k} value={k}>{ui(label(k))}</option>)}</select>
      <input type="search" placeholder={ui("代码、流水号或关联编号")} aria-label={ui("搜索流水")} value={search} onChange={e=>find(e.target.value)} className={input+' flex-1'}/>
    </div>
    <Grid head={['入账时间 · 新加坡','业务','资产','成交数量','价格 / 汇率','记录金额','费用 USD','状态 / 核对','流水号 / 关联编号']} rows={rows.map(x=>[
      stamp(x.posted),business(x),x.funding?x.asset:[x.from,x.to].filter(Boolean).join(' → ')||x.asset,
      x.units!=null?units(x.units,x.asset):x.source!=null?units(x.source,x.from)+' → '+units(x.target,x.to):null,money(x.price),money(x.amount)+' '+x.currency,x.swap&&x.fee===0?'—':money(x.fee),
      <div key="status">{ui(label(x.status))}<p className="text-amber-800 text-xs">{x.flags.map(ui).join(' · ')}</p></div>,
      <div key="id" className="font-mono text-xs">{x.id}<p>{x.reference}</p></div>
    ])}/>
    <h3 className="text-lg font-semibold">{ui("资金申请 · 不重复计入出入金")}</h3>
    <Grid head={['申请时间','类型','资产','金额','渠道','状态','期内核对','申请号']} rows={r.requests.map(x=>[stamp(x.created_date),ui(label(x.request_type)),x.asset,money(x.amount),ui.status(x.method),ui(label(x.status)),ui(x.review),x.id])}/>
    <div className="flex items-center gap-3 flex-wrap"><h3 className="mr-auto text-lg font-semibold">{ui("当前持仓 · 生成时快照")}</h3>
      <button aria-pressed={exact} className={button} onClick={()=>toggle(!exact)}>{exact?ui("标准显示"):ui("查看原始数量")}</button></div>
    <Grid head={['资产','可用','挂单冻结','锁定','总数量']} rows={r.holdings.map(x=>[x.symbol,...[x.free,x.frozen,x.locked,x.total].map((n,i)=>exact&&!cashBalance(x.symbol)?String(n):i===0?availableQuantity(n,x.symbol):quantity(n,x.symbol))])}/>
    <h3 className="text-lg font-semibold">{ui("当前借贷负债 · 生成时快照")}</h3>
    {!r.debts?<p role="alert">{ui("借据未能载入，请另行核对。")}</p>:r.debts.length?
      <Grid head={['抵押物','原币','未还本金','应付利息','应还合计','状态','借据号']} rows={r.debts.map(d=>[d.collateral,d.currency,money(d.principal),money(d.interest),money(d.due),ui(d.legacy?'历史待核':d.due==null?'待核账':'未结清'),d.id])}/>:<p>{ui("无未结清借据")}</p>}
    {r.admin&&<><h3 className="text-lg font-semibold">{ui("账户审计记录")}</h3>
      <Grid head={['操作时间','操作人','动作','审计编号']} rows={r.audit.map(x=>[stamp(x.created_date),x.admin_email,x.action,x.id])}/></>}
    <div className="rounded-xl p-4 bg-white border text-xs leading-6 text-slate-600">
      <p>{ui("⁺ 表示另有零股。持仓按生成时的余额列示，历史期间没有可靠快照时不推算期初、期末或收益率。")}</p>
      <p>{ui("— 表示缺少数据。历史非美元资金缺少原币金额时不并入汇总，页面及 PDF 金额保留两位小数，审计 CSV 保留原始精度。期内未关联可由跨期审批导致。限价单优先按成交时间，其余按记录创建时间归期。")}</p>
      <p>{ui("如发现差异，请通过账户支持提供账单号和流水号。此报表供账户核对使用，不构成独立审计意见。")}</p>
    </div>
  </div>
}

export default function StatementDesk({users,initial={}}){
  const ui = useUi();
  const today=daySG(Date.now()), yesterday=daySG(Date.now()-86400000)
  const [email,setEmail]=useState(initial.email||'')
  const [start,setStart]=useState(initial.start||yesterday)
  const [end,setEnd]=useState(initial.end||yesterday)
  const [report,setReport]=useState(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const serial=useRef(0)
  const clear=()=>{serial.current++;setReport(null);setError('');setBusy(false)}
  const load=async (format='json')=>{
    const id=++serial.current
    setBusy(true);setError('')
    if(format==='json')setReport(null)
    try{
      const {data}=await base44.functions.invoke('generateMonthlyInvestmentStatement',{start,end,format,...(email?{userEmail:email.trim()}:{})})
      if(serial.current!==id)return
      if(format==='json')setReport(data)
      else save(new Blob([Uint8Array.from(atob(data.pdfBase64),c=>c.charCodeAt(0))],{type:'application/pdf'}),data.filename)
    }catch(e){if(serial.current===id)setError(e.response?.data?.error||ui("无法生成账单，请检查权限和日期后重试。"))}
    finally{if(serial.current===id)setBusy(false)}
  }
  useEffect(()=>{if(!users)load();return ()=>{serial.current++}},[])
  const range=(a,b)=>{clear();setStart(a);setEnd(b)}
  const first=today.slice(0,7)+'-01',last=daySG(Date.parse(first+'T00:00:00+08:00')-1)
  const disabled=busy||!start||!end||end<start||start>today||!!(users&&!email.trim())
  return <div className="desk min-w-0 p-3 md:p-5 rounded-xl space-y-4">
    <h1 className="text-2xl font-bold">{users?ui("客户账单与审计"):ui("账户对账单")}</h1>
    <div className="flex flex-wrap items-end gap-2">
      {users&&<label className="text-xs">{ui("客户邮箱")}<input type="email" list="clients" className={input+' mt-1 block'} value={email} onChange={e=>{clear();setEmail(e.target.value)}}/><datalist id="clients">{users.map(u=><option key={u.id} value={u.email}>{u.full_name}</option>)}</datalist></label>}
      <label className="text-xs">{ui("开始日期")}<input type="date" value={start} max={today} className={input+' block mt-1'} onChange={e=>range(e.target.value,end)}/></label>
      <label className="text-xs">{ui("结束日期")}<input type="date" value={end} max={today} className={input+' block mt-1'} onChange={e=>range(start,e.target.value)}/></label>
      <button className={button} onClick={()=>range(yesterday,yesterday)}>{ui("昨日")}</button>
      <button className={button} onClick={()=>range(first,today)}>{ui("本月")}</button>
      <button className={button} onClick={()=>range(last.slice(0,7)+'-01',last)}>{ui("上月")}</button>
      <button className={button+' bg-slate-900 text-white hover:bg-teal-800'} disabled={disabled} onClick={()=>load()}><RefreshCw size={14}/>{ui("生成账单")}</button>
      <button className={button} disabled={disabled} onClick={()=>load('pdf')}><FileText size={15}/>{ui("全期 PDF")}</button>
    </div>
    {busy&&<p role="status">{ui("正在核对流水…")}</p>}
    {error&&<p role="alert" className="text-red-700">{error}</p>}
    {report&&<Details key={report.ref} report={report}/>}
  </div>
}