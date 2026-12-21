import React,{useEffect,useState,useRef} from 'react'
import {ImagePlus,MessageCircle,Share2,RefreshCw} from 'lucide-react'
import {useLanguage} from '@/components/common/LanguageProvider'
import {useMemberLabels} from './labels'
import {callMember,resizePost} from './service'

function Compose({parent='',refresh}){
  const t=useMemberLabels()
  const [body,text]=useState(''),[topic,symbol]=useState(''),[picture,image]=useState('')
  const [busy,lock]=useState(false),[msg,notify]=useState('')
  const limit=parent?600:2500
  async function upload(e){
    const file=e.target.files[0]
    e.target.value=''
    if(!file)return
    lock(true);notify('')
    try{image(await resizePost(file))}catch{notify('imageError')}finally{lock(false)}
  }
  async function submit(e){
    e.preventDefault()
    if(busy||!body.trim())return
    lock(true)
    try{
      await callMember('publish',{parent,topic,picture,body})
      text('');symbol('');image('');notify('pending');refresh()
    }catch(e){notify(e.message)}finally{lock(false)}
  }
  return <form className="mc-compose" onSubmit={submit}><fieldset disabled={busy}>
    {!parent&&<p>{t('reviewNote')}</p>}
    {!parent&&<input placeholder={t('topic')} aria-label={t('topic')} value={topic} maxLength={20} onChange={e=>symbol(e.target.value.toUpperCase())}/>}
    <textarea value={body} required rows={parent?2:4} maxLength={limit} placeholder={t(parent?'comments':'write')} aria-label={t(parent?'comments':'write')} onChange={e=>{text(e.target.value);notify('')}}/>
    {picture&&<div className="mc-line"><img className="w-28 rounded-lg" src={picture} alt={t('picture')}/><button type="button" onClick={()=>image('')}>{t('remove')}</button></div>}
    <div className="mc-line">
      {!parent&&<label className="mc-file"><ImagePlus size={18}/>{t('picture')}<input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={upload}/></label>}
      <small>{body.length}/{limit}</small><button className="mc-main" disabled={!body.trim()}>{busy?'…':t('publish')}</button>
    </div>
    {msg&&<p role="status">{t(msg)}</p>}
  </fieldset></form>
}

export default function Community({admin=false,parent='',moderate=false}){
  const t=useMemberLabels(),{locale}=useLanguage()
  const [mode,choose]=useState(parent?'comments':admin?'queue':'feed')
  const [offset,page]=useState(0),[revision,bump]=useState(0),[open,toggle]=useState('')
  const [data,set]=useState(null),[message,notify]=useState(''),[busy,lock]=useState(false)
  const running=useRef(false)
  const refresh=()=>bump(v=>v+1)
  useEffect(()=>{
    let active=true
    set(null);notify('')
    callMember(mode,{offset,id:parent}).then(r=>{if(active)set(r)}).catch(()=>{if(active)notify('failed')})
    return ()=>{active=false}
  },[mode,offset,revision,parent])
  async function update(action,id){
    if(running.current||action==='remove'&&!window.confirm(t('confirmRemove')))return
    running.current=true;lock(true)
    try{await callMember(action,{id});refresh()}catch{notify('failed')}finally{lock(false);running.current=false}
  }
  async function share(r){
    const text=[r.topic?'$'+r.topic:'',r.body,'— '+r.alias].filter(Boolean).join('\n')
    try{
      const info={text}
      if(r.picture&&navigator.canShare){
        const file=new File([await (await fetch(r.picture)).blob()],'post.jpg',{type:'image/jpeg'})
        if(navigator.canShare({files:[file]}))info.files=[file]
      }
      if(navigator.share)await navigator.share(info)
      else{await navigator.clipboard.writeText(text);notify('copied')}
    }catch(e){if(e.name!=='AbortError')notify('failed')}
  }
  return <div className="mc-feed">
    {!parent&&<div className="mc-line"><div className="mc-tabs">{(admin?['queue','feed']:['feed','mine']).map(v=><button key={v} aria-pressed={mode===v} onClick={()=>{page(0);choose(v);toggle('')}}>{t(v)}</button>)}</div>
      <button aria-label={t('refresh')} onClick={refresh}><RefreshCw size={16}/></button></div>}
    {!admin&&!moderate&&mode!=='mine'&&<Compose parent={parent} refresh={()=>{if(parent)return;page(0);refresh()}}/>}
    {message&&<p role="status">{t(message)}</p>}
    {!data?!message&&<p>…</p>:!data.list.length&&<p>{t('empty')}</p>}
    {data?.list.map(r=><article key={r.id}>
      <div className="mc-line"><b><span className="mc-avatar">{Array.from(r.alias)[0]}</span>{r.alias}</b>
        <small>{new Date(r.created).toLocaleString(locale)} · {r.parent?t('comments')+' · ':''}{t(r.state)}</small></div>
      {r.topic&&<strong className="text-teal-700">${r.topic}</strong>}
      <div className="whitespace-pre-wrap break-words my-2">{r.body}</div>
      {r.picture&&<img loading="lazy" className="max-h-96 rounded-xl object-contain" alt={r.topic||r.alias} src={r.picture}/>}
      <div className="mc-line">
        {r.state==='published'&&!r.parent&&<>
          <button onClick={()=>toggle(open===r.id?'':r.id)}><MessageCircle size={16}/>{t(open===r.id?'close':'comments')}</button>
          <button onClick={()=>share(r)}><Share2 size={16}/>{t('share')}</button></>}
        {admin&&mode==='queue'&&<button disabled={busy} className="mc-main" onClick={()=>update('approve',r.id)}>{t('approve')}</button>}
        {(r.mine||admin||moderate)&&<button disabled={busy} onClick={()=>update('remove',r.id)}>{t('remove')}</button>}
      </div>
      {open===r.id&&!r.parent&&<Community parent={r.id} moderate={admin}/>}
    </article>)}
    <div className="mc-line">{offset>0&&<button onClick={()=>page(offset-10)}>{t('prev')}</button>}{data?.more&&<button onClick={()=>page(offset+10)}>{t('next')}</button>}</div>
  </div>
}
