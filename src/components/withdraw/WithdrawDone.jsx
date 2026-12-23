import React from 'react'
import { CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cashText } from '@/lib/cashText'
import { useWithdrawCopy } from './withdrawCopy'

export default function WithdrawDone({ form, onClose }) {
  const w = useWithdrawCopy()
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center px-6 pb-8 pt-6 text-center">
      <CheckCircle2 className="h-14 w-14 text-desk-gold" />
      <h3 className="mt-4 text-xl font-semibold text-desk-navy">{w('doneTitle')}</h3>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-desk-navy">{cashText(form.value)} {form.asset.toUpperCase()}</p>
      <p className="mt-3 max-w-xs text-sm text-muted-foreground">{w('doneText')}</p>
      <p className="mt-4 break-all text-xs text-muted-foreground">{w('reference')} · {form.status.reference}</p>
      <Button className="mt-6 h-12 w-full bg-desk-navy text-base text-primary-foreground hover:bg-desk-navy/90" onClick={onClose}>{w('done')}</Button>
    </div>
  )
}