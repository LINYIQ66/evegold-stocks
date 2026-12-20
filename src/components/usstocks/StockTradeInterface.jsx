import { useUi } from '@/components/common/LanguageProvider';
import {cashText} from '../../../base44/shared/statement.js'
import { availableQuantity,quantity } from '../../../base44/shared/statement.js';
import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle, TrendingUp, TrendingDown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { getAlpacaPrices } from "@/functions/getAlpacaPrices";

const FEE_RATE = 0.001; // 0.1%
const SPREAD = 0.003;   // 0.3% bid/ask spread

export default function StockTradeInterface({ user, selectedSymbol, livePrice: livePriceProp, onTrade }) {
  const ui = useUi();
  const [side, setSide] = useState("buy");
  const [orderType, setOrderType] = useState("market");
  const [fetchedPrice, setFetchedPrice] = useState(null);

  useEffect(() => {
    let active = true;
    setFetchedPrice(null);
    if (!livePriceProp) {
      getAlpacaPrices({ symbols: selectedSymbol }).then(res => {
        const p = res?.data?.prices?.[selectedSymbol]?.price;
        if (active && p > 0) setFetchedPrice({symbol: selectedSymbol, price: p});
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [selectedSymbol, livePriceProp]);

  const livePrice = livePriceProp || (fetchedPrice?.symbol === selectedSymbol ? fetchedPrice.price : null);

  // BUY inputs: amount to spend (USD/USDT) AND quantity (shares) — linked
  const [enteredSpend, setSpendAmount] = useState("");   // how much currency to pay
  const [enteredShares, setBuyShares] = useState("");        // how many shares to buy

  // SELL inputs: shares to sell AND price per share (for limit; display only for market)
  const [sellShares, setSellShares] = useState("");
  const [limitPrice, setLimitPrice] = useState("");

  const [currency, setCurrency] = useState("USDT");
  const [result, setResult] = useState(null);
  const [isTrading, setIsTrading] = useState(false);
  // track which input was last edited to avoid circular updates
  const [lastBuyEdit, setLastBuyEdit] = useState("spend"); // "spend" | "shares"

  useEffect(() => {
    setSpendAmount(''); setBuyShares(''); setSellShares(''); setLimitPrice(''); setResult(null);
  }, [selectedSymbol]);

  const usdtBalance = user?.wallet_balances?.usdt || 0;
  const usdBalance = user?.wallet_balances?.usd || 0;
  const stockBalance = user?.wallet_balances?.[selectedSymbol.toLowerCase()] || 0;
  // Available = actual balance (frozen funds are already deducted when limit order is placed)
  const payBalance = currency === "USDT" ? usdtBalance : usdBalance;

  const midPrice = orderType === "market"
    ? (livePrice || 0)
    : (parseFloat(limitPrice) || 0);
  // Market orders include the spread; a limit price is already the customer's
  // maximum buy price or minimum sell price and must not be adjusted again.
  const execPrice = orderType === "limit"
    ? midPrice
    : side === "buy"
      ? midPrice * (1 + SPREAD)
      : midPrice * (1 - SPREAD);

  // Always recalculate the linked field from this render's quote.
  const spendAmount = lastBuyEdit==='spend' ? enteredSpend :
    enteredShares && execPrice>0 ? (Number(enteredShares)*execPrice/(1-FEE_RATE)).toFixed(2) : ''
  const handleSpendChange = val => {setSpendAmount(val);setLastBuyEdit('spend')}
  const handleBuySharesChange = val => {setBuyShares(val);setLastBuyEdit('shares')}
  const handleLimitPriceChange = setLimitPrice

  // ---- BUY calc ----
  const calcBuy = () => {
    const spent = parseFloat(spendAmount) || 0;
    if (spent <= 0 || execPrice <= 0) return null;
    const fee = spent * FEE_RATE;
    return { spent, fee, sharesReceived: (spent - fee) / execPrice, execPrice };
  };

  // ---- SELL calc ----
  const calcSell = () => {
    const shares = parseFloat(sellShares) || 0;
    if (shares <= 0 || execPrice <= 0) return null;
    const gross = shares * execPrice;
    const fee = gross * FEE_RATE;
    const netUsdt = gross - fee;
    return { shares, gross, fee, netUsdt, execPrice };
  };

  const calc = side === "buy" ? calcBuy() : calcSell();

  const EPSILON = 1e-9;
  const isInsufficientBuy = side === "buy" && (parseFloat(spendAmount) || 0) > payBalance + EPSILON;
  const isInsufficientSell = side === "sell" && (parseFloat(sellShares) || 0) > stockBalance + EPSILON;
  const isInsufficient = isInsufficientBuy || isInsufficientSell;
  const isLimitPriceInvalid = orderType === "limit" && (parseFloat(limitPrice) || 0) <= 0;
  const isDisabled = result?.review || !calc || isInsufficient || isTrading || isLimitPriceInvalid || !execPrice;

  const handleTrade = async () => {
    if (isDisabled) return;
    setIsTrading(true);
    setResult(null);
    const res = await onTrade(side, selectedSymbol, calc, currency, orderType);
    setResult(res);
    setIsTrading(false);
    if (res.success) {
      setSpendAmount(""); setBuyShares(""); setSellShares("");
      setTimeout(() => setResult(null), 4000);
    }
  };

  const setPercentageBuy = (pct) => {
    handleSpendChange((Math.floor(payBalance*pct+1e-9)/100).toFixed(2));
  };

  const setPercentageSell = (pct) => {
    setSellShares(((stockBalance * pct / 100)).toFixed(6));
  };

  const switchSide = (newSide) => {
    setSide(newSide);
    setSpendAmount(""); setBuyShares(""); setSellShares("");
    setResult(null);
    setCurrency("USDT");
  };

  return (
    <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-2xl">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-slate-900">
          <span>{ui("交易")} {selectedSymbol}</span>
          <div className="text-right">
            {livePrice ? (
              <>
                <span className="text-xl font-bold text-slate-900">${cashText(livePrice)}</span>
                <div className="flex gap-2 justify-end mt-0.5">
                  <span className="text-xs text-green-600">{ui("买 $")}{(livePrice * (1 + SPREAD)).toFixed(2)}</span>
                  <span className="text-xs text-red-600">{ui("卖 $")}{(livePrice * (1 - SPREAD)).toFixed(2)}</span>
                </div>
              </>
            ) : (
              <span className="text-sm text-slate-400 animate-pulse">{ui("行情加载中...")}</span>
            )}
            <p className="text-xs text-slate-400 font-normal">{ui("市场价格 · 含0.3%点差")}</p>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">

        {/* Buy / Sell Toggle */}
        <div className="flex rounded-lg overflow-hidden border border-slate-200">
          <button
            onClick={() => switchSide("buy")}
            className={`flex-1 py-2.5 text-sm font-semibold transition-all flex items-center justify-center gap-1 ${
              side === "buy" ? "bg-green-500 text-white" : "bg-white text-slate-500 hover:bg-green-50"
            }`}
          >
            <TrendingUp className="w-4 h-4" /> {ui("买入")}
          </button>
          <button
            onClick={() => switchSide("sell")}
            className={`flex-1 py-2.5 text-sm font-semibold transition-all flex items-center justify-center gap-1 ${
              side === "sell" ? "bg-red-500 text-white" : "bg-white text-slate-500 hover:bg-red-50"
            }`}
          >
            <TrendingDown className="w-4 h-4" /> {ui("卖出")}
          </button>
        </div>

        {/* Market / Limit Toggle */}
        <div className="flex gap-2">
          {["market", "limit"].map(type => (
            <button
              key={type}
              onClick={() => { setOrderType(type); setLimitPrice(""); setBuyShares(""); setSpendAmount(""); setSellShares(""); setResult(null); }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-md border transition-all capitalize ${
                orderType === type
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-slate-500 border-slate-200 hover:border-blue-300"
              }`}
            >
              {type === "market" ? ui("市价单") : ui("限价单")}
            </button>
          ))}
        </div>

        {/* Limit Price Input (shown for both buy and sell) */}
        {orderType === "limit" && (
          <div className="space-y-1">
            <Label className="text-sm text-slate-700">
              {side === "buy" ? ui("限价买入价格") : ui("限价卖出价格")} (USD)
            </Label>
            <Input
              type="number"
              placeholder={livePrice ? `如 ${cashText(livePrice)}` : ui("输入限价")}
              value={limitPrice}
              onChange={e => handleLimitPriceChange(e.target.value)}
              min="0"
            />
            <p className="text-xs text-slate-400">{ui("当前市价:")} {livePrice ? `$${cashText(livePrice)}` : "—"}</p>
          </div>
        )}

        {/* Market price display (read-only) */}
        {orderType === "market" && (
          <div className="flex items-center justify-between px-3 py-2 bg-blue-50 rounded-lg border border-blue-100">
            <span className="text-xs text-blue-600 font-medium">{side === "buy" ? ui("买入价(Ask)") : ui("卖出价(Bid)")}</span>
            <span className="text-sm font-bold text-blue-700">
              {execPrice > 0 ? `$${cashText(execPrice)}` : "—"}
            </span>
          </div>
        )}

        {/* ===== BUY SECTION ===== */}
        {side === "buy" && (
          <>
            {/* Currency selector */}
            <div className="flex gap-2">
              {["USDT", "USD"].map(c => (
                <button
                key={c}
                onClick={() => { setCurrency(c); setSpendAmount(""); setBuyShares(""); }}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md border transition-all ${
                  currency === c
                    ? "bg-slate-800 text-white border-slate-800"
                    : "bg-white text-slate-500 border-slate-200 hover:border-slate-400"
                }`}
                >
                {ui("用")} {c} {ui("支付")}
                </button>
              ))}
            </div>

            {/* Spend Amount */}
            <div className="space-y-1">
              <div className="flex justify-between text-sm">
                <Label className="text-slate-700">{ui("支付金额 (")}{currency})</Label>
                <span className="text-slate-500">{ui("余额:")} {availableQuantity(payBalance,currency)} {currency}</span>
              </div>
              <Input
                type="number"
                placeholder="0.00"
                value={spendAmount}
                onChange={e => handleSpendChange(e.target.value)}
                className={`text-base ${isInsufficientBuy ? "border-red-400 focus-visible:ring-red-300" : ""}`}
                min="0"
              />
              <div className="flex gap-1.5">
                {[25, 50, 75, 100].map(pct => (
                  <Button key={pct} variant="outline" size="sm" onClick={() => setPercentageBuy(pct)}
                    className="text-xs flex-1" disabled={payBalance <= 0}>
                    {pct}%
                  </Button>
                ))}
              </div>
            </div>

            {/* Quantity (Shares) */}
            <div className="space-y-1">
              <div className="flex justify-between text-sm">
                <Label className="text-slate-700">{ui("数量（股数，按支付金额结算）")}</Label>
                {execPrice > 0 && (
                  <span className="text-xs text-slate-400">
                    {ui("最多 ≈")} {((payBalance * (1 - FEE_RATE)) / execPrice).toFixed(6)} {selectedSymbol}
                  </span>
                )}
              </div>
              <Input
                type="number"
                placeholder="0.000000"
                value={lastBuyEdit==='shares' ? enteredShares : calc?.sharesReceived?.toFixed(6) ?? ''}
                onChange={e => handleBuySharesChange(e.target.value)}
                className="text-base"
                min="0"
                step="0.000001"
              />
            </div>
          </>
        )}

        {/* ===== SELL SECTION ===== */}
        {side === "sell" && (
          <>
            {/* Currency selector */}
            <div className="flex gap-2">
              {["USDT", "USD"].map(c => (
                <button
                  key={c}
                  onClick={() => setCurrency(c)}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md border transition-all ${
                    currency === c
                      ? "bg-slate-800 text-white border-slate-800"
                      : "bg-white text-slate-500 border-slate-200 hover:border-slate-400"
                  }`}
                >
                  {ui("收取")} {c}
                </button>
              ))}
            </div>

            {/* Shares to Sell */}
            <div className="space-y-1">
              <div className="flex justify-between text-sm">
                <Label className="text-slate-700">{ui("卖出股数 (")}{selectedSymbol})</Label>
                {stockBalance > 0 && <span className="text-slate-500">{ui("持仓:")} {quantity(stockBalance,selectedSymbol)} {selectedSymbol}</span>}
              </div>
              <Input
                type="number"
                placeholder="0.000000"
                value={sellShares}
                onChange={e => setSellShares(e.target.value)}
                className={`text-base ${isInsufficientSell ? "border-red-400 focus-visible:ring-red-300" : ""}`}
                min="0"
                step="0.000001"
              />
              <div className="flex gap-1.5">
                {[25, 50, 75, 100].map(pct => (
                  <Button key={pct} variant="outline" size="sm" onClick={() => setPercentageSell(pct)}
                    className="text-xs flex-1" disabled={stockBalance <= 0}>
                    {pct}%
                  </Button>
                ))}
              </div>
            </div>

            {/* Estimated proceeds */}
            {execPrice > 0 && sellShares !== "" && parseFloat(sellShares) > 0 && (
              <div className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-xs text-slate-500">{ui("预计到账")}</span>
                <span className="text-sm font-bold text-green-600">
                  ≈ ${((parseFloat(sellShares) * execPrice) * (1 - FEE_RATE)).toFixed(2)} {currency}
                </span>
              </div>
            )}
          </>
        )}

        {/* Order Summary */}
        {calc && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-4 bg-slate-50 rounded-xl border border-slate-100 space-y-2 text-sm"
          >
            <p className="font-semibold text-slate-700 text-xs uppercase tracking-wide mb-2">{ui("订单摘要")}</p>
            {side === "buy" ? (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-500">{ui("预计成交价")}</span>
                  <span className="font-medium">${cashText(calc.execPrice)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{ui("支付金额")}</span>
                  <span className="font-medium">${calc.spent.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{ui("手续费 (0.1%)")}</span>
                  <span className="text-red-500 font-medium">-${cashText(calc.fee)} {currency}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="font-semibold text-slate-700">{ui("预计到账")}</span>
                  <span className="font-bold text-green-600">{calc.sharesReceived.toFixed(6)} {selectedSymbol}</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-500">{ui("预计成交价")}</span>
                  <span className="font-medium">${cashText(calc.execPrice)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{ui("卖出数量")}</span>
                  <span className="font-medium">{calc.shares.toFixed(6)} {selectedSymbol}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{ui("交易总额")}</span>
                  <span className="font-medium">${calc.gross.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{ui("手续费 (0.1%)")}</span>
                  <span className="text-red-500 font-medium">-${cashText(calc.fee)} {currency}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="font-semibold text-slate-700">{ui("实际到账")}</span>
                  <span className="font-bold text-green-600">${calc.netUsdt.toFixed(2)} {currency}</span>
                </div>
              </>
            )}
          </motion.div>
        )}

        {/* Errors */}
        <AnimatePresence>
          {isInsufficient && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex items-center gap-2 text-red-600 text-sm bg-red-50 p-3 rounded-lg">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {side === "buy" ? `${currency} 余额不足（最多可用: ${availableQuantity(payBalance,currency)}）` : `${selectedSymbol} 持仓不足（最多可卖约: ${quantity(stockBalance,selectedSymbol)}）`}
            </motion.div>
          )}
          {isLimitPriceInvalid && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex items-center gap-2 text-amber-600 text-sm bg-amber-50 p-3 rounded-lg">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {ui("请输入有效的限价")}
            </motion.div>
          )}
          {!livePrice && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex items-center gap-2 text-amber-600 text-sm bg-amber-50 p-3 rounded-lg">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {ui("正在获取实时行情，请稍候...")}
            </motion.div>
          )}
          {result && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className={`flex items-center gap-2 text-sm p-3 rounded-lg ${
                result.success ? "text-green-700 bg-green-50" : "text-red-600 bg-red-50"
              }`}>
              {result.success
                ? <><CheckCircle className="w-4 h-4 flex-shrink-0" />{result.message}</>
                : <><AlertCircle className="w-4 h-4 flex-shrink-0" />{result.error}</>}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Execute Button */}
        <Button
          onClick={handleTrade}
          disabled={isDisabled}
          className={`w-full text-base py-5 font-semibold ${
            side === "buy"
              ? "bg-green-500 hover:bg-green-600 disabled:bg-green-200"
              : "bg-red-500 hover:bg-red-600 disabled:bg-red-200"
          }`}
        >
          {isTrading ? (
            <div className="flex items-center gap-2">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
              {ui("处理中...")}
            </div>
          ) : (
            `${orderType === "limit" ? ui("提交限价单") : side === "buy" ? ui("买入") : ui("卖出")} ${selectedSymbol}`
          )}
        </Button>

        <p className="text-xs text-slate-400 text-center">
          {orderType === "limit"
            ? ui("限价单将在市价触达目标价格时自动成交")
            : ui("市价单按当前市场价格立即成交")}
          {" · "}{ui("手续费 0.1% · 点差 0.3%（买入按Ask价，卖出按Bid价）")}
        </p>
      </CardContent>
    </Card>
  );
}