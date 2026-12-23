import React, { useEffect, useState } from 'react'
import { signDocument, openDocument } from '@/lib/privateDocuments'

export default function SecurePhoto({ uri, label, missingText }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    setUrl('')
    setFailed(false)
    if (uri) signDocument(uri).then(link => { if (live) setUrl(link) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [uri])
  return (
    <figure>
      <button type="button" disabled={!url} onClick={() => openDocument(uri)} className="grid aspect-[1.58] w-full place-items-center overflow-hidden rounded-xl border bg-desk-silver/40 text-sm text-muted-foreground">
        {url ? <img src={url} alt={label} className="h-full w-full object-contain" /> : !uri || failed ? missingText : '…'}
      </button>
      <figcaption className="mt-1 text-center text-xs text-muted-foreground">{label}</figcaption>
    </figure>
  )
}