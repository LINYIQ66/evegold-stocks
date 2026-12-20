import { useUi } from '@/components/common/LanguageProvider';
import StockPicker from '@/components/usstocks/StockPicker'
import {useNavigate,useSearchParams} from 'react-router-dom'
import {assetUrl,instrument} from '@/lib/assetDesk'
import AssetArt from '@/components/common/AssetArt';
import React, { useState, useEffect } from "react";
import { User, Transaction } from "@/entities/all";
import { getUserTransactions } from "@/functions/getUserTransactions";
import "@/components/common/Desk.css";
import { motion } from "framer-motion";

import StockChart from "../components/usstocks/StockChart";
import StockMarketOverview from "../components/usstocks/StockMarketOverview";
import StockHoldings from "../components/usstocks/StockHoldings";
import StockTradeHistory from "../components/usstocks/StockTradeHistory";
import USStocksFooter from "../components/usstocks/USStocksFooter";
import USStockPendingOrders from "../components/usstocks/USStockPendingOrders.jsx";
import RankingNavigation from "@/components/usstocks/RankingNavigation";
import TradableFunds from "@/components/usstocks/TradableFunds";
import UraniumHub from "@/components/usstocks/uranium/UraniumHub";
import { getAlpacaPrices } from "@/functions/getAlpacaPrices";

export default function USStocks() {
  const ui = useUi();
  const [params]=useSearchParams()
  const initial=instrument(params.get('symbol'))
  const selectedSymbol=initial?.type==='stock'?initial.symbol:'AAPL'
  const navigate=useNavigate()
  const openAsset=symbol=>navigate(assetUrl(symbol))
  const [user, setUser] = useState(null);
  const [allPrices, setAllPrices] = useState({});
  const [transactions, setTransactions] = useState([]);

  const refreshUser = async () => {
    try {
      const u = await User.me();
      setUser(u);
    } catch {}
  };

  const loadTransactions = async () => {
    try {
      const result = await getUserTransactions({});
      setTransactions(result?.data?.transactions || []);
    } catch {}
  };

  useEffect(() => {
    const sync=()=>{if(!document.hidden) void refreshUser()}
    window.addEventListener('focus',sync)
    document.addEventListener('visibilitychange',sync)
    return ()=>{window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync)}
  }, [])

  useEffect(() => {
    refreshUser();
    loadTransactions();

    const unsubscribe = Transaction.subscribe((event) => {
      if (event.type === "update" && event.data?.status === "completed") {
        refreshUser();
        loadTransactions();
      }
    });
    return unsubscribe;
  }, []);

  // Price all held funds and custom stocks, including holdings outside the visible fund page.
  useEffect(() => {
    const excluded = new Set(['usd', 'usdt', 'eve', 'gold', 'silver', 'platinum', 'palladium', 'eur', 'gbp', 'aud', 'nzd', 'jpy', 'hkd', 'twd', 'cad', 'aed', 'sgd', 'cnh', 'inr', 'myr', 'thb', 'vnd', 'idr', 'lak']);
    const balances = {...user?.wallet_balances};
    for(const [k,n] of Object.entries(user?.locked_balances||{}))balances[k]=(balances[k]||0)+n;
    const symbols = [...new Set(Object.keys(balances).map(key => key.startsWith('frozen_') ? key.slice(7) : key).filter(key => !excluded.has(key) && !key.startsWith('crypto_') && ((balances[key] || 0) > 0 || (balances[`frozen_${key}`] || 0) > 0)))];
    if (!symbols.length) return;
    let active = true;
    getAlpacaPrices({ symbols: symbols.join(',') }).then(response => {
      if (active && response?.data?.prices) setAllPrices(previous => ({ ...previous, ...response.data.prices }));
    }).catch(() => {});
    return () => { active = false; };
  }, [user?.wallet_balances,user?.locked_balances]);

  const [showChart,setShowChart]=useState(false)
  const livePrice = allPrices[selectedSymbol]?.price || null;

  return (
    <div className="desk min-h-screen p-3 md:p-6">
      <div className="max-w-7xl mx-auto">
        <RankingNavigation />
        <header className="eve-stock-head engraving rounded-2xl p-5 sm:px-7 mb-4">
          <p className="text-xs tracking-widest text-amber-200">EVEGOLD　/　US MARKETS</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-2">
            <h1 className="eve-title text-2xl font-semibold"><AssetArt page="USStocks" size={46}/>{ui("美股交易")}</h1>
            <button aria-label={selectedSymbol+(" " + ui("详情"))} onClick={()=>openAsset(selectedSymbol)} className="text-xl font-bold underline underline-offset-4"><span className="hidden md:inline">{selectedSymbol}　</span>{livePrice ? '$' + livePrice.toFixed(2) : '—'}</button>
            <StockPicker user={user} symbol={selectedSymbol} overview/>
            <button className="md:hidden ml-auto text-sm rounded-xl bg-white/15 px-3 py-2" aria-expanded={showChart} onClick={()=>setShowChart(!showChart)}>{showChart?ui("收起走势"):ui("走势图")}</button>
          </div>
          <p className="text-sm text-slate-200 mt-2">{ui("选择下方代码，查看资产介绍、持仓并交易 · 0.1% 手续费")}</p>
        </header>

        {/* Chart + Market List */}
        <div className="grid lg:grid-cols-3 gap-4 mb-4">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className={showChart?"lg:col-span-2 min-w-0 h-[320px]":"hidden md:block lg:col-span-2 min-w-0 h-[420px]"}
          >
            <StockChart symbol={selectedSymbol} />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, delay: 0.15 }}
            className="min-w-0 h-[clamp(390px,54dvh,530px)] sm:h-[520px]"
          >
            <StockMarketOverview
              onStockClick={openAsset}
              selectedSymbol={selectedSymbol}
              onAllPricesUpdate={(updates) => setAllPrices(previous => ({ ...previous, ...updates }))}
              user={user}
            />
          </motion.div>
        </div>

        {/* Trade Interface */}
        <div id="stock-trade" className="space-y-4 scroll-mt-20">

          <USStockPendingOrders
            transactions={transactions}
            onRefresh={() => { refreshUser(); loadTransactions(); }}
            livePrice={livePrice}
            allPrices={allPrices}
          />

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.25 }}
          >
            <StockHoldings
              user={user}
              prices={allPrices}
              onSymbolClick={openAsset}
              transactions={transactions}
            />
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3 }}
          >
            <StockTradeHistory transactions={transactions} prices={allPrices} />
          </motion.div>
        </div>

        <TradableFunds onSelect={openAsset} onPrices={(quotes) => setAllPrices(previous => ({ ...previous, ...quotes }))} />

        <UraniumHub onSelect={openAsset} onPrices={(quotes) => setAllPrices(previous => ({ ...previous, ...quotes }))} />

        {/* Footer */}
        <USStocksFooter />
      </div>
    </div>
  );
}