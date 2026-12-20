import { useUi } from '@/components/common/LanguageProvider';
import React from 'react';
import { NavLink } from 'react-router-dom';

export default function RankingNavigation() {
  const ui = useUi();
  return <nav aria-label={ui("美股市场页面")} className="flex flex-wrap gap-1 mb-3">
    {[['/USStocks', ui("交易")], ['/USStockPopular', ui("热门排行")], ['/USStockMovers', ui("涨跌榜")]].map(([path, label]) => <NavLink key={path} to={path} className={({isActive}) => "rounded-lg px-4 py-2 text-sm font-medium transition-colors " + (isActive ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-white")}>{label}</NavLink>)}
  </nav>;
}