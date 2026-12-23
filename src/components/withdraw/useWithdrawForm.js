import { useRef, useState } from 'react'
import { uploadDocument } from '@/lib/privateDocuments'
import { walletOperation } from '@/lib/walletOperation'
import { withdrawAssets, networks, available, validAmount, cleanDestination, destinationErrors } from '@/lib/withdrawRules'

export function useWithdrawForm(user, onDone) {
  const balances = user?.wallet_balances || {}
  const held = withdrawAssets.filter(key => available(balances[key]) > 0)
  const assets = held.length ? held : ['cnh', 'usd', 'usdt']
  const [asset, setAsset] = useState(assets[0])
  const [amount, setAmount] = useState('')
  const [network, setNetwork] = useState(networks[0])
  const [details, setDetails] = useState({})
  const [photos, setPhotos] = useState({})
  const [status, setStatus] = useState({ busy: false })
  const requestId = useRef(crypto.randomUUID())
  const uploads = useRef(new Map())

  const balance = available(balances[asset])
  const value = Number(amount)
  const amountError = !amount ? '' : !validAmount(value) ? 'badAmount' : value > balance ? 'overBalance' : ''
  const method = asset === 'usdt' ? network : 'bank_transfer'
  const clean = cleanDestination(asset, details)
  const errors = destinationErrors(asset, method, clean)

  const chooseAsset = next => { setAsset(next); setAmount(''); setDetails({}); setPhotos({}) }

  // A retry reuses photos already saved instead of uploading them twice.
  const upload = async file => {
    if (!uploads.current.has(file)) uploads.current.set(file, await uploadDocument(file))
    return uploads.current.get(file)
  }

  const submit = async () => {
    if (status.busy) return
    setStatus({ busy: true })
    let files = {}
    try {
      if (asset === 'cnh') files = { idFront: await upload(photos.front.file), idBack: await upload(photos.back.file) }
    } catch {
      return setStatus({ busy: false, error: 'failed' }) // A photo did not upload, so nothing was submitted.
    }
    try {
      const receipt = await walletOperation('withdraw', { requestId: requestId.current, asset, amount: value, method, details: clean, ...files })
      setStatus({ busy: false, reference: receipt.reference })
      onDone()
    } catch (error) {
      const review = error.review !== false
      setStatus({ busy: false, review, error: review ? 'unsure' : 'failed', message: review ? '' : error.message })
    }
  }

  return {
    assets, asset, chooseAsset, amount, setAmount, value, balance, amountError,
    amountReady: !!amount && !amountError, network, setNetwork, method,
    details, setDetail: (key, text) => setDetails(current => ({ ...current, [key]: text })), clean, errors,
    photos, setPhoto: (side, photo) => setPhotos(current => ({ ...current, [side]: photo })),
    detailsReady: !errors.length && (asset !== 'cnh' || !!(photos.front && photos.back)),
    status, submit
  }
}