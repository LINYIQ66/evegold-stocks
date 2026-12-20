import { useUi } from '@/components/common/LanguageProvider';
import { AssetMark } from '@/components/common/MobileNav'
import {kind} from '../../../base44/shared/statement.js'
import React, { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, TrendingDown, RefreshCw, Star, X } from "lucide-react";
import { getStockPrices } from "@/functions/getStockPrices";
import { getAlpacaPrices } from "@/functions/getAlpacaPrices";
import {base44} from '@/api/base44Client'
import StockSearch from "./StockSearch";
import StockQuoteMetrics from "./StockQuoteMetrics";
import { rankStocks } from "@/lib/portfolio";

// Default stock list — dynamically updated from backend
const DEFAULT_STOCKS = [
{ symbol: "AAPL", name: "Apple" },
{ symbol: "MSFT", name: "Microsoft" },
{ symbol: "NVDA", name: "NVIDIA" },
{ symbol: "AMZN", name: "Amazon" },
{ symbol: "GOOGL", name: "Alphabet" },
{ symbol: "META", name: "Meta" },
{ symbol: "TSLA", name: "Tesla" },
{ symbol: "AMD", name: "AMD" },
{ symbol: "INTC", name: "Intel" },
{ symbol: "SNDK", name: "SanDisk" },
{ symbol: "MU", name: "Micron" },
{ symbol: "MSTR", name: "MicroStrategy" },
{ symbol: "PLTR", name: "Palantir" },
{ symbol: "HOOD", name: "Robinhood" },
{ symbol: "NFLX", name: "Netflix" },
{ symbol: "ORCL", name: "Oracle" },
{ symbol: "COIN", name: "Coinbase" },
{ symbol: "BABA", name: "Alibaba" },
{ symbol: "OPENAI", name: "OpenAI" },
{ symbol: "CRWV", name: "CoreWeave" },
{ symbol: "SPCX", name: "SpaceX" },
{ symbol: "SKHY", name: "SK Hynix" }];


export { DEFAULT_STOCKS as US_STOCKS };

