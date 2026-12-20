import { useSyncExternalStore } from 'react'

// Match the same breakpoint as the md:hidden header on the first render.
const desktop = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px)')
function subscribe(notify) {
  if (!desktop) return () => {}
  if (desktop.addEventListener) {
    desktop.addEventListener('change', notify)
    return () => desktop.removeEventListener('change', notify)
  }
  desktop.addListener(notify)
  return () => desktop.removeListener(notify)
}
const snapshot = () => desktop ? !desktop.matches : false
export function useIsMobile() {
  return useSyncExternalStore(subscribe, snapshot, () => false)
}
