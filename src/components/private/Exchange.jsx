import React, { useState } from 'react'
import { Search, ArrowUpRight, Building2, Boxes, Download, Clock3, Info } from 'lucide-react'
import { Back, Skyline, usePM } from './PrivateMarkets'
import { samples, advance, transact, ticket, emptyBook, ledgerCsv } from './market'

function disclaimer(t){
  return <details className="pm-note"><summary><Info size={15}/> {t('演练规则','Simulation rules')}</summary>{t('示例不产生真实订单，刷新即重置。','Examples only. No real orders. Refresh resets the session.')}</details>
}
function useLabels(){
  const {t}=usePM()
  return {issue:t('模拟认购','Subscribe'),buy:t('模拟买入','Buy'),sell:t('模拟卖出','Sell'),coupon:t('派息','Coupon'),redeem:t('还本','Principal')}
}
function Card({bond:b}){
  const {t,go,amount,tab,book}=usePM()
  const primary=tab==='market'
  const Icon=b.sector==='property'?Building2:Boxes
  const closed=primary?book.period>0:book.period*3>=b.months
  return <button className={'pm-card pm-'+b.sector} onClick={()=>go(tab,{id:b.id})}>
    <div className="pm-line"><span className="pm-brand"><Icon size={21}/></span>
      <div className="pm-grow"><b>{t(b.cn,b.en)}</b><small>{b.id}　·　{b.currency}　·　{b.region}</small></div><ArrowUpRight size={18}/></div>
    <div className="pm-facts">
      <div><strong>{(b.bps/100).toFixed(2)}%</strong><small>{t('年票息','Coupon p.a.')}</small></div>
      <div><b>{primary?b.months:Math.max(0,b.months-book.period*3)} {t('个月','mo')}</b><small>{primary?t('期限','Tenor'):t('剩余期','Remaining')}</small></div>
      <div><b>{primary?(b.min*b.lot).toLocaleString('en-US'):(b.ask/100).toFixed(2)}</b><small>{primary?t('最低认购','Minimum'):t('卖方净价','Ask / 100')}</small></div>
    </div>
    <footer>{closed?t('已关闭','Closed'):primary?t('演练发行额 ','Illustrative size ')+amount(b.lot*b.units,b.currency):t('买方净价 ','Bid / 100 ')+(b.bid/100).toFixed(2)}<span>{t('详情','Details')} →</span></footer>
  </button>
}

