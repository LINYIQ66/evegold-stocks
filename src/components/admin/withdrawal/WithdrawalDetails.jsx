import React from 'react'
import { useLanguage } from '@/components/common/LanguageProvider'
import { useWithdrawCopy } from '@/components/withdraw/withdrawCopy'
import { destinationFields } from '@/lib/withdrawRules'
import CopyValue from './CopyValue'
import SecurePhoto from './SecurePhoto'

export default function WithdrawalDetails({ request, account }) {
  const { copy, ui } = useLanguage()
  const w = useWithdrawCopy()
  const asset = request.asset.toLowerCase()
  const card = asset === 'cnh'
  const details = request.user_destination_details || {}
  const missing = copy('未提供', 'Not provided')
  const rows = [
    [copy('认证姓名', 'Verified name'), account?.kyc_full_name || account?.full_name],
    ...(asset === 'usdt' ? [[w('network'), request.method.replace('usdt_', '').toUpperCase()]] : []),
    ...destinationFields(asset).map(key => [w(card && key === 'accountNumber' ? 'cardNumber' : key), details[key]]),
    [w('reference'), request.id],
    [copy('提交时间', 'Submitted'), ui.date(request.created_date)]
  ]
  return (
    <>
      <dl className="divide-y rounded-2xl border px-4 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-medium text-desk-navy">{value ? <CopyValue value={value} /> : missing}</dd>
          </div>
        ))}
      </dl>
      {card && details.accountNumber && !details.accountNumber.startsWith('62') && (
        <p className="rounded-xl bg-desk-gold/15 p-3 text-sm text-desk-navy">{copy('卡号不是 62 开头，请确认该卡支持银联人民币入账。', 'The card does not start with 62. Confirm it accepts UnionPay renminbi credits.')}</p>
      )}
      {card && (
        <div className="grid grid-cols-2 gap-3">
          <SecurePhoto uri={request.id_front_uri} label={w('idFront')} missingText={missing} />
          <SecurePhoto uri={request.id_back_uri} label={w('idBack')} missingText={missing} />
        </div>
      )}
    </>
  )
}