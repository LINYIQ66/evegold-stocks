import React from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, ArrowDownToLine, ArrowLeftRight, Layers3, ReceiptText, ChevronDown } from 'lucide-react'
import { useLanguage } from '@/components/common/LanguageProvider'
import { assetUrl } from '@/lib/assetDesk'

const colors = ['#52f2c3','#ffcf74','#a59bff']
export default function EquityHeader({ user, value, total, money, updated, allocation, missing, count, loading, refresh, deposit, approved }) {
  const {t, language} = useLanguage()
  const label = (cn,en)=>language==='zh'?cn:en
  let offset=0
  const stops=allocation.map((row,i)=>{
    const from=offset
    offset+=row.value/total*100
    return colors[i]+' '+from+'% '+offset+'%'
  })
  return <>
    <section className="eve-equity" aria-busy={loading}>
      <div className="eve-eyebrow">
        <h1>{label('账户净资产','Net equity')} <span>USD</span></h1>
        <button onClick={refresh} disabled={loading} aria-label={t('wallet.refresh')}>{updated}<RefreshCw size={15} className={loading?'animate-spin':''}/></button>
      </div>
      <div className="eve-net">
        <div>
          <strong>{money(value.net)}</strong>
          <div className="eve-totals">
            <div>{missing.length?label('已报价资产','Priced assets'):label('资产总额','Assets')}<b>{money(total)}</b></div>
            <div>{label('借贷负债','Debt')}<b>{money(value.debt)}</b></div>
          </div>
        </div>
        <div className="eve-ring" aria-label={t('wallet.active_assets')} style={{background:'conic-gradient('+[...stops,'#ffffff30 0%'].join(',')+')'}}>
          <div><b>{user?count:'—'}</b>{label('持仓','Assets')}</div>
        </div>
      </div>
      {user&&value.reason&&<p role="status">{value.reason}</p>}
      {!!missing.length && <p role="status">{label('缺少报价，未计入估值及占比','Excluded, no price')}　{missing.map(row=>row.symbol).join(' · ')}</p>}
      <details>
        <summary>
          {allocation.map((row,i)=><span key={row.key}><i style={{background:colors[i]}}/>{row.symbol} {(row.value/total*100).toFixed(1)}%</span>)}
          {!allocation.length && label('净资产明细','Equity details')}<ChevronDown size={16}/>
        </summary>
        <div className="eve-breakdown">
          {label('未还本金','Principal')} <b>{money(value.principal)}</b> · {label('应付利息','Interest')} <b>{money(value.interest)}</b>
          <p>{label('净资产 = 资产总额 − 未还本金 − 应付利息。抵押物仍计入资产，USDT 按 1 USD 折算。','Equity = assets including collateral less principal and interest. USDT is valued at USD 1.')}</p>
          <Link to="/Lending">{label('查看借据','Loans')} ↗</Link>
          {!!allocation.length && <p>{label('已报价资产市值占比前三项','Largest priced holdings')}　{allocation.map(row=><Link key={row.key} to={assetUrl(row.key)}>{row.symbol} ↗ </Link>)}</p>}
        </div>
      </details>
    </section>
    <div className="eve-actions">
      <button onClick={deposit} disabled={!approved||loading}><span><ArrowDownToLine/></span>{t('wallet.deposit')}</button>
      <Link to="/Trading"><span><ArrowLeftRight/></span>{label('交易','Trade')}</Link>
      <Link to="/Staking"><span><Layers3/></span>{label('质押','Stake')}</Link>
      <Link to="/DailyStatement"><span><ReceiptText/></span>{label('账单','Statement')}</Link>
    </div>
    {user&&!approved&&<Link className="block text-center text-xs mb-4 text-teal-800 underline" to="/Account">{t('wallet.kyc_required_tooltip')} ↗</Link>}
  </>
}
