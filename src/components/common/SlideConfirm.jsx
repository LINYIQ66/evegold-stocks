import React, { useEffect, useRef, useState } from 'react'
import { ChevronsRight, Loader2 } from 'lucide-react'
import { useLanguage } from './LanguageProvider'
import './liquidGlass.css'

const THRESHOLD = 0.9

export default function SlideConfirm({ label, summary, disabled, onConfirm }) {
  const { copy } = useLanguage()
  const track = useRef(null)
  const handle = useRef(null)
  const drag = useRef(null)
  const running = useRef(false)
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [pending, setPending] = useState(false)
  const range = () => track.current.clientWidth - handle.current.offsetWidth - 8

  const reset = () => { drag.current = null; setDragging(false); setOffset(0) }
  useEffect(() => { if (disabled && !running.current) reset() }, [disabled])

  const confirm = async () => {
    if (disabled || running.current) return
    running.current = true
    setPending(true)
    try { await onConfirm() }
    finally { running.current = false; setPending(false); reset() }
  }
  const start = event => {
    if (disabled || running.current || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = event.clientX
    setDragging(true)
  }
  const distance = event => Math.min(range(), Math.max(0, event.clientX - drag.current))
  const move = event => { if (drag.current !== null) setOffset(distance(event)) }
  const end = event => {
    if (drag.current === null) return
    const reached = distance(event) >= range() * THRESHOLD
    if (!reached) return reset()
    drag.current = null
    setDragging(false)
    setOffset(range())
    confirm()
  }
  // Keyboards and screen readers cannot drag, so they get a separate confirmation.
  const activate = event => {
    if (event.detail === 0 && !running.current && window.confirm(summary || label)) confirm()
  }

  return (
    <div className="lg-slide-wrap">
      {summary && <p className="lg-slide-summary">{summary}</p>}
      <div ref={track} className="lg-slide" data-disabled={disabled && !pending} data-dragging={dragging} style={{ '--slide': offset + 'px' }}>
        <span className="lg-slide-fill" />
        <span className="lg-slide-label" aria-live="polite">
          {pending ? copy('提交中…', 'Submitting…', 'Mengirim…', 'Đang gửi…', 'กำลังส่ง…')
            : <>{!disabled && <small>{copy('滑动', 'Slide', 'Geser', 'Trượt', 'เลื่อน')} ·</small>}{label}</>}
        </span>
        <button ref={handle} type="button" className="lg-slide-handle" aria-label={label} disabled={disabled || pending}
          onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={reset} onClick={activate}>
          {pending ? <Loader2 size={20} className="animate-spin" /> : <ChevronsRight size={22} />}
        </button>
      </div>
    </div>
  )
}