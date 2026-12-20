import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import CompactHero from '@/components/home/compact/CompactHero';
import { getHomeCopy } from '@/components/home/compact/homeCopy';
import DeskShell from '@/components/uranium/DeskShell';
import CompanySections from '@/components/uranium/CompanySections';
import useDeskLanguage from '@/components/uranium/useDeskLanguage';
import { companyContent } from '@/components/uranium/companyContent';
import LegalDraftLinks from '@/components/legal/LegalDraftLinks';

export default function AboutUs() {
  const [language, setLanguage] = useDeskLanguage();
  const { hash } = useLocation();
  const copy = companyContent[language];
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return (
    <DeskShell language={language} setLanguage={setLanguage}>
      <main>
        <CompactHero company={copy} copy={getHomeCopy(language)} />
        <CompanySections copy={copy} />
        <div className="mx-auto max-w-6xl border-t border-border px-5 py-6 md:px-10"><LegalDraftLinks language={language} /></div>
      </main>
    </DeskShell>
  );
}