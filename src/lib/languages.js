export const languages = [
  {code:'zh', locale:'zh-CN', name:'简体中文', short:'中', label:'语言'},
  {code:'en', locale:'en-US', name:'English', short:'EN', label:'Language'},
  {code:'id', locale:'id-ID', name:'Bahasa Indonesia', short:'ID', label:'Bahasa'},
  {code:'vi', locale:'vi-VN', name:'Tiếng Việt', short:'VI', label:'Ngôn ngữ'},
  {code:'th', locale:'th-TH', name:'ภาษาไทย', short:'TH', label:'ภาษา'}
]
export const storageKey='eve-finance-language'
export function resolveLanguage(value){
  if(typeof value!=='string')return
  const base=value.trim().toLowerCase().split(/[-_]/)[0]
  return languages.find(item=>item.code===base)?.code
}
export function createLanguageStore(host){
  const listeners=new Set()
  const preferred=()=>[...(host?.navigator?.languages||[]),host?.navigator?.language].map(resolveLanguage).find(Boolean)||'zh'
  function read(){
    try{return resolveLanguage(host?.localStorage.getItem(storageKey))||preferred()}catch{return preferred()}
  }
  let current=read()
  function update(value){
    if(!value||value===current)return
    current=value
    listeners.forEach(callback=>callback())
  }
  function sync(event){
    if(event.key===storageKey||event.key===null)update(read())
  }
  return {
    get:()=>current,
    set(value){
      const next=resolveLanguage(value)
      if(!next)return
      try{host?.localStorage.setItem(storageKey,next)}catch{/* Keep this tab usable in private mode. */}
      update(next)
    },
    subscribe(callback){
      if(!listeners.size)host?.addEventListener('storage',sync)
      listeners.add(callback)
      return ()=>{listeners.delete(callback);if(!listeners.size)host?.removeEventListener('storage',sync)}
    }
  }
}
