import React from 'react'
import { useWithdrawCopy } from './withdrawCopy'

export default function WithdrawSteps({ step }) {
  const w = useWithdrawCopy()
  return (
    <ol className="grid grid-cols-3 gap-2 px-5 pt-3">
      {['stepAmount', 'stepAccount', 'stepConfirm'].map((key, index) => (
        <li key={key} aria-current={index === step ? 'step' : undefined}>
          <div className={`h-1 rounded-full transition-colors ${index <= step ? 'bg-desk-gold' : 'bg-desk-silver'}`} />
          <p className={`mt-1.5 text-xs ${index === step ? 'font-semibold text-desk-navy' : 'text-muted-foreground'}`}>{index + 1}. {w(key)}</p>
        </li>
      ))}
    </ol>
  )
}