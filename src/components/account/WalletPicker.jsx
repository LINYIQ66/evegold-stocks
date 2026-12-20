import React, { useEffect, useState } from 'react'
import { ArrowUpRight, Check, Copy, Smartphone, Wallet } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { walletDestination, watchWallets } from '@/lib/walletDiscovery'

export default function WalletPicker({ children, onSelect, page = 'Account' }) {
  const [open, setOpen] = useState(false)
  const [wallets, setWallets] = useState([])
  const [copyState, setCopyState] = useState('')
  const { url, deepLink } = walletDestination(page)
  useEffect(() => {
    if (!open) return
    setWallets([])
    setCopyState('')
    return watchWallets(window, setWallets)
  }, [open])

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      setCopyState('已复制')
    } catch {
      setCopyState('请长按网址复制')
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-[420px] max-h-[90dvh] min-w-0 grid-cols-1 overflow-y-auto rounded-2xl border-0 bg-white p-5 text-slate-900 sm:rounded-2xl">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-lg"><Wallet className="size-5 text-teal-700" />连接 Web3 钱包</DialogTitle>
          <DialogDescription className="text-sm leading-6 text-slate-600">
            {wallets.length ? '选择当前浏览器中的钱包，或改用手机打开。' : '当前浏览器没有可用钱包。可以用手机打开，也可以在电脑安装钱包扩展后刷新。'}
          </DialogDescription>
        </DialogHeader>
        {wallets.length > 0 && <div className="grid gap-2">
          {wallets.map(({provider, name}, index) => (
            <Button key={index} type="button" className="h-11 w-full min-w-0 justify-between rounded-xl bg-slate-900 text-white"
              onClick={() => { setOpen(false); onSelect(provider) }}>
              <span className="truncate">连接 {name}</span><ArrowUpRight aria-hidden="true" />
            </Button>
          ))}
        </div>}
        <div className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/60 p-3">
          <div className="hidden justify-center sm:flex">
            <QRCodeSVG value={deepLink} size={148} marginSize={4} level="M" title="扫码在 MetaMask 打开 EVE 官网" />
          </div>
          <Button asChild className="h-11 w-full rounded-xl bg-teal-700 text-white hover:bg-teal-800">
            <a href={deepLink} referrerPolicy="no-referrer" rel="noopener noreferrer"><Smartphone aria-hidden="true" />在 MetaMask 中打开<ArrowUpRight aria-hidden="true" /></a>
          </Button>
          <p className="text-xs leading-5 text-slate-700">
            <span className="hidden sm:inline">用手机扫描二维码，或点击上方按钮。</span>
            {page === 'RwaIssuance' ? '在钱包内登录同一 EVE 账户，再连接已绑定的钱包。当前表单不会转移。' : '在钱包内登录同一 EVE 账户，进入「账户」后选择「连接并绑定钱包」，核对地址再签名。'}
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-xs text-slate-600">没有跳转？复制网址，在钱包内置浏览器打开。</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 select-all break-all text-xs font-medium">{url}</span>
            <button type="button" onClick={copyLink} className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-teal-800" aria-live="polite">
              {copyState === '已复制' ? <Check size={14}/> : <Copy size={14}/>}{copyState || '复制网址'}
            </button>
          </div>
          <a className="inline-block text-xs text-slate-700 underline underline-offset-4" href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">下载 MetaMask 官方应用或扩展</a>
        </div>
        <p className="border-t pt-3 text-xs leading-5 text-slate-600">仅在 app.evemetal.com 操作。绑定无需转账，也无需提供助记词或私钥。</p>
      </DialogContent>
    </Dialog>
  )
}
