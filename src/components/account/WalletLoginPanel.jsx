import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { loginWithInjectedWallet, formatWalletAddress } from '@/lib/walletLogin'

export default function WalletLoginPanel({ onExistingLogin, compact = false }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const handleWalletLogin = async () => {
    setBusy(true)
    setError('')
    try {
      const verified = await loginWithInjectedWallet()
      setResult(verified)
    } catch (err) {
      setResult(null)
      setError(err.message || '钱包登录失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={compact ? 'mt-4 space-y-3' : 'mt-6 space-y-3'}>
      <div className="flex items-center gap-3 text-xs uppercase tracking-[0.2em] text-slate-300">
        <span className="h-px flex-1 bg-white/15" />
        或
        <span className="h-px flex-1 bg-white/15" />
      </div>
      <Button
        type="button"
        onClick={handleWalletLogin}
        disabled={busy}
        className="eve-wallet-login h-12 w-full rounded-xl text-base font-bold"
      >
        {busy ? '等待钱包签名…' : '使用 Web3 钱包登录'}
      </Button>
      <p className="text-xs leading-5 text-slate-300">
        将连接 MetaMask 或其他浏览器钱包，并签署一次性登录挑战。仅连接地址不能作为登录凭证。
      </p>
      {error && <p className="text-sm text-amber-200" role="alert">{error}</p>}
      {result?.verified && (
        <div className="rounded-xl border border-white/15 bg-white/5 p-3 text-left text-sm text-slate-100" role="status">
          <p>已验证钱包地址</p>
          <p className="mt-1 font-mono text-xs break-all">{result.address}</p>
          {result.sessionBlocked ? (
            <p className="mt-2 text-amber-100">
              {result.bound
                ? '该钱包已绑定平台账户，但目前无法仅凭钱包签名创建登录会话。请使用原有登录方式进入。'
                : '签名校验已通过，但平台目前无法仅凭钱包签名创建登录会话。请使用原有登录方式进入账户后，再绑定此钱包。'}
            </p>
          ) : result.bound ? (
            <p className="mt-2 text-emerald-200">该地址已绑定当前平台账户。</p>
          ) : null}
          {result.sessionBlocked && onExistingLogin && (
            <Button type="button" onClick={onExistingLogin} className="mt-3 h-10 w-full rounded-xl">
              使用现有方式登录并绑定
            </Button>
          )}
        </div>
      )}
      {result?.address && (
        <p className="sr-only">已连接 {formatWalletAddress(result.address)}</p>
      )}
    </div>
  )
}
