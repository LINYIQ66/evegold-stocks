import {useEffect,useState} from 'react'
import {FX_MAX_AGE_MS,freshFx} from '../../base44/shared/forex.js'

// Expire open views even when the underlying account hasn't changed.
export function useFreshFx(stamp){
  const [,tick]=useState(0)
  useEffect(()=>{
    if(!freshFx(stamp))return
    const expire=()=>{if(!freshFx(stamp))tick(v=>v+1)}
    const timer=setTimeout(expire,stamp+FX_MAX_AGE_MS-Date.now()+1)
    document.addEventListener('visibilitychange',expire)
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',expire)}
  },[stamp])
  return freshFx(stamp)
}
