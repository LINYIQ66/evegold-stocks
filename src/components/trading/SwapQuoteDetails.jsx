import {fxKeys,spreadBase,swapQuote} from '../../../base44/shared/forex.js'
import { useLanguage, useUi } from '@/components/common/LanguageProvider';
import {tradeAmount} from '@/lib/assetDesk'
import React from "react";

export default function SwapQuoteDetails({ calculation, fromAsset, toAsset, quote, quoteUnavailable }) {
  const ui = useUi();
  const fromPrice = quote?.prices?.[fromAsset.toLowerCase()];
  const toPrice = quote?.prices?.[toAsset.toLowerCase()];
  const pricing=swapQuote(fromAsset,toAsset,fromPrice,toPrice)
  const rate=pricing?.rate
  const base=spreadBase(fromAsset,toAsset)?.toUpperCase()
  const counter=base===fromAsset?toAsset:fromAsset
  const bothCash=[fromAsset,toAsset].every(code=>['USD','USDT'].includes(code)||fxKeys.includes(code.toLowerCase()))
  const needsFx=[fromAsset,toAsset].some(code=>fxKeys.includes(code.toLowerCase()))
  const scale=bothCash&&needsFx?10000:['LAK','VND','IDR'].includes(fromAsset)?1000:1
  const {locale,copy}=useLanguage()
  const stamp = quote?.forexUpdatedAt;
  const time = stamp && !Number.isNaN(Date.parse(stamp)) ? new Date(stamp).toLocaleString(locale, { timeZone: 'Asia/Singapore', hour12: false }) : null;
  const feeRate=pricing?.feeRate??0.005
  const lot=bothCash&&needsFx?10000:1
  const unit=code=>code.startsWith('CRYPTO_')?code.slice(7):code
  const sidePrice=n=>rate&&!quoteUnavailable?tradeAmount(n*lot,counter)+' '+unit(counter):'—'
  return <div className="rounded-lg border bg-slate-50 p-4 space-y-3" aria-live="polite">
    {base?<div className="space-y-2">
      <div className="text-xs text-slate-600">{lot.toLocaleString(locale)} {unit(base)}</div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className={'rounded-lg bg-emerald-50 p-2 text-emerald-800 '+(fromAsset!==base?'ring-1 ring-emerald-600':'')}>{ui("买入价")}<strong className="block break-words">{sidePrice(pricing?.ask)}</strong></div>
        <div className={'rounded-lg bg-red-50 p-2 text-red-800 '+(fromAsset===base?'ring-1 ring-red-500':'')}>{ui("卖出价")}<strong className="block break-words">{sidePrice(pricing?.bid)}</strong></div>
      </div>
    </div>:<div className="flex flex-wrap justify-between gap-1 text-sm"><span className="text-slate-600">{ui("兑换汇率（费前）")}</span><span className="font-semibold text-slate-900">{rate && !quoteUnavailable ? `${scale.toLocaleString(locale)} ${unit(fromAsset)} = ${tradeAmount(rate * scale,toAsset)} ${unit(toAsset)}` : ui("报价暂不可用")}</span></div>}
    {[fromAsset,toAsset].includes('CNH')&&<p className="text-xs text-slate-500">{copy('人民币按 CNY 参考汇率计价','Renminbi uses the CNY reference rate','Renminbi memakai kurs acuan CNY','Nhân dân tệ dùng tỷ giá tham chiếu CNY','เงินหยวนใช้อัตราแลกเปลี่ยนอ้างอิง CNY')}</p>}
    {needsFx&&<p className="text-xs text-slate-500">{!rate||!time||quoteUnavailable ? ui("当前无法取得有效报价，请稍后重试。") : copy('汇率更新','FX updated','Pembaruan kurs','Cập nhật tỷ giá','อัปเดตอัตราแลกเปลี่ยน')+' · '+time+' SGT'}</p>}
    {!base&&<div className="flex justify-between gap-2 text-sm"><span className="text-slate-600">{ui("手续费 (")}{(feeRate * 100).toFixed(1)}%)</span><span className="text-red-600 font-medium">{calculation ? `-${tradeAmount(calculation.fee,toAsset)} ${unit(toAsset)}` : '—'}</span></div>}
    <div className="flex justify-between gap-2 text-sm border-t pt-2"><span className="text-slate-600">{base?ui("预计到账"):ui("预计到账（扣费后）")}</span><strong>{calculation ? `${tradeAmount(calculation.netAmount,toAsset)} ${unit(toAsset)}` : '—'}</strong></div>
    <p className="text-xs text-slate-500">{base?ui("提交时重新报价，实收可能变化。"):ui("提交时按最新汇率和费率结算。")}</p>
  </div>;
}