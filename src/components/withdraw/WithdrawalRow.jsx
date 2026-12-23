import React, { useState } from 'react'
import { ArrowUpFromLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useLanguage } from '@/components/common/LanguageProvider'
import { walletOperation } from '@/lib/walletOperation'
import { cashText } from '@/lib/cashText'
import { useWithdrawCopy } from './withdrawCopy'

const tones = {
  pending: 'bg-yellow-100 text-yellow-800', processing: 'bg-blue-100 text-blue-800', approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800', cancelled: 'bg-muted text-muted-foreground', processing_review: 'bg-orange-100 text-orange-800'
}

export default function WithdrawalRow({ request, onChanged }) {
  const w = useWithdrawCopy()
  const { ui, language } = useLanguage()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const details = request.user_destination_details || {}
  const target = details.accountNumber || details.walletAddress || ''
  // Older requests were never frozen, so only the plain status is shown for them.
  const status = request.status === 'pending' && !request.funds_held ? ui.status('pending') : w(request.status)

  const cancel = async () => {
    setBusy(true)
    setError('')
    try {
      await walletOperation('cancelWithdraw', { id: request.id })
      setAsking(false)
    } catch (failure) {
      setError(language === 'zh' && failure.review === false ? failure.message : w('unsure'))
    }
    setBusy(false)
    onChanged()
  }

  return (
    <div className="rounded-xl border p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-desk-silver text-desk-navy"><ArrowUpFromLine className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex justify-between gap-3 font-semibold text-desk-navy"><span>{w('title')}</span><span className="tabular-nums">−{cashText(request.amount)} {request.asset}</span></div>
          <p className="mt-0.5 text-xs text-muted-foreground">{ui.date(request.created_date)}{target && ' · ····' + target.slice(-4)}</p>
          <span className={`mt-2 inline-block rounded-full px-2.5 py-1 text-xs font-medium ${tones[request.status]}`}>{status}</span>
          {request.payout_reference && <p className="mt-2 break-all text-xs text-muted-foreground">{w('payoutRef')} · {request.payout_reference}</p>}
          {request.admin_notes && <p className="mt-2 break-words text-xs text-muted-foreground">{w('reason')} · {request.admin_notes}</p>}
          {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
        </div>
      </div>
      {request.status === 'pending' && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          {asking && <span className="text-xs text-desk-navy">{w('cancelConfirm')}</span>}
          {asking && <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAsking(false)}>{w('back')}</Button>}
          <Button variant={asking ? 'destructive' : 'outline'} size="sm" disabled={busy} onClick={asking ? cancel : () => setAsking(true)}>{w('cancel')}</Button>
        </div>
      )}
    </div>
  )
}