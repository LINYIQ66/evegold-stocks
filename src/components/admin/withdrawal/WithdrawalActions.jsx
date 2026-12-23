import React from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useLanguage } from '@/components/common/LanguageProvider'

export default function WithdrawalActions({ busy, locked, paying, showApprove, canReject, canApprove, onReject, onApprove }) {
  const { copy } = useLanguage()
  return (
    <div className="flex gap-3">
      <Button variant="outline" className="h-11 flex-1 border-destructive text-destructive hover:text-destructive" disabled={busy || locked || !canReject} onClick={onReject}>
        {paying ? copy('打款失败，退回客户', 'Payout failed, return funds') : copy('驳回', 'Decline')}
      </Button>
      {showApprove && (
        <Button className="h-11 flex-1 bg-desk-navy text-primary-foreground hover:bg-desk-navy/90" disabled={busy || locked || !canApprove} onClick={onApprove}>
          {busy && <Loader2 className="animate-spin" />}
          {paying ? copy('确认已打款', 'Confirm paid') : copy('审核通过，准备打款', 'Approve for payout')}
        </Button>
      )}
    </div>
  )
}