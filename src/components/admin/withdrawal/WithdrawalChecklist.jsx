import React from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { useLanguage } from '@/components/common/LanguageProvider'
import { requiredChecks } from '@/lib/withdrawRules'

const labels = {
  name: ['姓名：身份证、银行卡户名、认证姓名为同一人', 'Name: ID card, card holder and verified name are the same person'],
  idCard: ['身份证：号码与照片一致，正反面清晰且在有效期内', 'ID card: number matches the photo, both sides clear and unexpired'],
  bankCard: ['银行卡：卡号、开户行与支行已核验', 'Bank card: number, bank and branch verified'],
  phone: ['手机号：与银行预留手机号一致', 'Mobile: matches the number registered with the bank'],
  beneficiary: ['收款资料已核对，且属于客户本人', 'Payee details checked and belong to the customer']
}

export default function WithdrawalChecklist({ asset, checks, setChecks }) {
  const { copy } = useLanguage()
  return (
    <fieldset className="rounded-2xl border p-4">
      <legend className="px-1 text-sm font-semibold text-desk-navy">{asset === 'CNH' ? copy('银联四要素核验', 'UnionPay four-element check') : copy('收款核验', 'Payee check')}</legend>
      {requiredChecks(asset).map(key => (
        <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-desk-navy">
          <Checkbox className="h-5 w-5" checked={!!checks[key]} onCheckedChange={value => setChecks(current => ({ ...current, [key]: value === true }))} />
          {copy(...labels[key])}
        </label>
      ))}
    </fieldset>
  )
}