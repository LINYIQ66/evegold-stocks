import {useFreshFx} from '@/hooks/useFreshFx'
import {currentPrices} from '../../../base44/shared/forex.js'
import { useUi } from '@/components/common/LanguageProvider';
import {base44} from '@/api/base44Client'
import {Link} from 'react-router-dom'
import {amountDue,keyFor} from '../../../base44/shared/credit.js'
import {quantity} from '../../../base44/shared/statement.js'
import React, { useEffect, useState } from 'react';
import { Loan } from '@/entities/all';
import { getCryptoPrices } from '@/functions/getCryptoPrices';
import { getMetalPrices } from '@/functions/getMetalPrices';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import CryptoLoanCard from '@/components/account/CryptoLoanCard';

export default function CryptoCollateralDashboard({ user }) {
  const ui = useUi();
  const [data, setData] = useState({ loans: [], prices: {}, loading: true, error: '' });
  const prices=currentPrices(data.prices,useFreshFx(data.fxAt)?data.fxAt:null)
  useEffect(() => {
    if (!user?.email) return;
    let active = true;
    async function load() {
      try {
        const [loans, crypto, metal, secured] = await Promise.all([
          Loan.filter({ $or:[{user_email:user.email},{created_by_id:user.id}], status: 'active' }, '-created_date'),
          getCryptoPrices({}),
          getMetalPrices().catch(() => null),
          base44.entities.SecuredLoan.filter({user_email:user.email,status:'active'},'-created_date'),
        ]);
        if (active) setData({ secured,fxAt:Date.parse(metal?.data?.forexUpdatedAt), loans: loans.filter(loan => ['BTC', 'ETH'].includes(String(loan.collateral_asset || '').toUpperCase().replace(/^CRYPTO_/, ''))), prices: { usd: 1, ...(metal?.data?.success ? metal.data.prices : {}), ...crypto.data.prices }, loading: false, error: '' });
      } catch (error) {
        if (active) setData(previous => ({ ...previous, prices: {}, loading: false, error: ui("无法获取最新贷款或市场报价，请稍后重试。") }));
      }
    }
    load();
    const interval = setInterval(load, 30000);
    return () => { active = false; clearInterval(interval); };
  }, [user?.email]);
  return (
    <Card className="bg-card shadow-sm">
      <CardHeader><CardTitle>{ui("抵押借款")}</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <Link className="text-teal-800 underline" to="/Lending">{ui("进入借贷中心 · 申请与结清")}</Link>
        {data.secured?.map(r=><p className="border-b py-2 text-sm" key={r.id}>{ui("已抵押")} {quantity(r.units,keyFor(r.group,r.symbol))} {r.symbol} {ui("· 应还")} {amountDue(r).toFixed(2)} USD</p>)}
        <h4 className="text-sm font-semibold">{ui("历史 BTC / ETH 借据")}</h4>
        {data.loading ? <p role="status" className="text-sm text-muted-foreground">{ui("正在读取贷款与市场报价…")}</p> : data.error ? <p role="alert" className="text-sm text-destructive">{data.error}</p> : ['BTC', 'ETH'].map(symbol => {
          const loans = data.loans.filter(loan => String(loan.collateral_asset).toUpperCase().replace(/^CRYPTO_/, '') === symbol);
          const total = loans.reduce((sum, loan) => sum + Number(loan.collateral_amount || 0), 0);
          return <section key={symbol} aria-label={`${symbol} 质押贷款`} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2"><h3 className="font-semibold text-foreground">{symbol} {ui("· 已质押")} {total.toLocaleString('en-US', { maximumFractionDigits: 8 })} {symbol}</h3><span className="text-sm text-muted-foreground">{loans.length} {ui("笔活跃贷款")}</span></div>
            {loans.length ? loans.map(loan => <CryptoLoanCard key={loan.id} loan={loan} symbol={symbol} prices={prices} />) : <p className="text-sm text-muted-foreground">{ui("暂无")} {symbol} {ui("质押贷款。")}</p>}
          </section>;
        })}
      </CardContent>
    </Card>
  );
}