import { useUi } from '@/components/common/LanguageProvider';
import React, { useEffect, useState } from 'react';
import { getMarketRankings } from '@/functions/getMarketRankings';
import RankingRows from '@/components/usstocks/RankingRows';
import RankingNavigation from '@/components/usstocks/RankingNavigation';

const periods = [['day', '每日'], ['week', '每周'], ['month', '每月'], ['ytd', '今年以来']];
export default function StockRanking({ view }) {
  const ui = useUi();
  const [period, setPeriod] = useState('day');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setData(null);
    getMarketRankings({ view, period }).then(({data:result})=>{
      if (!active) return
      if (!result?.asOf || (view==='popular' ? !result.rows?.length : !result.gainers || !result.losers)) throw Error()
      setData(result)
    }).catch(err=>{
      if (active) setError(err?.response?.status===401?ui("请先登录后查看排行。"):ui("暂时无法获取收盘数据，请稍后重试。"))
    }).finally(()=>{ if (active) setLoading(false) })
    return () => { active = false; };
  }, [view, period, refresh]);
  const full=data?.feed==='grouped'
  const scope=full?ui("美国上市证券（含 ETF）"):(ui("精选美股及 ETF ·") + " ")+data?.coverage+((" " + ui("只 ·")) + " ")+(data?.feed==='iex'?ui("仅 IEX 成交"):ui("SIP 综合行情"))
  return <main className="min-h-screen bg-slate-50 px-3 py-4 md:p-8"><div className="mx-auto max-w-6xl">
    <RankingNavigation />
    <h1 className="text-3xl font-bold text-slate-900">{view === 'popular' ? ui("热门证券排行") : ui("美股涨跌榜")}</h1>
    <p className="mt-2 mb-5 text-sm text-slate-600">{ui("美股收盘行情 · 美东时间")}</p>
    {view === 'movers' && <div className="flex flex-wrap gap-2 mb-5">{periods.map(([key, text]) => <button key={key} type="button" onClick={() => setPeriod(key)} aria-pressed={period === key} className={`rounded-lg px-3 py-2 text-sm ${period === key ? 'bg-primary text-primary-foreground' : 'bg-white text-slate-700 border'}`}>{ui(text)}</button>)}</div>}
    {loading ? <p role="status" className="rounded-xl bg-white p-6">{ui("正在加载市场数据…")}</p> : error ? <div role="alert" className="rounded-xl bg-white p-6 text-red-600">{error}<button className="ml-4 underline" onClick={() => setRefresh(n => n + 1)}>{ui("重试")}</button></div> : <>
      <div className="mb-4 rounded-xl border bg-white px-4 py-3 text-sm text-slate-600">
        <p className="font-semibold text-slate-900">{scope}</p>
        <p>{data.asOf} {ui("收盘")}{data.baseline && ((" " + ui("· 对比")) + " ")+data.baseline} {ui("· 股价 ≥ $1")}</p>
        <p>{view==='popular'?ui("按成交量与加权均价估算当日成交额。"):(full?ui("最新交易日成交量 ≥ 100 万股。"):'')+ui("涨跌幅按拆股调整后的收盘价计算。")}</p>
        {!full&&<p className="text-amber-800">{ui("全市场数据暂不可用，当前仅在上述样本内排名。")}</p>}
      </div>
      {view === 'popular' ? <section className="rounded-xl bg-white shadow-sm overflow-hidden"><h2 className="p-4 font-semibold">{ui("成交额排行 ·")} {data.rows.length} {ui("只")}</h2><RankingRows rows={data.rows} mode="popular" /></section> : <div className="grid gap-6 lg:grid-cols-2"><section className="rounded-xl bg-white shadow-sm overflow-hidden"><h2 className="p-4 font-semibold">{ui("涨幅榜 ·")} {data.gainers.length} {ui("只")}</h2><RankingRows rows={data.gainers} mode="movers" /></section><section className="rounded-xl bg-white shadow-sm overflow-hidden"><h2 className="p-4 font-semibold">{ui("跌幅榜 ·")} {data.losers.length} {ui("只")}</h2><RankingRows rows={data.losers} mode="movers" /></section></div>}
    </>}
  </div></main>;
}