function Instrument({b}){
  const {t,go,amount,tab,book,setBook}=usePM()
  const labels=useLabels()
  const primary=tab==='market'
  const [side,setSide]=useState(primary?'issue':tab==='portfolio'?'sell':'buy')
  const [qty,setQty]=useState(String(primary?b.min:1))
  const [done,setDone]=useState('')
  const held=book.holdings[b.id]||0, currency=b.currency
  const q=ticket(b,book,qty,side)
  const closed=book.period*3>=b.months||primary&&book.period>0
  const cash=n=>amount(n,currency)
  return <>
    <Back onClick={()=>go(tab)}>{t('返回列表','Back')}</Back>
    <header className="pm-hero pm-small"><Skyline city={b.sector==='company'?1:2}/><div><span className="pm-kicker">{b.id}　/　{currency}　/　{t('模拟','DEMO')}</span><h1>{t(b.cn,b.en)}</h1><p>{(b.bps/100).toFixed(2)}% {t('年票息','coupon')} · {b.months} {t('个月','months')}</p></div></header>
    {disclaimer(t)}
    <div className="pm-split">
      <section className="pm-panel">
        <h2>{t('项目与风险','Terms & risks')}</h2>
        <dl>{[[t('资金用途','Purpose'),t(b.useCN,b.useEN)],[t('还款来源','Repayment'),t(b.repayCN,b.repayEN)],[t('发行面值','Issue size'),cash(b.units*b.lot)],[t('每份面值','Unit face value'),cash(b.lot)],[t('最低认购 / 转让步长','Minimum / lot'),b.min+' / 1'],[t('偿付方式','Payments'),t('季度付息，到期还本','Quarterly, bullet')],[t('担保与风险','Risks'),t(b.riskCN,b.riskEN)]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p className="pm-note">{t('无真实发行文件或评级。存在本金损失、违约及无法转售的风险。','No live documents or rating. Principal loss, default and illiquidity are possible.')}</p>
        <details><summary>{t('票息日历 · 每份','Coupon calendar per unit')}</summary>
          {Array.from({length:b.months/3},(_,i)=><div className="pm-line" key={i}>Q{i+1} <b>{cash(b.lot*b.bps/40000+(i+1===b.months/3?b.lot:0))}</b></div>)}
        </details>
      </section>
      <section className="pm-panel">
        <div className="pm-line"><h2>{t('模拟委托','Practice ticket')}</h2><small>Q{book.period} · {t('持有','Units')} {held}</small></div>
        <small>{t('不扣款 · 刷新重置','No charge · Resets on refresh')}</small>
        {closed?<p>{t('此阶段已结束，可在我的债券重置演练。','Closed. Reset in Portfolio.')}</p>:<>
          {!primary&&<div className="pm-options">{['buy','sell'].map(s=><button key={s} aria-pressed={side===s} onClick={()=>{setSide(s);setDone('')}}>{labels[s]} · {((s==='buy'?b.ask:b.bid)/100).toFixed(2)}</button>)}</div>}
          <label>{t('份数 · 整数','Whole units')}<input inputMode="numeric" type="number" min={primary?b.min:1} step="1" value={qty} onChange={e=>{setQty(e.target.value);setDone('')}}/></label>
          {q?<dl><div><dt>{t('面值','Face')}</dt><dd>{cash(q.face)}</dd></div><div><dt>{t('每季票息','Quarterly coupon')}</dt><dd>{cash(q.coupon/100)}</dd></div><div><dt>{t('年化到期收益率','Nominal YTM')}</dt><dd>{q.ytm.toFixed(2)}%</dd></div><div><dt>{t('模拟资金变动','Cash flow')}</dt><dd>{cash(q.cents/100)}</dd></div></dl>:<p className="pm-warn">{t('检查整数份数、最低认购和可用数量。','Check lots, minimum and available units.')}</p>}
          <p className="pm-note">{t('演练假设付息后成交，30/360，零应计、零费用，固定示例报价且无违约。到期收益率按季度内部收益率乘 4 计算。','Illustrative fixed quotes, post-coupon dates, 30/360, zero accrual, fees and defaults. YTM = quarterly IRR × 4.')}</p>
          <button className="pm-primary pm-wide" disabled={!q} onClick={()=>{setBook(prev=>transact(prev,b,qty,side));setDone(labels[side]+' · '+qty+' '+b.id)}}>{labels[side]}</button>
        </>}
        {done&&<div role="status" className="pm-success">{done} ✓ <button onClick={()=>go('portfolio')}>{t('查看记录','Portfolio')} →</button></div>}
      </section>
    </div>
  </>
}
function Portfolio(){
  const {t,go,book,setBook,amount}=usePM()
  const labels=useLabels(), [reset,confirm]=useState(false)
  const held=samples.filter(b=>book.holdings[b.id]>0)
  const cash={}
  for(const tx of book.records){
    const c=samples.find(b=>b.id===tx.id).currency
    cash[c]=(cash[c]||0)+tx.cents
  }
  return <>
    <section className="pm-panel">
      <div className="pm-line"><h2>{t('模拟持仓','Practice holdings')} · Q{book.period}</h2>
        <button className="pm-primary" disabled={!held.length} onClick={()=>setBook(advance)}><Clock3 size={15}/>{t('推进一季','Next quarter')}</button></div>
      <p className="pm-note">{t('按季度模拟收息及还本。市值按示例买方报价，现金流单独列示。','Quarterly payments. Indicative bid values and cash flows shown separately.')}</p>
      {!held.length&&<button className="pm-link" onClick={()=>go(book.period?'secondary':'market')}>{t('浏览模拟项目','Explore examples')} →</button>}
      {held.map(b=><button key={b.id} className="pm-row" onClick={()=>go('portfolio',{id:b.id})}><span>{t(b.cn,b.en)}<small>{b.id} · {book.holdings[b.id]} {t('份','units')}</small></span>
        <span>{amount(book.holdings[b.id]*b.lot*b.bid/10000,b.currency)}<small>{t('下季票息','Next coupon')} {amount(book.holdings[b.id]*b.lot*b.bps/40000,b.currency)}</small></span></button>)}
      {!!book.records.length&&<><h3>{t('累计净现金流','Net cash flows')}</h3>{Object.entries(cash).map(([c,n])=><strong key={c} className="pm-total">{amount(n/100,c)}</strong>)}</>}
    </section>
    {!!book.records.length&&<section className="pm-panel">
      <div className="pm-line"><h2>{t('模拟流水','Practice statement')}</h2>
        <a className="pm-link" download="EVE-DEMO.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(ledgerCsv(book))}><Download size={16}/> CSV</a></div>
      {book.records.map((r,i)=><div className="pm-row" key={i}><span>Q{r.period} · {r.id}<small>{labels[r.side]} × {r.units}</small></span>
        <b>{amount(r.cents/100,samples.find(b=>b.id===r.id).currency)}</b></div>)}
      <button className="pm-link" onClick={()=>{if(reset){setBook(emptyBook());confirm(false)}else confirm(true)}}>{reset?t('确认清空模拟记录','Confirm reset'):t('重置演练','Reset demo')}</button>
    </section>}
  </>
}

export default function Exchange(){
  const {t,tab,detail}=usePM()
  const [sector,setSector]=useState('all'), [query,setQuery]=useState(''), [currency,setCurrency]=useState('')
  const [sort,setSort]=useState('default')
  const bond=samples.find(b=>b.id===detail)
  if(bond)return <Instrument b={bond}/>
  if(tab==='portfolio')return <Portfolio/>
  const results=samples.filter(b=>(sector==='all'||sector===b.sector)&&(!currency||currency===b.currency)&&
    [b.cn,b.en,b.region,b.id,b.currency].join(' ').toLowerCase().includes(query.toLowerCase().trim()))
  if(sort==='rate')results.sort((a,b)=>b.bps-a.bps)
  if(sort==='term')results.sort((a,b)=>a.months-b.months)
  return <>
    <div className="pm-filter">
      <label className="pm-search"><Search size={16}/><input type="search" placeholder={t('名称、地区或代码','Name, region, code')} aria-label={t('查找项目','Search')} value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <select aria-label={t('币种','Currency')} value={currency} onChange={e=>setCurrency(e.target.value)}><option value="">{t('币种','FX')}</option>{samples.map(b=><option key={b.id}>{b.currency}</option>)}</select>
      <select aria-label={t('排序','Sort')} value={sort} onChange={e=>setSort(e.target.value)}><option value="default">{t('排序','Sort')}</option><option value="rate">{t('票息 ↓','Rate ↓')}</option><option value="term">{t('期限 ↑','Term ↑')}</option></select>
    </div>
    <div className="pm-cats">{[['all','全部','All'],['company','企业债','Corporate'],['property','房地产','Property']].map(([k,cn,en])=><button aria-pressed={sector===k} key={k} onClick={()=>setSector(k)}>{t(cn,en)}</button>)}<small>{results.length} {t('个示例','examples')}</small></div>
    <div className="pm-list">{results.map(b=><Card key={b.id} bond={b}/>)}</div>
    {!results.length&&<p className="pm-panel">{t('暂无符合条件的示例。','No matching examples.')}</p>}
  </>
}
