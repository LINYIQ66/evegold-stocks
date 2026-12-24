import React from 'react'
import '@/components/common/liquidGlass.css'
import { Link } from 'react-router-dom'
import { RefreshCw, ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight, Layers3, ReceiptText, ChevronDown } from 'lucide-react'
import { useLanguage } from '@/components/common/LanguageProvider'
import { assetUrl } from '@/lib/assetDesk'
import { walletCurrencies, currencySigns } from '@/lib/portfolio'
import CurrencyMark from './CurrencyMark'
import { Select, SelectTrigger, SelectContent, SelectItem } from '@/components/ui/select'

function CurrencyPicker({view, onCurrencyChange, disabled}){
  const {copy,ui}=useLanguage()
  const {currency,automatic,selected,canSelect}=view
  const unit=copy('计价货币','Display currency','Mata uang tampilan','Đồng tiền hiển thị','สกุลเงินที่แสดง')
  const auto=copy('自动','Automatic','Otomatis','Tự động','อัตโนมัติ')
  const name=code=>code==='USDT'?'Tether':ui.currency(code)
  const options=[...new Set([automatic,...walletCurrencies])]
  return <Select value={selected} onValueChange={onCurrencyChange} disabled={disabled}>
    <SelectTrigger className="eve-currency lg-glass" aria-label={unit+' · '+currency} title={unit}>
      <CurrencyMark code={currency} size={21}/>{currency}
    </SelectTrigger>
    <SelectContent className="eve-currency-list max-h-[min(62dvh,420px)]" align="end" sideOffset={6}>
      <div className="px-3 py-2 text-xs font-medium text-slate-500">{unit}</div>
      <SelectItem className="min-h-11" value="auto">{auto} · {automatic}</SelectItem>
      {options.map(code=><SelectItem className="min-h-11" key={code} value={code} disabled={!canSelect(code)} textValue={code+' '+name(code)}>
        <span className="flex items-center gap-2.5">
          <CurrencyMark code={code} size={23}/><b className="w-11">{code}</b>
          <span className="text-xs text-slate-600">{name(code)} · {currencySigns[code]}</span>
        </span>
      </SelectItem>)}
    </SelectContent>
  </Select>
}

