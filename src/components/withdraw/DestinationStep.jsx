import React from 'react'
import { destinationKind, destinationFields, networks } from '@/lib/withdrawRules'
import { useWithdrawCopy } from './withdrawCopy'
import WithdrawField from './WithdrawField'
import IdPhotoCapture from './IdPhotoCapture'

const networkNames = { usdt_trc20: 'TRC-20', usdt_erc20: 'ERC-20', usdt_sol: 'Solana' }

export default function DestinationStep({ form, showErrors }) {
  const w = useWithdrawCopy()
  const kind = destinationKind(form.asset)
  return (
    <div className="space-y-4">
      {kind === 'crypto' ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-desk-navy">{w('network')}</legend>
          <div className="grid grid-cols-3 gap-2">
            {networks.map(key => (
              <button key={key} type="button" aria-pressed={key === form.network} onClick={() => form.setNetwork(key)}
                className={`min-h-11 rounded-xl border text-sm font-semibold transition-colors ${key === form.network ? 'border-desk-navy bg-desk-navy text-primary-foreground' : 'text-desk-navy hover:bg-desk-silver/50'}`}>
                {networkNames[key]}
              </button>
            ))}
          </div>
        </fieldset>
      ) : <p className="rounded-xl bg-desk-gold/15 px-3 py-2 text-sm font-medium text-desk-navy">{w('ownAccount')}</p>}

      {destinationFields(form.asset).map(key => <WithdrawField key={key} name={key} form={form} card={kind === 'card'} showErrors={showErrors} />)}

      {kind === 'crypto' && <p className="text-sm text-muted-foreground">{w('networkNote')}</p>}
      {kind === 'card' && <IdPhotoCapture form={form} showErrors={showErrors} />}
    </div>
  )
}