export default function StockMarketOverview({ onStockClick, selectedSymbol, onAllPricesUpdate, user }) {
  const ui = useUi();
  const [prices, setPrices] = useState({});
  const [mode, setMode] = useState(0);
  const [updated, setUpdated] = useState('');
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const [loading, setLoading] = useState(true);
  const [saveError,setSaveError]=useState(false)
  const [addedStocks, setAddedStocks] = useState([]);
  const intervalRef = useRef(null);

  // Load added stocks from user profile (fallback to localStorage for guests)
  useEffect(() => {
    if (user?.stock_watchlist) {
      setAddedStocks(user.stock_watchlist);
    } else {
      try {
        const stored = JSON.parse(localStorage.getItem('addedStocks') || '[]');
        setAddedStocks(stored);
      } catch (e) {
        setAddedStocks([]);
      }
    }
  }, [user]);

  const handleAddStock = async (stock) => {
    const updated = [...addedStocks, { symbol: stock.symbol, name: stock.name }];
    setSaveError(false);setAddedStocks(updated);
    if (user) {
      try {
        await base44.auth.updateMe({ stock_watchlist: updated });
      } catch (e) {

        setAddedStocks(addedStocks);setSaveError(true);return
      }} else {
      localStorage.setItem('addedStocks', JSON.stringify(updated));
    }
    onStockClick(stock.symbol)
  };

  const handleRemoveStock = async (symbol) => {
    const updated = addedStocks.filter((s) => s.symbol !== symbol);
    setSaveError(false);setAddedStocks(updated);
    if (user) {
      try {
        await base44.auth.updateMe({ stock_watchlist: updated });
      } catch (e) {

        setAddedStocks(addedStocks);setSaveError(true);return
      }} else {
      localStorage.setItem('addedStocks', JSON.stringify(updated));
    }
  };

  // Combined stock list: defaults + user-added (deduped)
  const allStocks = [
  ...DEFAULT_STOCKS,
  ...addedStocks.filter((s) => !DEFAULT_STOCKS.some((d) => d.symbol === s.symbol))];


  const loadPrices = async () => {
    const id = ++generation.current;
    setLoading(true);

    const addedSymbols = addedStocks.
    filter((s) => !DEFAULT_STOCKS.some((d) => d.symbol === s.symbol)).
    map((s) => s.symbol);
    const KNOWN_NON_STOCKS = new Set(["usd", "usdt", "gold", "silver", "platinum", "palladium", "eve"]);
    const heldCustomStocks = Object.keys(user?.wallet_balances || {}).
    filter((k) => !k.startsWith("frozen_") && !k.startsWith("crypto_")).
    filter((k) => !KNOWN_NON_STOCKS.has(k.toLowerCase()) && kind(k)==="stock").
    filter((k) => (user.wallet_balances[k] || 0) > 0).
    filter((k) => !DEFAULT_STOCKS.some((d) => d.symbol === k.toUpperCase())).
    map((k) => k.toUpperCase());
    const customSymbols = [...new Set([...addedSymbols, ...heldCustomStocks])];

    const publish = (updates) => {
      if (id !== generation.current) return;
      if (!updates || !Object.keys(updates).length) throw new Error("Missing quotes");
      setPrices((previous) => ({ ...previous, ...updates }));
      if (onAllPricesUpdate) onAllPricesUpdate(updates);
    };

    const defaultRequest = getStockPrices({}).
    then((res) => publish(res?.data?.prices || {}));
    const customRequest = customSymbols.length > 0 ?
    getAlpacaPrices({ symbols: customSymbols.join(',') }).
    then((res) => publish(res?.data?.prices || {})) :
    Promise.resolve();

    const results = await Promise.allSettled([defaultRequest, customRequest]);
    if (id !== generation.current) return;
    const failed = results.some(result => result.status === 'rejected');
    setFailed(failed);
    if (!failed) setUpdated(new Date().toLocaleTimeString());
    setLoading(false);
  };

  useEffect(() => {
    loadPrices();
    const refresh = () => { if (!document.hidden) loadPrices(); };
    intervalRef.current = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      generation.current++;
      clearInterval(intervalRef.current);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [addedStocks, user?.wallet_balances]);

  return (
    <Card className="bg-white border-slate-200 shadow-sm h-full flex flex-col">
      <CardHeader className="p-4 pb-0 shrink-0">
        <CardTitle className="flex items-center gap-2 text-base">
          {ui("美股行情")}
          <span className="ml-auto text-xs font-normal text-slate-500" role="status">
            {failed ? ui("刷新不完整，可能为旧报价") : updated || (loading ? ui("刷新中") : '—')}
          </span>
          <button className="p-2 rounded-lg hover:bg-slate-100" aria-label={ui("刷新行情")} disabled={loading} onClick={loadPrices}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </CardTitle>
        <div className="flex bg-slate-100 rounded-lg p-1">
          {['默认','涨幅优先','跌幅优先'].map((label,i) => {
            const value = [0,1,-1][i];
            return <button key={label} aria-pressed={mode === value} onClick={() => setMode(value)}
              className="flex-1 py-2 text-xs rounded-md text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-900 aria-pressed:shadow-sm">{label}</button>;
          })}
        </div>
      </CardHeader>
      <CardContent className="flex-1 overflow-y-auto px-3 py-2 min-h-0">
        <div className="mb-2">
          {saveError&&<p role="alert" className="text-sm text-red-700">{ui("未能保存自选列表，请刷新核对。")}</p>}
          <StockSearch onAdd={handleAddStock} addedSymbols={allStocks.map((s) => s.symbol)} />
        </div>
        <div className="space-y-1">
          {rankStocks(allStocks, prices, mode).map((stock) => {
            const isCustom = !DEFAULT_STOCKS.some((d) => d.symbol === stock.symbol);
            const data = prices[stock.symbol];
            const isPositive = data ? data.change >= 0 : true;
            const isSelected = selectedSymbol === stock.symbol;

            return (
              <div
                key={stock.symbol}
                onClick={() => onStockClick(stock.symbol)}
                className={`px-3 py-2 rounded-lg cursor-pointer transition-all duration-150 ${
                isSelected ?
                "bg-gradient-to-r from-slate-900 to-teal-900 text-white shadow" :
                "bg-white hover:bg-teal-50 border-b border-slate-100"}`
                }>
                
                <div className="flex items-center justify-between gap-3">
                  <AssetMark symbol={stock.symbol}/>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <button type="button" aria-label={stock.symbol+(" " + ui("资产详情"))} className={`font-semibold text-sm leading-tight ${isSelected ? "text-white" : "text-slate-900"}`}>
                        {stock.symbol}
                      </button>
                      {isCustom &&
                      <Star className={`w-3 h-3 flex-shrink-0 ${isSelected ? "text-yellow-300" : "text-yellow-500"}`} fill="currentColor" />
                      }
                    </div>
                    <p className={`text-xs truncate mt-0.5 ${isSelected ? "text-blue-100" : "text-slate-400"}`}>
                      {data?.name || stock.name}
                    </p>
                  </div>
                  <div className="flex items-start gap-1 flex-shrink-0">
                    <div className="text-right">
                      {data?.price ?
                      <>
                          <p className={`font-bold text-base leading-tight ${isSelected ? "text-white" : "text-slate-900"}`}>
                            ${Number(data.price).toFixed(2)}
                          </p>
                          <div className={`flex items-center gap-0.5 justify-end text-xs font-semibold mt-1 ${
                        isSelected ? "text-blue-100" : isPositive ? "text-green-600" : "text-red-500"}`
                        }>
                            {!Number.isFinite(data.change) ? null : isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            {Number.isFinite(data.change) ? (isPositive ? "+" : "") + data.change.toFixed(2) + "%" : "—"}
                          </div>
                        </> :

                      <p className={`text-xs ${loading ? "text-slate-400 animate-pulse" : "text-slate-400"}`}>
                          {loading ? ui("Loading...") : "—"}
                        </p>
                      }
                    </div>
                    {isCustom &&
                    <button
                      onClick={(e) => {e.stopPropagation();handleRemoveStock(stock.symbol);}}
                      className={`p-1 rounded transition-colors ${
                      isSelected ? "text-white/70 hover:text-white hover:bg-white/20" : "text-slate-400 hover:text-red-500 hover:bg-red-50"}`
                      }
                      title={ui("移除")}>
                      
                        <X className="w-3.5 h-3.5" />
                      </button>
                    }
                  </div>
                </div>
                {isSelected && data?.price > 0 && <StockQuoteMetrics data={data} isSelected={isSelected} />}
              </div>);

          })}
        </div>
      </CardContent>
    </Card>);

}