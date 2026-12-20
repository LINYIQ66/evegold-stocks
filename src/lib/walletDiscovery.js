// Only fixed public destinations may cross into a wallet browser. Never transfer a session.
export function walletDestination(page) {
  const path = page === 'RwaIssuance' ? 'RwaIssuance' : 'Account'
  return {
    url: 'https://app.evemetal.com/' + path,
    deepLink: 'https://link.metamask.io/dapp/app.evemetal.com/' + path
  }
}

export function watchWallets(target, notify) {
  const found = new Map()
  function add(provider, name) {
    if (!provider || typeof provider.request !== 'function' || found.size >= 12) return
    const title = typeof name === 'string' && name.trim()
      ? name.trim().replace(/[\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 48)
      : null
    if (found.has(provider) && !title) return
    found.set(provider, title || '浏览器钱包 ' + (found.size + 1))
    notify(Array.from(found, ([provider, name]) => ({ provider, name })))
  }
  const announced = event => add(event.detail?.provider, event.detail?.info?.name)
  const legacy = () => {
    const root = target.ethereum
    if (Array.isArray(root?.providers)) root.providers.forEach(p => add(p))
    if (!found.size) add(root)
  }
  target.addEventListener('eip6963:announceProvider', announced)
  target.addEventListener('ethereum#initialized', legacy)
  target.dispatchEvent(new Event('eip6963:requestProvider'))
  legacy()
  return () => {
    target.removeEventListener('eip6963:announceProvider', announced)
    target.removeEventListener('ethereum#initialized', legacy)
  }
}
