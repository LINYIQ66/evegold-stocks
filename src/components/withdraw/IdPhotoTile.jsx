import React, { useState } from 'react'
import { Camera, Loader2 } from 'lucide-react'
import { preparePhoto } from '@/lib/photo'
import { useWithdrawCopy } from './withdrawCopy'

export default function IdPhotoTile({ label, photo, missing, onChange }) {
  const w = useWithdrawCopy()
  const [state, setState] = useState('')
  const pick = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setState('busy')
    try {
      const ready = await preparePhoto(file)
      if (photo) URL.revokeObjectURL(photo.url)
      onChange({ file: ready, url: URL.createObjectURL(ready) })
      setState('')
    } catch {
      setState('error')
    }
  }
  const warn = missing || state === 'error'
  return (
    <div>
      {/* On phones this opens the rear camera directly. */}
      <label className={`relative flex aspect-[1.58] cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border-2 focus-within:ring-2 focus-within:ring-ring ${photo ? 'border-desk-gold' : 'border-dashed bg-desk-silver/40'} ${warn ? 'border-destructive' : ''}`}>
        <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label={label} disabled={state === 'busy'} onChange={pick} />
        {photo && <img src={photo.url} alt={label} className="absolute inset-0 h-full w-full object-cover" />}
        {state === 'busy' ? <Loader2 className="relative h-6 w-6 animate-spin text-desk-navy" /> : photo ? (
          <span className="absolute bottom-1.5 right-1.5 rounded-full bg-desk-navy px-2.5 py-1 text-xs font-medium text-primary-foreground">{w('retake')}</span>
        ) : <><Camera className="h-6 w-6 text-desk-navy" /><span className="text-sm font-semibold text-desk-navy">{w('takePhoto')}</span></>}
      </label>
      <p className="mt-1.5 text-center text-xs font-medium text-desk-navy">{label}</p>
      {state === 'error' && <p role="alert" className="text-center text-xs text-destructive">{w('photoError')}</p>}
    </div>
  )
}