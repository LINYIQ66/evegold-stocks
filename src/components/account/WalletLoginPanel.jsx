import { useUi } from '@/components/common/LanguageProvider';
import {useLanguage} from '@/components/common/LanguageProvider'
import React, { useState } from 'react'
import WalletPicker from './WalletPicker'
import { Button } from '@/components/ui/button'
import { loginWithInjectedWallet, formatWalletAddress } from '@/lib/walletLogin'

export default function WalletLoginPanel({ onExistingLogin, compact = false }) {
  const ui = useUi();
  const {copy}=useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const handleWalletLogin = async provider => {
    setBusy(true)
    setError('')
    try {
      const verified = await loginWithInjectedWallet(provider)
      setResult(verified)
    } catch (err) {
      setResult(null)
      setError(err.message || ui("钱包验证失败"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={compact ? 'mt-4 space-y-3' : 'mt-6 space-y-3'}>
      <div className="flex items-center gap-3 text-xs uppercase tracking-[0.2em] text-slate-300">
        <span className="h-px flex-1 bg-white/15" />
        {copy('或','or','atau','hoặc','หรือ')}
        <span className="h-px flex-1 bg-white/15" />
      </div>
      <WalletPicker onSelect={handleWalletLogin}>
        <Button
          type="button"
          disabled={busy}
          className="eve-wallet-login h-12 w-full rounded-xl text-base font-bold"
        >
          {busy ? copy('等待钱包签名…','Waiting for signature…','Menunggu tanda tangan…','Chờ chữ ký…','รอลายเซ็น…') : copy('验证 Web3 钱包','Verify Web3 wallet','Verifikasi dompet Web3','Xác minh ví Web3','ยืนยันกระเป๋า Web3')}
        </Button>
      </WalletPicker>
      <p className="text-xs leading-5 text-slate-300">
        {copy('可选验证，仅用于确认钱包归属。进入账户仍需使用上方登录方式。','Optional ownership check. Use the sign-in button above to access your account.','Verifikasi kepemilikan opsional. Masuk lewat tombol di atas.','Xác minh chủ ví là tùy chọn. Dùng nút trên để đăng nhập.','ยืนยันเจ้าของกระเป๋าได้ตามต้องการ ใช้ปุ่มด้านบนเพื่อเข้าสู่ระบบ')}
      </p>
      {error && <p className="text-sm text-amber-200" role="alert">{error}</p>}
      {result?.verified && (
        <div className="rounded-xl border border-white/15 bg-white/5 p-3 text-left text-sm text-slate-100" role="status">
          <p>{copy('已验证钱包地址','Verified address','Alamat terverifikasi','Địa chỉ đã xác minh','ยืนยันที่อยู่แล้ว')}</p>
          <p className="mt-1 font-mono text-xs break-all">{result.address}</p>
          {result.sessionBlocked ? (
            <p className="mt-2 text-amber-100">
              {copy('签名已验证，请先登录再绑定钱包。','Signature verified. Sign in before linking.','Tanda tangan sah. Masuk sebelum menautkan.','Đã xác minh chữ ký. Đăng nhập trước khi liên kết.','ยืนยันลายเซ็นแล้ว เข้าสู่ระบบก่อนเชื่อมโยง')}
            </p>
          ) : result.bound ? (
            <p className="mt-2 text-emerald-200">{copy('该地址已绑定当前平台账户。','Address already linked.','Alamat sudah ditautkan.','Địa chỉ đã liên kết.','เชื่อมโยงที่อยู่นี้แล้ว')}</p>
          ) : null}
          {result.sessionBlocked && onExistingLogin && (
            <Button type="button" onClick={onExistingLogin} className="mt-3 h-10 w-full rounded-xl">
              {copy('使用现有方式登录并绑定','Sign in to link','Masuk untuk menautkan','Đăng nhập để liên kết','เข้าสู่ระบบเพื่อเชื่อมโยง')}
            </Button>
          )}
        </div>
      )}
      {result?.address && (
        <p className="sr-only">{copy('已连接','Connected','Terhubung','Đã kết nối','เชื่อมแล้ว')} {formatWalletAddress(result.address)}</p>
      )}
    </div>
  )
}
