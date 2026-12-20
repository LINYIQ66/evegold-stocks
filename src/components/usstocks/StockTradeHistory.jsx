import { useUi } from '@/components/common/LanguageProvider';
import {cashText} from '../../../base44/shared/statement.js'
import {activity} from '../../../base44/shared/statement.js'
import {Link} from 'react-router-dom'
import {assetUrl} from '@/lib/assetDesk'
import React, { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { History, TrendingUp, TrendingDown, ArrowUpRight, ArrowDownRight, ChevronDown, ChevronUp } from "lucide-react";
import { format } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";

const CURRENCIES = new Set(['usdt', 'usd']);
const NON_STOCKS = new Set(['gold', 'silver', 'platinum', 'palladium', 'eve', 'eur', 'gbp', 'aud', 'nzd', 'jpy', 'hkd', 'twd', 'cad', 'aed', 'sgd', 'cnh', 'inr', 'myr', 'thb', 'vnd', 'idr', 'lak']);

const DISPLAY_NAMES = {
  aapl: "Apple", msft: "Microsoft", nvda: "NVIDIA", amzn: "Amazon",
  googl: "Alphabet", meta: "Meta", tsla: "Tesla", amd: "AMD",
  intc: "Intel", sndk: "SanDisk", mu: "Micron", mstr: "MicroStrategy",
  pltr: "Palantir", hood: "Robinhood", nflx: "Netflix", orcl: "Oracle",
  coin: "Coinbase", baba: "Alibaba", openai: "OpenAI", crwv: "CoreWeave"
};

export default function StockTradeHistory({ transactions = [], prices = {} }) {
  const ui = useUi();
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState("all"); // "all" | "buy" | "sell"

  const stockTrades = useMemo(() => {
    return transactions
      .filter(t => t.transaction_type === "swap" && t.status === "completed")
      .filter(t => {
        const toKey = (t.to_asset || "").toLowerCase();
        const fromKey = (t.from_asset || "").toLowerCase();
        return (CURRENCIES.has(fromKey) && !CURRENCIES.has(toKey) && !NON_STOCKS.has(toKey) && !toKey.startsWith('crypto_')) || (CURRENCIES.has(toKey) && !CURRENCIES.has(fromKey) && !NON_STOCKS.has(fromKey) && !fromKey.startsWith('crypto_'));
      })
      .map(t => {
        const toKey = (t.to_asset || "").toLowerCase();
        const fromKey = (t.from_asset || "").toLowerCase();
        const isBuy = CURRENCIES.has(fromKey);
        const symbol = isBuy ? toKey : fromKey;
        const price = t.exchange_rate;
        const shares = activity(t).units
        const fee = t.fee_usd ?? null;
        return {
          id: t.id,
          side: isBuy ? "buy" : "sell",
          symbol: symbol.toUpperCase(),
          name: prices[symbol.toUpperCase()]?.name || DISPLAY_NAMES[symbol] || symbol.toUpperCase(),
          shares,
          price,
          amount: t.amount_usd,
          fee,
          currency: isBuy ? (t.from_asset || "USDT").toUpperCase() : (t.to_asset || "USDT").toUpperCase(),
          date: activity(t).posted,
        };
      }).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  }, [transactions, prices]);

  const filtered = filter === "all" ? stockTrades : stockTrades.filter(t => t.side === filter);
  const visible = expanded ? filtered : filtered.slice(0, 5);

  if (stockTrades.length === 0) return null;

  const totalBought = stockTrades.filter(t => t.side === "buy").reduce((s, t) => s + t.amount, 0);
  const totalSold = stockTrades.filter(t => t.side === "sell").reduce((s, t) => s + t.amount, 0);
  const totalFees = stockTrades.some(t=>t.fee==null)?null:stockTrades.reduce((s,t)=>s+t.fee,0);

  return (
    <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <History className="w-4 h-4 text-indigo-500" />
            {ui("近期交易 · USD 等值")}
            <Badge className="bg-indigo-100 text-indigo-700 text-xs">{stockTrades.length} {ui("笔交易")}</Badge>
          </CardTitle>

          {/* Filter tabs */}
          <div className="flex rounded-lg overflow-hidden border border-slate-200 text-xs">
            {[["all", "全部"], ["buy", "买入"], ["sell", "卖出"]].map(([val, label]) => (
              <button
                key={val}
                onClick={() => setFilter(val)}
                className={`px-3 py-1.5 font-medium transition-all ${
                  filter === val
                    ? val === "sell" ? "bg-red-500 text-white" : val === "buy" ? "bg-green-500 text-white" : "bg-blue-600 text-white"
                    : "bg-white text-slate-500 hover:bg-slate-50"
                }`}
              >
                {ui(label)}
              </button>
            ))}
          </div>
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-3 gap-3 mt-2">
          <div className="bg-green-50 rounded-lg px-3 py-2 text-center">
            <p className="text-xs text-slate-500">{ui("买入支出")}</p>
            <p className="text-sm font-bold text-green-700">${totalBought.toFixed(2)}</p>
          </div>
          <div className="bg-red-50 rounded-lg px-3 py-2 text-center">
            <p className="text-xs text-slate-500">{ui("卖出毛额")}</p>
            <p className="text-sm font-bold text-red-600">${totalSold.toFixed(2)}</p>
          </div>
          <div className="bg-slate-50 rounded-lg px-3 py-2 text-center">
            <p className="text-xs text-slate-500">{ui("已含费用")}</p>
            <p className="text-sm font-bold text-slate-600">{totalFees==null?ui("待核对"):'USD '+cashText(totalFees)}</p>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-3 pt-0">
        {filtered.length === 0 ? (
          <div className="text-center py-6 text-slate-400 text-sm">{ui("暂无符合条件的交易记录")}</div>
        ) : (
          <>
            <div className="space-y-2">
              <AnimatePresence>
                {visible.map((trade, i) => (
                  <motion.div
                    key={trade.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ delay: i * 0.03 }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors"
                  >
                    {/* Side icon */}
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                      trade.side === "buy" ? "bg-green-100" : "bg-red-100"
                    }`}>
                      {trade.side === "buy"
                        ? <TrendingUp className="w-4 h-4 text-green-600" />
                        : <TrendingDown className="w-4 h-4 text-red-500" />}
                    </div>

                    {/* Stock info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link className="font-bold text-teal-900 text-sm" to={assetUrl(trade.symbol)}>{trade.symbol} ↗</Link>
                        <Badge className={`text-xs px-1.5 py-0 ${trade.side === "buy" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"}`}>
                          {trade.side === "buy" ? ui("买入") : ui("卖出")}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-400 truncate">{trade.name}</p>
                    </div>

                    {/* Shares & price */}
                    <div className="text-right text-xs text-slate-500 hidden sm:block">
                      <div>{trade.shares!=null?String(trade.shares)+(" " + ui("股")):ui("数量待核")}</div>
                      <div>@ {trade.price>0?cashText(trade.price):ui("待核")}</div>
                    </div>

                    {/* Amount */}
                    <div className="text-right flex-shrink-0">
                      <div className={`font-semibold text-sm flex items-center gap-0.5 justify-end ${
                        trade.side === "buy" ? "text-slate-700" : "text-green-600"
                      }`}>
                        {trade.side === "sell" && <ArrowUpRight className="w-3.5 h-3.5" />}
                        {trade.side === "buy" && <ArrowDownRight className="w-3.5 h-3.5 text-slate-400" />}
                        {trade.side==='buy'?ui("支付"):ui("净收")} {trade.amount==null||trade.side==='sell'&&trade.fee==null?ui("待核"):(trade.side==='sell'?trade.amount-trade.fee:trade.amount).toFixed(2)} {trade.currency}
                      </div>
                      <div className="text-xs text-slate-400">
                        {trade.date ? format(new Date(trade.date), "MMM d, HH:mm") : "—"}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {/* Show more / less */}
            {filtered.length > 5 && (
              <button
                onClick={() => setExpanded(e => !e)}
                className="mt-3 w-full flex items-center justify-center gap-1.5 text-xs text-blue-600 hover:text-blue-700 py-2 rounded-lg hover:bg-blue-50 transition-colors font-medium"
              >
                {expanded ? (
                  <><ChevronUp className="w-3.5 h-3.5" /> {ui("收起")}</>
                ) : (
                  <><ChevronDown className="w-3.5 h-3.5" /> {ui("查看全部")} {filtered.length} {ui("笔交易")}</>
                )}
              </button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}