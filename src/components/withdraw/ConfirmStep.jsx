import React from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { useLanguage } from '@/components/common/LanguageProvider'
import { cashText } from '@/lib/cashText'
import { destinationFields } from '@/lib/withdrawRules'
import { useWithdrawCopy } from './withdrawCopy'

export default function ConfirmStep({ form, agreed, setAgreed }) {
  const w = useWithdrawCopy()
  const { language } = useLanguage()
  const symbol = form.asset.toUpperCase()
  const crypto = form.asset === 'usdt'
  const rows = destinationFields(form.asset).map(key => [w(key === 'accountNumber' && form.asset === 'cnh' ? 'cardNumber' : key), form.clean[key]])
  if (crypto) rows.unshift([w('network'), form.method.replace('usdt_', '').toUpperCase()])
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-desk-navy p-5 text-primary-foreground">
        <p className="text-sm opacity-80">{w('payout')}</p>
        <p className="mt-1 break-all text-3xl font-semibold tabular-nums">{cashText(form.value)} <span className="text-lg text-desk-gold">{symbol}</span></p>
        <p className="mt-3 flex justify-between border-t border-primary-foreground/15 pt-3 text-sm"><span className="opacity-80">{w('fee')}</span><b className="tabular-nums">0.00 {symbol}</b></p>
      </div>
      <dl className="divide-y rounded-2xl border px-4 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-3">
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className="break-all text-right font-medium text-desk-navy">{value}</dd>
          </div>
        ))}
      </dl>
      {form.asset === 'cnh' && (
        <div className="grid grid-cols-2 gap-3">
          {[['front', 'idFront'], ['back', 'idBack']].map(([side, label]) => <img key={side} src={form.photos[side].url} alt={w(label)} className="aspect-[1.58] w-full rounded-xl border object-cover" />)}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{crypto ? w('networkNote') : w('bankFee')} {w('holdNote')}</p>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-desk-navy">
        <Checkbox checked={agreed} onCheckedChange={value => setAgreed(value === true)} className="mt-0.5 h-5 w-5" />{w('agree')}
      </label>
      {form.status.error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{(language === 'zh' && form.status.message) || w(form.status.error)}</p>}
    </div>
  )
}