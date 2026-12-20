import { useUi } from '@/components/common/LanguageProvider';
import React, { useState } from 'react'
import WalletPicker from './WalletPicker'
import { Button } from '@/components/ui/button'
import { loginWithInjectedWallet, formatWalletAddress, readWalletLoginAddress } from '@/lib/walletLogin'

export default function WalletBindCard({ user, onBound }) {
  const ui = useUi();
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sessionAddress = readWalletLoginAddress()
  const address = user?.wallet_address || ''
  const signedInWithWallet = Boolean(address && sessionAddress && sessionAddress.toLowerCase() === address.toLowerCase())

  const bindWallet = async provider => {
    setBusy(true)
    setError('')
    try {
      const verified = await loginWithInjectedWallet(provider)
      if (!verified.bound) throw new Error(verified.error || '钱包已验证，但尚未绑定到当前账户')
      await onBound?.()
    } catch (err) {
      setError(err.message || ui("绑定钱包失败"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-sm font-semibold text-slate-900">{ui("Web3 钱包")}</p>
      {address ? (
        <>
          <p className="mt-2 text-sm text-slate-600">
            {signedInWithWallet ? ui("已绑定并验证钱包地址") : ui("已绑定钱包地址")}
          </p>
          <p className="mt-1 font-mono text-xs break-all text-slate-800">{address}</p>
          <p className="mt-1 text-xs text-slate-500">{formatWalletAddress(address)}</p>
        </>
      ) : (
        <p className="mt-2 text-sm text-slate-600">{ui("尚未绑定钱包。绑定前需要签署一次性绑定请求。")}</p>
      )}
      <WalletPicker onSelect={bindWallet}>
        <Button type="button" variant="outline" className="mt-3" disabled={busy}>
          {busy ? ui("等待钱包签名…") : address ? ui("重新验证已绑定钱包") : ui("连接并绑定钱包")}
        </Button>
      </WalletPicker>
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{ui(error)}</p>}
    </div>
  )
}
