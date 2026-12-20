import { useUi } from '@/components/common/LanguageProvider';
import {useLanguage} from '@/components/common/LanguageProvider'
import React, { useEffect, useState } from 'react'
import { ArrowUpRight, Check, Copy, Smartphone, Wallet } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { walletDestination, watchWallets } from '@/lib/walletDiscovery'

export default function WalletPicker({ children, onSelect, page = 'Account' }) {
  const ui = useUi();
  const {copy}=useLanguage()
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
          <DialogTitle className="flex items-center gap-2 text-lg"><Wallet className="size-5 text-teal-700" />{copy('连接 Web3 钱包','Connect Web3 wallet','Hubungkan dompet Web3','Kết nối ví Web3','เชื่อมกระเป๋า Web3')}</DialogTitle>
          <DialogDescription className="text-sm leading-6 text-slate-600">
            {wallets.length ? copy('选择浏览器钱包，或使用手机。','Choose a browser wallet or use your phone.','Pilih dompet peramban atau gunakan ponsel.','Chọn ví trình duyệt hoặc dùng điện thoại.','เลือกกระเป๋าเบราว์เซอร์หรือใช้มือถือ') : copy('未发现钱包，请使用手机或安装扩展后刷新。','No wallet found. Use your phone or install an extension and refresh.','Dompet tidak ditemukan. Gunakan ponsel atau pasang ekstensi dan muat ulang.','Không tìm thấy ví. Dùng điện thoại hoặc cài tiện ích rồi tải lại.','ไม่พบกระเป๋า ใช้มือถือหรือติดตั้งส่วนขยายแล้วโหลดใหม่')}
          </DialogDescription>
        </DialogHeader>
        {wallets.length > 0 && <div className="grid gap-2">
          {wallets.map(({provider, name}, index) => (
            <Button key={index} type="button" className="h-11 w-full min-w-0 justify-between rounded-xl bg-slate-900 text-white"
              onClick={() => { setOpen(false); onSelect(provider) }}>
              <span className="truncate">{copy('连接','Connect','Hubungkan','Kết nối','เชื่อมต่อ')} {name}</span><ArrowUpRight aria-hidden="true" />
            </Button>
          ))}
        </div>}
        <div className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/60 p-3">
          <div className="hidden justify-center sm:flex">
            <QRCodeSVG value={deepLink} size={148} marginSize={4} level="M" title={ui("扫码在 MetaMask 打开 EVE 官网")} />
          </div>
          <Button asChild className="h-11 w-full rounded-xl bg-teal-700 text-white hover:bg-teal-800">
            <a href={deepLink} referrerPolicy="no-referrer" rel="noopener noreferrer"><Smartphone aria-hidden="true" />{copy('在 MetaMask 中打开','Open in MetaMask','Buka di MetaMask','Mở trong MetaMask','เปิดใน MetaMask')}<ArrowUpRight aria-hidden="true" /></a>
          </Button>
          <p className="text-xs leading-5 text-slate-700">
            <span className="hidden sm:inline">{copy('扫码或点击上方按钮。','Scan or use the button above. ','Pindai atau tekan tombol di atas. ','Quét mã hoặc nhấn nút trên. ','สแกนหรือกดปุ่มด้านบน ')}</span>
            {page === 'RwaIssuance' ? copy('在钱包内登录同一 EVE 账户，再连接已绑定的钱包。当前表单不会转移。','Sign in to the same EVE account and connect the linked wallet. Form data will not transfer.','Masuk ke akun EVE yang sama dan hubungkan dompet tertaut. Formulir tidak dipindah.','Đăng nhập cùng tài khoản EVE và kết nối ví đã liên kết. Biểu mẫu không chuyển theo.','เข้าบัญชี EVE เดิมและเชื่อมกระเป๋าที่ผูกไว้ ข้อมูลฟอร์มจะไม่โอนตาม') : copy('在钱包内登录同一 EVE 账户，在账户页绑定，核对地址后签名。','Sign in to the same EVE account in the wallet, link under Account and check the address before signing.','Masuk dengan akun EVE yang sama di dompet, tautkan di Akun dan cek alamat sebelum menandatangani.','Vào cùng tài khoản EVE trong ví, liên kết tại Tài khoản và kiểm tra địa chỉ trước khi ký.','เข้าบัญชี EVE เดิมในกระเป๋า ผูกในหน้าบัญชีและตรวจที่อยู่ก่อนลงนาม')}
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-xs text-slate-600">{copy('没有跳转？复制网址，在钱包内置浏览器打开。','Copy the URL into the wallet browser if needed.','Salin URL ke peramban dompet jika perlu.','Sao chép URL vào trình duyệt ví nếu cần.','คัดลอก URL ไปยังเบราว์เซอร์กระเป๋าหากจำเป็น')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 select-all break-all text-xs font-medium">{url}</span>
            <button type="button" onClick={copyLink} className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-teal-800" aria-live="polite">
              {copyState === '已复制' ? <Check size={14}/> : <Copy size={14}/>}{copyState==='已复制'?copy('已复制','Copied','Disalin','Đã chép','คัดลอกแล้ว'):copyState?copy('请长按网址复制','Hold to copy','Tekan untuk menyalin','Giữ để chép','กดค้างเพื่อคัดลอก'):copy('复制网址','Copy URL','Salin URL','Chép URL','คัดลอก URL')}
            </button>
          </div>
          <a className="inline-block text-xs text-slate-700 underline underline-offset-4" href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">{copy('下载 MetaMask 官方应用或扩展','Official MetaMask download','Unduhan resmi MetaMask','Tải MetaMask chính thức','ดาวน์โหลด MetaMask ทางการ')}</a>
        </div>
        <p className="border-t pt-3 text-xs leading-5 text-slate-600">{copy('仅在 app.evemetal.com 操作。绑定无需转账，也无需提供助记词或私钥。','Only use app.evemetal.com. Never transfer funds or share seed phrases or private keys to link.','Gunakan hanya app.evemetal.com. Jangan transfer dana atau bagikan frasa pemulihan atau kunci privat.','Chỉ dùng app.evemetal.com. Không chuyển tiền hoặc cung cấp cụm từ khôi phục hay khóa riêng.','ใช้เฉพาะ app.evemetal.com ห้ามโอนเงินหรือเปิดเผยวลีกู้คืนหรือกุญแจส่วนตัวเพื่อผูกบัญชี')}</p>
      </DialogContent>
    </Dialog>
  )
}
