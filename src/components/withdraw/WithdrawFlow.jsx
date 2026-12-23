import React, { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWithdrawForm } from './useWithdrawForm'
import { useWithdrawCopy } from './withdrawCopy'
import WithdrawSteps from './WithdrawSteps'
import AmountStep from './AmountStep'
import DestinationStep from './DestinationStep'
import ConfirmStep from './ConfirmStep'
import WithdrawDone from './WithdrawDone'

export default function WithdrawFlow({ user, onClose, onDone, onBusy }) {
  const w = useWithdrawCopy()
  const form = useWithdrawForm(user, onDone)
  const [step, setStep] = useState(0)
  const [agreed, setAgreed] = useState(false)
  const [checked, setChecked] = useState(false)
  const body = useRef(null)
  const { busy, review, reference } = form.status

  useEffect(() => { onBusy(busy) }, [busy, onBusy])
  useEffect(() => { body.current?.scrollTo(0, 0) }, [step])

  if (reference) return <WithdrawDone form={form} onClose={onClose} />

  const go = next => { setStep(next); setAgreed(false) }
  const advance = () => {
    if (step === 1 && !form.detailsReady) return setChecked(true) // Show what still needs correcting.
    if (step === 2) return form.submit()
    go(step + 1)
  }
  const blocked = busy || review || (step === 0 && !form.amountReady) || (step === 2 && !agreed)

  return (
    <>
      <WithdrawSteps step={step} />
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {step === 0 && <AmountStep form={form} />}
        {step === 1 && <DestinationStep form={form} showErrors={checked} />}
        {step === 2 && <ConfirmStep form={form} agreed={agreed} setAgreed={setAgreed} />}
      </div>
      <div className="flex gap-3 border-t bg-background px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        {step > 0 && <Button type="button" variant="outline" className="h-12 px-6" disabled={busy || review} onClick={() => go(step - 1)}>{w('back')}</Button>}
        <Button type="button" className="h-12 flex-1 bg-desk-navy text-base text-primary-foreground hover:bg-desk-navy/90" disabled={blocked} onClick={advance}>
          {busy && <Loader2 className="animate-spin" />}
          {busy ? w('submitting') : step === 2 ? w('submit') : w('next')}
        </Button>
      </div>
    </>
  )
}