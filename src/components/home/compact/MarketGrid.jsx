import React from 'react';
import { Link } from 'react-router-dom';
import {ChevronRight} from 'lucide-react'
import AssetArt from '@/components/common/AssetArt'
const ITEMS=['Trading','USStocks','Physical','Wallet','Lending','Staking']

export default function MarketGrid({ copy }) {
  return (
    <section className="lg-markets mx-auto max-w-6xl px-3 md:px-5 py-4">
      <h2 className="text-base font-bold text-slate-900 mb-3">{copy.marketsTitle}</h2>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 md:gap-3">
        {ITEMS.map((page, index) => {
          const [title, desc] = copy.markets[page];
          return (
            <Link key={page} style={{'--order':index}} to={`/${page}`} className="eve-market lg-glass group flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-xl border bg-white p-2 md:p-3 hover:border-desk-gold transition-colors">
              <AssetArt page={page}/>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">{title}</p>
                <p className="hidden sm:block text-xs text-slate-500 truncate">{desc}</p>
              </div>
              <ChevronRight className="hidden sm:block w-4 h-4 text-slate-300 group-hover:text-desk-gold" />
            </Link>
          );
        })}
      </div>
    </section>
  );
}