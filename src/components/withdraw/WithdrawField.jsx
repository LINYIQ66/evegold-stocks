import React, { useState } from 'react'
import { Input } from '@/components/ui/input'
import { useWithdrawCopy } from './withdrawCopy'

const hints = { beneficiaryName: 'hintName', bankName: 'hintBank', branch: 'hintBranch' }
const digits = new Set(['phone', 'accountNumber'])

export default function WithdrawField({ name, form, card, showErrors }) {
  const w = useWithdrawCopy()
  const [left, setLeft] = useState(false)
  const id = 'withdraw-' + name
  const cardNumber = card && name === 'accountNumber'
  const text = form.details[name] || ''
  const invalid = form.errors.includes(name) && (showErrors || (left && !!text))
  const message = cardNumber ? 'badCard' : name === 'idNumber' ? 'badId' : name === 'walletAddress' ? 'badAddress' : 'badField'
  const change = event => {
    const value = event.target.value
    form.setDetail(name, cardNumber ? value.replace(/\D/g, '').slice(0, 19).replace(/(.{4})(?=.)/g, '$1 ') : value)
  }
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-desk-navy">{w(cardNumber ? 'cardNumber' : name)}</label>
      <Input id={id} value={text} onChange={change} onBlur={() => setLeft(true)} autoComplete="off" spellCheck={false}
        inputMode={card && digits.has(name) ? 'numeric' : undefined} placeholder={card && hints[name] ? w(hints[name]) : ''}
        aria-invalid={invalid} aria-describedby={invalid ? id + '-error' : undefined}
        className={`h-12 rounded-xl text-base ${cardNumber ? 'font-semibold tabular-nums tracking-wide' : ''} ${invalid ? 'border-destructive' : ''}`} />
      {invalid && <p id={id + '-error'} className="mt-1 text-sm text-destructive">{w(message)}</p>}
    </div>
  )
}