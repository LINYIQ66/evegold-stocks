import LanguageSwitcher from '@/components/common/LanguageSwitcher'
import { useLanguage } from '@/components/common/LanguageProvider'
import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import LegalDraftLinks from '@/components/legal/LegalDraftLinks';
import WalletLoginPanel from '@/components/account/WalletLoginPanel';

const LOGO = '/eve-gold.png';

export default function GuestAccountGate({ onLogin }) {
  const {copy,language}=useLanguage()
  return <main className="eve-login">
    <section aria-label="EVE FINANCE">
      <div className="eve-signin-head">
        <a href="/Home" aria-label="EVE FINANCE">EVE <span>FINANCE</span></a>
        <LanguageSwitcher compact/>
      </div>
      <div className="eve-signin-seal"><img src={LOGO} alt="" width="116" height="116" /></div>
      <h1 className="text-2xl font-semibold">{copy('欢迎回来','Welcome back','Selamat datang kembali','Chào mừng trở lại','ยินดีต้อนรับกลับ')}</h1>
      <p className="mt-2 text-sm text-slate-300">{copy('登录后查看持仓、余额与交易记录','Sign in to view positions, balances and activity','Masuk untuk melihat posisi, saldo, dan riwayat','Đăng nhập để xem vị thế, số dư và lịch sử','เข้าสู่ระบบเพื่อดูสถานะ ยอดคงเหลือ และประวัติ')}</p>
      <Button type="button" onClick={onLogin} className="mt-6 h-12 w-full rounded-xl text-base font-bold">{copy('登录或注册','Sign in or register','Masuk atau daftar','Đăng nhập hoặc đăng ký','เข้าสู่ระบบหรือสมัคร')} <ArrowRight aria-hidden="true" /></Button>
      <WalletLoginPanel onExistingLogin={onLogin} />
      <LegalDraftLinks language={language}/>
    </section>
  </main>
}
