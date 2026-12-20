import LanguageSwitcher from '@/components/common/LanguageSwitcher'
import { useLanguage } from '@/components/common/LanguageProvider'
import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GoldOrbit } from '@/components/common/AssetArt';
import LegalDraftLinks from '@/components/legal/LegalDraftLinks';
import WalletLoginPanel from '@/components/account/WalletLoginPanel';

const LOGO = 'https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/a0d6759fb_Screenshot2025-08-23105026.png';

export default function GuestAccountGate({ onLogin }) {
  const {copy,language}=useLanguage()
  return <main className="eve-login">
    <section aria-label="EVE FINANCE">
      <a href="/Home" aria-label="EVE FINANCE" className="inline-flex gap-3 items-center text-lg font-bold tracking-wider"><img src={LOGO} alt="" width="34" height="34" className="rounded-full"/>EVE FINANCE</a>
      <div className="mx-auto mt-2 max-w-48"><LanguageSwitcher/></div>
      <GoldOrbit/>
      <h1 className="text-2xl font-semibold">{copy('欢迎回来','Welcome back','Selamat datang kembali','Chào mừng trở lại','ยินดีต้อนรับกลับ')}</h1>
      <Button type="button" onClick={onLogin} className="mt-6 h-12 w-full rounded-xl text-base font-bold">{copy('登录或注册','Sign in or register','Masuk atau daftar','Đăng nhập hoặc đăng ký','เข้าสู่ระบบหรือสมัคร')} <ArrowRight aria-hidden="true" /></Button>
      <WalletLoginPanel onExistingLogin={onLogin} />
      <LegalDraftLinks language={language}/>
    </section>
  </main>
}