const colors = ['#52f2c3','#ffcf74','#a59bff']
export default function EquityHeader({ fxAt, view, onCurrencyChange, user, value, total, money, updated, allocation, missing, count, loading, refresh, deposit, withdraw, approved }) {
  const {t, copy:label,locale} = useLanguage()
  const reason=()=>{
    switch(value.reason){
      case '借据未能加载，请刷新核对':return label(value.reason,'Loans unavailable. Refresh to check.','Pinjaman tidak tersedia. Muat ulang.','Không tải được khoản vay. Hãy tải lại.','โหลดเงินกู้ไม่ได้ โปรดรีเฟรช')
      case '存在处理中或资料不完整的借据，请核对':return label(value.reason,'Check pending or incomplete loans.','Periksa pinjaman tertunda atau tidak lengkap.','Kiểm tra khoản vay đang xử lý hoặc thiếu dữ liệu.','ตรวจสอบเงินกู้ที่รอดำเนินการหรือข้อมูลไม่ครบ')
      case '部分持仓缺少报价，暂不显示净资产':return label(value.reason,'Net equity unavailable due to missing prices.','Nilai bersih tidak tersedia karena harga belum lengkap.','Thiếu giá nên chưa thể tính tài sản ròng.','ยังแสดงสินทรัพย์สุทธิไม่ได้เนื่องจากราคาไม่ครบ')
      case '含历史借据，抵押记录待核对':return label(value.reason,'Check collateral on older loans.','Periksa agunan pinjaman lama.','Kiểm tra tài sản bảo đảm của khoản vay cũ.','ตรวจสอบหลักประกันเงินกู้เดิม')
      default:return label('缺少借款币种汇率','Missing loan exchange rate','Kurs pinjaman tidak tersedia','Thiếu tỷ giá khoản vay','ไม่มีอัตราแลกเปลี่ยนเงินกู้')+' · '+value.reason.split(' · ')[1]
    }
  }
  let offset=0
  const stops=allocation.map((row,i)=>{
    const from=offset
    offset+=row.value/total*100
    return colors[i]+' '+from+'% '+offset+'%'
  })
  return <>
    <section className="eve-equity lg-equity" aria-busy={loading}>
      <div className="eve-eyebrow">
        <h1>{label('账户净资产','Net equity')}</h1>
        <CurrencyPicker view={view} onCurrencyChange={onCurrencyChange} disabled={!user}/>
        <button className="eve-refresh" onClick={refresh} disabled={loading} aria-label={t('wallet.refresh')}><span>{updated}</span><RefreshCw size={16} className={loading?'animate-spin':''}/></button>
      </div>
      <div className="eve-net">
        <div>
          <strong aria-live="polite" aria-atomic="true">{money(value.net)}</strong>
          <div className="eve-totals">
            <div>{missing.length?label('已报价资产','Priced assets'):label('资产总额','Assets')}<b>{money(total)}</b></div>
            <div>{label('借贷负债','Debt')}<b>{money(value.debt)}</b></div>
          </div>
        </div>
        <div className="eve-ring" aria-label={t('wallet.active_assets')} style={{background:'conic-gradient('+[...stops,'#ffffff30 0%'].join(',')+')'}}>
          <div><b>{user?count:'—'}</b>{label('持仓','Assets')}</div>
        </div>
      </div>
      {user&&!loading&&!fxAt&&<p className="eve-fx-note">{label('一小时内暂无有效汇率，跨币种估值暂停','No valid FX rate within the past hour. Currency conversion paused.','Tidak ada kurs valid dalam satu jam terakhir. Konversi dijeda.','Chưa có tỷ giá hợp lệ trong giờ qua. Tạm dừng quy đổi.','ไม่มีอัตราแลกเปลี่ยนที่ใช้ได้ในชั่วโมงที่ผ่านมา หยุดการแปลงสกุลเงินชั่วคราว')}</p>}
      {fxAt&&<p className="eve-fx-note">{label('汇率更新','FX updated','Pembaruan kurs','Cập nhật tỷ giá','อัปเดตอัตราแลกเปลี่ยน')} · <time dateTime={new Date(fxAt).toISOString()}>{new Date(fxAt).toLocaleString(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Singapore'})} SGT</time></p>}
      {(view.currency==='CNH'||view.positions.some(row=>row.key==='cnh'))&&<p className="eve-fx-note">{label('人民币按 CNY 参考汇率计价','Renminbi uses the CNY reference rate','Renminbi memakai kurs acuan CNY','Nhân dân tệ dùng tỷ giá tham chiếu CNY','เงินหยวนใช้อัตราอ้างอิง CNY')}</p>}
      {user&&value.reason&&<p role="status">{reason()}</p>}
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
    <div className="eve-actions lg-actions">
      <button onClick={deposit} disabled={!approved||loading}><span><ArrowDownToLine/></span>{t('wallet.deposit')}</button>
      <button onClick={withdraw} disabled={!approved||loading}><span><ArrowUpFromLine/></span>{label('提款','Withdraw','Tarik','Rút tiền','ถอนเงิน')}</button>
      <Link to="/Trading"><span><ArrowLeftRight/></span>{label('交易','Trade')}</Link>
      <Link to="/Staking"><span><Layers3/></span>{label('质押','Stake')}</Link>
      <Link to="/DailyStatement"><span><ReceiptText/></span>{label('账单','Statement')}</Link>
    </div>
    {user&&!approved&&<Link className="block text-center text-xs mb-4 text-teal-800 underline" to="/Account">{t('wallet.kyc_required_tooltip')} ↗</Link>}
  </>
}