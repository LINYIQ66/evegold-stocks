import AssetArt from '@/components/common/AssetArt';
import React, { useState, useEffect } from "react";
import { User, Transaction } from "@/entities/all";
import { getUserTransactions } from "@/functions/getUserTransactions";
import { executeStockTrade } from "@/functions/executeStockTrade";
import "@/components/common/Desk.css";
import { motion } from "framer-motion";

import StockChart from "../components/usstocks/StockChart";
import StockMarketOverview from "../components/usstocks/StockMarketOverview";
import StockTradeInterface from "../components/usstocks/StockTradeInterface";
import StockHoldings from "../components/usstocks/StockHoldings";
import StockTradeHistory from "../components/usstocks/StockTradeHistory";
import USStocksFooter from "../components/usstocks/USStocksFooter";
import USStockPendingOrders from "../components/usstocks/USStockPendingOrders.jsx";
import RankingNavigation from "@/components/usstocks/RankingNavigation";
import TradableFunds from "@/components/usstocks/TradableFunds";
import UraniumHub from "@/components/usstocks/uranium/UraniumHub";
import { getAlpacaPrices } from "@/functions/getAlpacaPrices";

export default function USStocks() {
  const [selectedSymbol, setSelectedSymbol] = useState("AAPL");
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
    const balances = user?.wallet_balances || {};
    const symbols = [...new Set(Object.keys(balances).map(key => key.startsWith('frozen_') ? key.slice(7) : key).filter(key => !excluded.has(key) && !key.startsWith('crypto_') && ((balances[key] || 0) > 0 || (balances[`frozen_${key}`] || 0) > 0)))];
    if (!symbols.length) return;
    let active = true;
    getAlpacaPrices({ symbols: symbols.join(',') }).then(response => {
      if (active && response?.data?.prices) setAllPrices(previous => ({ ...previous, ...response.data.prices }));
    }).catch(() => {});
    return () => { active = false; };
  }, [user?.wallet_balances]);

  const livePrice = allPrices[selectedSymbol]?.price || null;

  /**
   * handleTrade is called with the already-computed calc object from StockTradeInterface.
   * BUY:  calc = { spent, fee, sharesReceived, execPrice }
   *       Deduct `spent` USDT, add `sharesReceived` shares
   * SELL: calc = { shares, gross, fee, netUsdt, execPrice }
   *       Deduct `shares` stock, add `netUsdt` USDT
   */
  const handleTrade = async (side, symbol, calc, currency = "USDT", orderType = "market") => {
    try {
      if (!user) return { success: false, error: "Please log in to trade." };

      const result = await executeStockTrade({
        version:user.updated_date,
        side,
        symbol,
        currency,
        orderType,
        spendAmount: side === "buy" ? calc.spent : undefined,
        shares: side === "buy" ? calc.sharesReceived : calc.shares,
        limitPrice: orderType === "limit" ? calc.execPrice : undefined,
      });
      const data = result.data;

      if (data.success) {
        if (data.newBalances) {
          setUser(current => current ? { ...current, wallet_balances: data.newBalances } : current);
        }
        refreshUser();
        loadTransactions();
        return { success: true, message: data.message };
      } else {
        await refreshUser();
        return { success: false, review:data.review, error: data.error };
      }
    } catch (error) {
      const rejected=error?.response?.status===400;
      return {success:false,review:!rejected,error:rejected?error.response.data.error:'无法确认订单状态，请先核对账单，勿重复提交。'};
    }
  };

  return (
    <div className="desk min-h-screen p-3 md:p-6">
      <div className="max-w-7xl mx-auto">
        <RankingNavigation />
        <header className="engraving rounded-2xl p-5 sm:px-7 mb-4">
          <p className="text-xs tracking-widest text-amber-200">EVEGOLD　/　US MARKETS</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-2">
            <h1 className="eve-title text-2xl font-semibold"><AssetArt page="USStocks" size={46}/>美股交易</h1>
            <strong className="text-xl">{selectedSymbol}　{livePrice ? '$' + livePrice.toFixed(2) : '—'}</strong>
            <a href="#stock-trade" className="rounded-lg bg-amber-200 text-slate-950 text-sm font-semibold px-4 py-2 hover:bg-amber-100">前往交易 ↓</a>
          </div>
          <p className="text-sm text-slate-200 mt-2">代币化美股 · 0.1% 手续费 · 以成交价为准</p>
        </header>

        {/* Chart + Market List */}
        <div className="grid lg:grid-cols-3 gap-4 mb-4">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="lg:col-span-2 min-w-0 h-[320px] sm:h-[420px]"
          >
            <StockChart symbol={selectedSymbol} />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, delay: 0.15 }}
            className="min-w-0 h-[420px] sm:h-[520px]"
          >
            <StockMarketOverview
              onStockClick={setSelectedSymbol}
              selectedSymbol={selectedSymbol}
              onAllPricesUpdate={(updates) => setAllPrices(previous => ({ ...previous, ...updates }))}
              user={user}
            />
          </motion.div>
        </div>

        {/* Trade Interface */}
        <div id="stock-trade" className="space-y-4 scroll-mt-20">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
          >
            <StockTradeInterface
              user={user}
              selectedSymbol={selectedSymbol}
              livePrice={livePrice}
              onTrade={handleTrade}
            />
          </motion.div>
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
              onSymbolClick={setSelectedSymbol}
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

        <TradableFunds onSelect={setSelectedSymbol} onPrices={(quotes) => setAllPrices(previous => ({ ...previous, ...quotes }))} />

        <UraniumHub onSelect={setSelectedSymbol} onPrices={(quotes) => setAllPrices(previous => ({ ...previous, ...quotes }))} />

        {/* Footer */}
        <USStocksFooter />
      </div>
    </div>
  );
}