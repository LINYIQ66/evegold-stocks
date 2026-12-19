import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GoldOrbit } from '@/components/common/AssetArt';
import LegalDraftLinks from '@/components/legal/LegalDraftLinks';
import WalletLoginPanel from '@/components/account/WalletLoginPanel';

const LOGO = 'https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/a0d6759fb_Screenshot2025-08-23105026.png';

export default function GuestAccountGate({ onLogin }) {
  return <main className="eve-login">
    <section aria-label="EVE FINANCE 登录">
      <a href="/Home" aria-label="EVE FINANCE 主页" className="inline-flex gap-3 items-center text-lg font-bold tracking-wider"><img src={LOGO} alt="" width="34" height="34" className="rounded-full"/>EVE FINANCE</a>
      <GoldOrbit/>
      <h1 className="text-2xl font-semibold">欢迎回来</h1>
      <Button type="button" onClick={onLogin} className="mt-6 h-12 w-full rounded-xl text-base font-bold">登录或注册 <ArrowRight aria-hidden="true" /></Button>
      <WalletLoginPanel onExistingLogin={onLogin} />
      <LegalDraftLinks/>
    </section>
  </main>
}
