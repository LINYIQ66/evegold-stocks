import React, { useState } from 'react'
import { useLanguage } from '@/components/common/LanguageProvider'
import { useWithdrawCopy } from '@/components/withdraw/withdrawCopy'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cashText } from '@/lib/cashText'
import { requiredChecks } from '@/lib/withdrawRules'
import WithdrawalDetails from './WithdrawalDetails'
import WithdrawalChecklist from './WithdrawalChecklist'
import WithdrawalActions from './WithdrawalActions'

export default function WithdrawalReview({ request, account, onSubmit, busy, result }) {
  const { copy } = useLanguage()
  const w = useWithdrawCopy()
  const [checks, setChecks] = useState({})
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const paying = request.status === 'processing'
  const open = paying || request.status === 'pending'
  const old = open && !request.funds_held

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-desk-navy p-4 text-primary-foreground">
        <p className="break-all text-sm opacity-80">{request.user_email}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums">{cashText(request.amount)} <span className="text-base text-desk-gold">{request.asset}</span></p>
        <p className="mt-1 text-sm">{old ? copy('旧版申请 · 资金未冻结', 'Older request · funds not frozen') : w(request.status)}</p>
      </div>

      <WithdrawalDetails request={request} account={account} />

      {old && <p className="rounded-xl bg-desk-gold/15 p-3 text-sm text-desk-navy">{copy('此申请未冻结资金，资料也可能不完整。请驳回，并请客户重新提交。', 'Funds were not frozen and details may be incomplete. Decline it and ask the customer to resubmit.')}</p>}
      {request.status === 'pending' && !old && <WithdrawalChecklist asset={request.asset} checks={checks} setChecks={setChecks} />}
      {paying && !old && (
        <div>
          <label htmlFor="payout-reference" className="mb-1.5 block text-sm font-medium text-desk-navy">{request.asset === 'USDT' ? copy('链上交易哈希', 'Transaction hash') : copy('银行流水号', 'Bank reference')}</label>
          <Input id="payout-reference" className="h-11" value={reference} maxLength={200} onChange={event => setReference(event.target.value)} />
          <p className="mt-1 text-xs text-muted-foreground">{copy('款项实际汇出后再填写。确认后，冻结资金正式扣除并记账。', 'Enter this only after the money has been sent. Confirming deducts the frozen funds and posts the ledger entry.')}</p>
        </div>
      )}
      {open && (
        <div>
          <label htmlFor="withdraw-notes" className="mb-1.5 block text-sm font-medium text-desk-navy">{copy('备注（客户可见，驳回时必填）', 'Note (visible to the customer, required to decline)')}</label>
          <Textarea id="withdraw-notes" value={notes} maxLength={1500} onChange={event => setNotes(event.target.value)} />
        </div>
      )}
      {result?.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {open && (
        <WithdrawalActions busy={busy} locked={result?.review} paying={paying} showApprove={!old}
          canReject={!!notes.trim()} canApprove={paying ? !!reference.trim() : requiredChecks(request.asset).every(key => checks[key])}
          onReject={() => onSubmit('rejected', notes, {})}
          onApprove={() => paying ? onSubmit('approved', notes, { payoutReference: reference }) : onSubmit('processing', notes, { checks })} />
      )}
    </div>
  )
}