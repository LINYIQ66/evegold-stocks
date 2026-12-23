import React, { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useLanguage } from '@/components/common/LanguageProvider'

export default function CopyValue({ value }) {
  const { copy } = useLanguage()
  const [done, setDone] = useState(false)
  const save = async () => {
    await navigator.clipboard.writeText(value)
    setDone(true)
    setTimeout(() => setDone(false), 1500)
  }
  return (
    <button type="button" onClick={save} title={copy('复制', 'Copy')} className="inline-flex max-w-full items-center gap-2 text-right">
      <span className="break-all">{value}</span>
      {done ? <Check className="h-4 w-4 shrink-0 text-desk-gold" /> : <Copy className="h-4 w-4 shrink-0 text-muted-foreground" />}
    </button>
  )
}