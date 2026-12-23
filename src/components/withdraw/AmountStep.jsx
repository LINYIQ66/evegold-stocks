import React from 'react'
import { ShieldCheck } from 'lucide-react'
import CurrencyMark from '@/components/wallet/CurrencyMark'
import { cashText } from '@/lib/cashText'
import { useWithdrawCopy } from './withdrawCopy'

export default function AmountStep({ form }) {
  const w = useWithdrawCopy()
  const type = event => {
    const text = event.target.value.replace(/,/g, '')
    if (/^\d*\.?\d*$/.test(text)) form.setAmount(text)
  }
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-desk-navy">{w('currency')}</legend>
        <div className="flex flex-wrap gap-2">
          {form.assets.map(key => (
            <button key={key} type="button" aria-pressed={key === form.asset} onClick={() => form.chooseAsset(key)}
              className={`flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors ${key === form.asset ? 'border-desk-navy bg-desk-navy text-primary-foreground' : 'border-border text-desk-navy hover:bg-desk-silver/50'}`}>
              <CurrencyMark code={key.toUpperCase()} size={20} />{key.toUpperCase()}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <div className="rounded-2xl bg-desk-silver/50 p-4">
          <label htmlFor="withdraw-amount" className="text-sm font-medium text-desk-navy">{w('payout')}</label>
          <div className="mt-2 flex items-center gap-3">
            <input id="withdraw-amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={form.amount} onChange={type}
              aria-invalid={!!form.amountError} aria-describedby="withdraw-amount-note"
              className="w-full min-w-0 bg-transparent text-3xl font-semibold tabular-nums text-desk-navy outline-none placeholder:text-muted-foreground/50" />
            <span className="font-semibold text-desk-navy">{form.asset.toUpperCase()}</span>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-desk-navy/10 pt-1 text-sm">
            <span className="text-muted-foreground">{w('available')} <b className="tabular-nums text-desk-navy">{cashText(form.balance)}</b></span>
            <button type="button" disabled={!form.balance} onClick={() => form.setAmount(form.balance.toFixed(2))}
              className="min-h-11 px-2 font-semibold text-desk-navy underline decoration-desk-gold decoration-2 underline-offset-4 disabled:opacity-40">{w('all')}</button>
          </div>
        </div>
        <p id="withdraw-amount-note" role="alert" className="mt-1.5 min-h-5 text-sm text-destructive">{form.amountError && w(form.amountError)}</p>
      </div>

      <p className="flex gap-2 text-sm text-muted-foreground"><ShieldCheck className="h-5 w-5 shrink-0 text-desk-gold" />{w('holdNote')}</p>
    </div>
  )
}