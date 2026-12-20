import React, { useEffect, useRef, useState } from 'react'
import { Play, X } from 'lucide-react'
import * as Dialog from '@radix-ui/react-dialog'

function Player({ copy }) {
  const player = useRef(null)
  const [source, setSource] = useState(null)
  const [chapter, setChapter] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    import('./media/overview').then(({default: url}) => {
      if (active) setSource(url)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [])

  function jump(index) {
    setChapter(index)
    const video = player.current
    if (video && !failed) {
      video.currentTime = index * 5 + 0.35
      video.play().catch(() => { /* Native controls remain available. */ })
    }
  }

  return <Dialog.Content className="eve-film" aria-describedby={undefined}>
    <div className="eve-film-title">
      <Dialog.Title>{copy.film}</Dialog.Title>
      <Dialog.Close aria-label={copy.close}><X size={22}/></Dialog.Close>
    </div>
    {failed ? <p role="alert">{copy.failed}</p> : source ?
      <video ref={player} src={source} controls playsInline autoPlay muted aria-label={copy.film}
        onError={() => setFailed(true)}
        onTimeUpdate={event => setChapter(Math.min(2, Math.floor(event.currentTarget.currentTime / 5)))} />
      : <div className="eve-film-loading" role="status">EVE FINANCE …</div>}
    <div className="eve-film-nav">
      {copy.chapters.map(([label], i) => <button key={label} type="button"
        aria-pressed={i === chapter} onClick={() => jump(i)}>
        <span>0{i+1}</span>{label}
      </button>)}
    </div>
    <p>{copy.chapters[chapter][1]}</p>
  </Dialog.Content>
}

export default function PlatformFilm({ copy }) {
  return <Dialog.Root>
    <Dialog.Trigger className="eve-cinema-play">
      <Play size={14} fill="currentColor" />{copy.film}<span>0:15</span>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="eve-film-shade"/>
      <Player copy={copy}/>
    </Dialog.Portal>
  </Dialog.Root>
}
