import {fxKeys,swapFeeRate} from '../../../base44/shared/forex.js'
import { useLanguage, useUi } from '@/components/common/LanguageProvider';
import {tradeAmount} from '@/lib/assetDesk'
import React from "react";

export default function SwapQuoteDetails({ calculation, fromAsset, toAsset, quote, quoteUnavailable }) {
  const ui = useUi();
  const fromPrice = quote?.prices?.[fromAsset.toLowerCase()];
  const toPrice = quote?.prices?.[toAsset.toLowerCase()];
  const rate = fromPrice > 0 && toPrice > 0 ? fromPrice / toPrice : null;
  const bothCash=[fromAsset,toAsset].every(code=>['USD','USDT'].includes(code)||fxKeys.includes(code.toLowerCase()))
  const needsFx=[fromAsset,toAsset].some(code=>fxKeys.includes(code.toLowerCase()))
  const scale=bothCash&&needsFx?10000:['LAK','VND','IDR'].includes(fromAsset)?1000:1
  const label = code => code.startsWith('CRYPTO_') ? code.slice(7) : code;
  const {locale,copy}=useLanguage()
  const stamp = quote?.forexUpdatedAt;
  const time = stamp && !Number.isNaN(Date.parse(stamp)) ? new Date(stamp).toLocaleString(locale, { timeZone: 'Asia/Singapore', hour12: false }) : null;
  const feeRate = calculation?.feeRate ?? swapFeeRate(fromAsset,toAsset);
  return <div className="rounded-lg border bg-slate-50 p-4 space-y-3" aria-live="polite">
    <div className="flex flex-wrap justify-between gap-1 text-sm"><span className="text-slate-600">{ui("兑换汇率（费前）")}</span><span className="font-semibold text-slate-900">{rate && !quoteUnavailable ? `${scale.toLocaleString(locale)} ${label(fromAsset)} = ${tradeAmount(rate * scale,toAsset)} ${label(toAsset)}` : ui("报价暂不可用")}</span></div>
    {needsFx&&<p className="text-xs text-slate-500">{!rate||!time||quoteUnavailable ? ui("当前无法取得有效报价，请稍后重试。") : copy('汇率更新','FX updated','Pembaruan kurs','Cập nhật tỷ giá','อัปเดตอัตราแลกเปลี่ยน')+' · '+time+' SGT'}</p>}
    <div className="flex justify-between gap-2 text-sm"><span className="text-slate-600">{ui("手续费 (")}{(feeRate * 100).toFixed(1)}%)</span><span className="text-red-600 font-medium">{calculation ? `-${tradeAmount(calculation.fee,toAsset)} ${label(toAsset)}` : '—'}</span></div>
    <div className="flex justify-between gap-2 text-sm border-t pt-2"><span className="text-slate-600">{ui("预计到账（扣费后）")}</span><strong>{calculation ? `${tradeAmount(calculation.netAmount,toAsset)} ${label(toAsset)}` : '—'}</strong></div>
    <p className="text-xs text-slate-500">{ui("提交时按最新汇率和费率结算。")}</p>
  </div>;
}