import { useUi } from '@/components/common/LanguageProvider';
import React from 'react'
import {Link} from 'react-router-dom'
import MonthlyInvestmentPdf from './MonthlyInvestmentPdf'

export default function StatementGenerator(){
  const ui = useUi();
  return <section className="bg-white rounded-2xl border p-5 space-y-4">
    <h2 className="font-semibold text-xl">{ui("账户对账单")}</h2>
    <p className="text-sm text-slate-600">{ui("按新加坡时间查看资金出入、买卖成交、费用明细和持仓快照。")}</p>
    <Link className="block rounded-lg bg-slate-900 text-white text-center p-3" to="/DailyStatement">{ui("查看账单与导出流水")}</Link>
    <MonthlyInvestmentPdf/>
  </section>
}
