import React from 'react'
import { Lock } from 'lucide-react'
import { useWithdrawCopy } from './withdrawCopy'
import IdPhotoTile from './IdPhotoTile'

export default function IdPhotoCapture({ form, showErrors }) {
  const w = useWithdrawCopy()
  return (
    <fieldset>
      <legend className="text-sm font-medium text-desk-navy">{w('idPhotos')}</legend>
      <p className="mb-2 text-xs text-muted-foreground">{w('photoTips')}</p>
      <div className="grid grid-cols-2 gap-3">
        <IdPhotoTile label={w('idFront')} photo={form.photos.front} missing={showErrors && !form.photos.front} onChange={photo => form.setPhoto('front', photo)} />
        <IdPhotoTile label={w('idBack')} photo={form.photos.back} missing={showErrors && !form.photos.back} onChange={photo => form.setPhoto('back', photo)} />
      </div>
      <p className="mt-3 flex gap-1.5 text-xs text-muted-foreground"><Lock className="h-4 w-4 shrink-0 text-desk-gold" />{w('photoPrivate')}</p>
    </fieldset>
  )
}