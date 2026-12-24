import React,{useState} from 'react'
import {plans,stakeKey,annual} from '../../../base44/shared/staking.js'
import {useLanguage} from '@/components/common/LanguageProvider'
import SlideConfirm from '@/components/common/SlideConfirm'
import {Calculator} from 'lucide-react'

export const unit=(n,locale)=>Number.isFinite(n)?n.toLocaleString(locale,{maximumFractionDigits:8}):'—'
export const usd=(n,locale)=>Number.isFinite(n)?n.toLocaleString(locale,{style:'currency',currency:'USD',currencyDisplay:'narrowSymbol'}):'—'
export function AssetBadge({asset}){
  return <span className={'st-icon st-'+asset} aria-hidden="true">{{GOLD:'Au',SILVER:'Ag',PLATINUM:'Pt',PALLADIUM:'Pd',BTC:'₿',ETH:'Ξ',USDT:'₮'}[asset]||asset}</span>
}
export default function StakeForm({user,prices,busy,submit}){
  const {copy:c,locale,ui}=useLanguage()
  const [asset,choose]=useState('GOLD'),[text,set]=useState(''),[days,period]=useState(30)
  const balance=user?.wallet_balances?.[stakeKey(asset)]??0
  const qty=Number(text),apr=plans[asset],price=prices[stakeKey(asset)]
  const valid=qty>0&&Number.isFinite(qty)&&Number(qty.toFixed(8))===qty&&qty<=balance
  const name={GOLD:ui("Gold"),SILVER:ui("Silver"),PLATINUM:ui("Platinum"),PALLADIUM:ui("Palladium")}
  const label=c('质押数量','Amount','Jumlah','Số lượng','จำนวน')
  const summary=label+' · '+unit(qty,locale)+' '+asset+' · '+apr+'% APR'
  const select=q=>{
    const n=balance*q/100
    const rounded=Number(n.toFixed(8))
    set((rounded>balance?Math.floor(balance*1e8)/1e8:rounded).toFixed(8).replace(/\.?0+$/,'')||'0')
  }
  return <section className="st-panel">
    <h2>{c('新增质押','New stake','Staking baru','Tạo khoản mới','เริ่มวางสินทรัพย์')}</h2>
    <div className="st-choices">{Object.entries(plans).map(([code,rate])=>
      <button key={code} type="button" disabled={busy} aria-pressed={code===asset} onClick={()=>{choose(code);set('')}}>
        <AssetBadge asset={code}/><b>{name[code]||code}</b><small>{rate}%</small>
      </button>)}</div>
    <div className="st-line"><label htmlFor="stakeQty">{label}</label><span>{c('可用','Available','Tersedia','Khả dụng','ใช้ได้')} {unit(balance,locale)} {asset}</span></div>
    <div className="st-input"><input id="stakeQty" disabled={busy} placeholder="0.00" inputMode="decimal" value={text}
      onChange={e=>{const s=e.target.value.replace(',','.');if(/^\d{0,12}(\.\d{0,8})?$/.test(s))set(s)}}/><b>{asset}</b></div>
    <div className="st-pcts">{[25,50,75,100].map(q=><button disabled={busy||!balance} key={q} onClick={()=>select(q)}>{q}%</button>)}</div>
    {qty>balance&&<p role="alert">{c('可用余额不足','Insufficient balance','Saldo kurang','Không đủ số dư','ยอดไม่พอ')}</p>}
    {!price&&<p role="status">{c('暂缺报价，请刷新','Refresh for a quote','Muat ulang harga','Tải lại giá','รีเฟรชราคา')}</p>}
    <div className="st-calc">
      <div className="st-line"><strong><Calculator size={16}/> {c('收益试算','Estimate','Estimasi','Ước tính','ประมาณการ')}</strong><b>{apr}% APR</b></div>
      <div className="st-pcts">{[1,30,90,365].map(d=><button aria-pressed={days===d} key={d} onClick={()=>period(d)}>{d} {c('天','d','hr','ngày','วัน')}</button>)}</div>
      <b aria-live="polite">{qty>0?unit(annual(qty,apr)*days/365,locale):'—'} {asset}</b>
      <p>{c('按实际时长以 365 天单利估算。试算天数不影响解押，解押时以原资产结算。','Simple interest, actual time / 365. The estimate does not lock a term. Paid in kind on release.','Bunga sederhana, waktu aktual / 365. Tanpa tenor tetap. Dibayar dengan aset asal.','Lãi đơn theo thời gian thực / 365. Không ấn định kỳ hạn. Nhận cùng tài sản khi rút.','ดอกเบี้ยแบบไม่ทบต้นตามเวลาจริง / 365 ไม่กำหนดระยะเวลา รับคืนเป็นสินทรัพย์เดิม')}</p>
    </div>
    <SlideConfirm label={c('确认质押','Confirm stake','Konfirmasi staking','Xác nhận staking','ยืนยันการวาง')} summary={valid?summary:''} disabled={busy||!valid||!price}
      onConfirm={async()=>{if(await submit('stake',{asset,units:qty,version:user.updated_date},summary))set('')}}/>
  </section>
}