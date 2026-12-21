import React from 'react';
import { Link } from 'react-router-dom';
import { Award } from 'lucide-react';

export default function EveStrip({ copy }) {
  return (
    <section className="mx-auto max-w-6xl px-3 md:px-5 pb-4">
      <div className="eve-rewards flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-3">
        <p className="flex items-center gap-2 text-sm text-desk-navy"><Award className="w-4 h-4 text-desk-gold" />{copy.eve}</p>
        <Link to="/Wallet" className="text-xs font-semibold text-amber-900 after:ml-1 after:content-['→']">{copy.eveCta}</Link>
      </div>
    </section>
  );
}