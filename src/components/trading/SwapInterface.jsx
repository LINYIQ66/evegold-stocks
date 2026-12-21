import {swapFeeRate} from '../../../base44/shared/forex.js'
import { useUi } from '@/components/common/LanguageProvider';
import {tradeAmount} from '@/lib/assetDesk'
import {Link} from 'react-router-dom'
import {assetUrl} from '@/lib/assetDesk'
import { availableQuantity } from '../../../base44/shared/statement.js';
import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeftRight, ArrowUpDown, AlertCircle, CheckCircle } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import OrderToolbar from "@/components/trading/OrderToolbar";
import SwapQuoteDetails from "@/components/trading/SwapQuoteDetails";

const METALS = new Set(["GOLD", "SILVER", "PLATINUM", "PALLADIUM"]);

export default function SwapInterface({ user, prices, quote, quoteLoading, quoteUnavailable, onSwap, isLoading, cryptoCoins = [], selectedCrypto }) {
  const ui = useUi();
  const [fromAsset, setFromAsset] = useState("USD");
  const [toAsset, setToAsset] = useState("GOLD");
  const [amount, setAmount] = useState("");
  const [isSwapping, setIsSwapping] = useState(false);
  const [swapResult, setSwapResult] = useState(null);

  useEffect(() => {
    if (selectedCrypto?.symbol) {
      if (selectedCrypto.symbol === fromAsset) setFromAsset('USD');
      setToAsset(selectedCrypto.symbol);
    }
  }, [selectedCrypto]);

  const displayAsset = code => code.startsWith('CRYPTO_') ? code.slice(7) : code;
  const assets = [
    { symbol: "USD", name: "US Dollar", color: "text-green-600" },
    { symbol: "EUR", name: "Euro", color: "text-sky-600" },
    { symbol: "GBP", name: "British Pound", color: "text-indigo-600" },
    { symbol: "AUD", name: "Australian Dollar", color: "text-cyan-600" },
    { symbol: "NZD", name: "New Zealand Dollar", color: "text-emerald-600" },
    { symbol: "CAD", name: "Canadian Dollar", color: "text-red-700" },
    { symbol: "AED", name: "UAE Dirham", color: "text-stone-600" },
    { symbol: "JPY", name: "Japanese Yen", color: "text-rose-600" },
    { symbol: "HKD", name: "Hong Kong Dollar", color: "text-amber-600" },
    { symbol: "TWD", name: "New Taiwan Dollar", color: "text-fuchsia-600" },
    { symbol: "SGD", name: "Singapore Dollar", color: "text-blue-600" },
    { symbol: "CNH", name: "Chinese Yuan", color: "text-red-600" },
    { symbol: "INR", name: "Indian Rupee", color: "text-orange-600" },
    { symbol: "MYR", name: "Malaysian Ringgit", color: "text-teal-600" },
    { symbol: "THB", name: "Thai Baht", color: "text-emerald-600" },
    { symbol: "VND", name: "Vietnamese Dong", color: "text-sky-600" },
    { symbol: "IDR", name: "Indonesian Rupiah", color: "text-lime-600" },
    { symbol: "LAK", name: "Lao Kip", color: "text-amber-600" },
    { symbol: "USDT", name: "Tether USD", color: "text-gray-600" },
    { symbol: "GOLD", name: "Gold", color: "text-yellow-600" },
    { symbol: "SILVER", name: "Silver", color: "text-gray-500" },
    { symbol: "PLATINUM", name: "Platinum", color: "text-purple-600" },
    { symbol: "PALLADIUM", name: "Palladium", color: "text-pink-600" },
    ...cryptoCoins.filter(coin => coin.symbol !== 'USDT' && (coin.rank <= 20 || (coin.onchain && coin.tradable !== false) || (user?.wallet_balances?.[`crypto_${coin.symbol.toLowerCase()}`] || 0) > 0)).map(coin => ({ symbol: `CRYPTO_${coin.symbol}`, name: coin.name, color: "text-blue-600" }))
  ];

  const getBalance = (asset) => {
    return user?.wallet_balances?.[asset.toLowerCase()] || 0;
  };

  const calculateSwap = () => {
    if (!amount || !fromAsset || !toAsset) return null;
    
    const fromPrice = prices[fromAsset.toLowerCase()];
    const toPrice = prices[toAsset.toLowerCase()];
    
    // Check if prices are available to prevent division by zero or NaN results
    if (fromPrice === undefined || toPrice === undefined || toPrice === 0) {
      return null;
    }

    const exchangeRate = fromPrice / toPrice;
    const grossAmount = Number(amount) * exchangeRate;
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) return null;
    const feeRate = swapFeeRate(fromAsset,toAsset);
    const fee = grossAmount * feeRate;
    const netAmount = grossAmount - fee;
    
    // For display purposes, show exchange rate for small currencies in 1000 units
    const smallUnitCurrencies = ['LAK', 'VND', 'IDR'];
    const displayExchangeRate = smallUnitCurrencies.includes(fromAsset) ? exchangeRate * 1000 : exchangeRate;
    const displayFromUnit = smallUnitCurrencies.includes(fromAsset) ? `1000 ${fromAsset}` : `1 ${fromAsset}`;
    
    return {
      grossAmount,
      fee,
      feeRate,
      netAmount,
      exchangeRate,
      displayExchangeRate,
      displayFromUnit
    };
  };

  const handleSwap = async () => {
    const calculation = calculateSwap();
    if (!calculation || isInsufficientBalance || fromAsset === toAsset || quoteUnavailable) return;

    setIsSwapping(true);
    const result = await onSwap(fromAsset, toAsset, parseFloat(amount));
    setSwapResult({ ...result, toAsset });
    setIsSwapping(false);
    
    if (result.success) {
      setAmount("");
      // Clear swap result after a delay for better UX
      setTimeout(() => setSwapResult(null), 3000);
    }
  };

  const swapAssets = () => {
    const temp = fromAsset;
    setFromAsset(toAsset);
    setToAsset(temp);
  };

  const calculation = calculateSwap();
  const fromBalance = getBalance(fromAsset);
  const isInsufficientBalance = parseFloat(amount) > fromBalance;
  // Disable conditions for the main swap button
  const isSwapButtonDisabled = swapResult?.review || !amount || Number(amount) <= 0 || !calculation || isInsufficientBalance || isSwapping || fromAsset === toAsset || quoteUnavailable;


  return (
    <Card id="crypto-swap" className="bg-white/80 backdrop-blur-sm border-0 shadow-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-slate-900">
          <ArrowLeftRight className="w-6 h-6 text-blue-600" />
          {ui("资产兑换")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* From Asset */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Link to={assetUrl(fromAsset)} className="text-sm font-semibold text-teal-800">{ui("从")} {displayAsset(fromAsset)} ↗</Link>
            <span className="text-sm text-slate-500">
              {ui("余额：")}{availableQuantity(fromBalance,fromAsset)} {displayAsset(fromAsset)}
            </span>
          </div>
          
          <div className="flex gap-3">
            <Select value={fromAsset} onValueChange={setFromAsset}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assets.map(asset => (
                  <SelectItem key={asset.symbol} value={asset.symbol}>
                    <div className="flex items-center gap-2">
                      <span className={`font-medium ${asset.color}`}>{displayAsset(asset.symbol)}</span>
                      <span className="text-slate-500 text-sm">{asset.name}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            
            <Input
              type="number"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="flex-1 text-lg"
              min="0"
              step={fromAsset.startsWith('CRYPTO_') ? '0.00000001' : '0.01'}
            />
          </div>
          
          <OrderToolbar asset={displayAsset(fromAsset)} isCrypto={fromAsset.startsWith('CRYPTO_')} balance={fromBalance} onAmountChange={setAmount} disabled={isLoading || isSwapping || quoteUnavailable} />
        </div>

        {/* Swap Button with Double Arrow */}
        <div className="flex justify-center">
          <motion.div
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
          >
            <Button
              variant="outline"
              size="icon"
              onClick={swapAssets}
              className="rounded-full bg-blue-50 hover:bg-blue-100 border-blue-200 w-12 h-12"
              disabled={isLoading || isSwapping}
            >
              <ArrowUpDown className="w-5 h-5 text-blue-600" />
            </Button>
          </motion.div>
        </div>

        {/* To Asset */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Link to={assetUrl(toAsset)} className="text-sm font-semibold text-teal-800">{ui("至")} {displayAsset(toAsset)} ↗</Link>
            <span className="text-sm text-slate-500">
              {ui("余额：")}{availableQuantity(getBalance(toAsset),toAsset)} {displayAsset(toAsset)}
            </span>
          </div>
          
          <div className="flex gap-3">
            <Select value={toAsset} onValueChange={setToAsset}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assets.map(asset => (
                  <SelectItem key={asset.symbol} value={asset.symbol}>
                    <div className="flex items-center gap-2">
                      <span className={`font-medium ${asset.color}`}>{displayAsset(asset.symbol)}</span>
                      <span className="text-slate-500 text-sm">{asset.name}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            
            <div className="flex-1 p-3 bg-slate-50 rounded-lg border">
              <span className="text-lg font-medium text-slate-900">
                {calculation ? tradeAmount(calculation.netAmount,toAsset) : "0.00"}
              </span>
            </div>
          </div>
        </div>

        {quoteLoading
          ? <div role="status" aria-label={ui("加载兑换汇率")} className="h-40 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
          : <SwapQuoteDetails calculation={quoteUnavailable ? null : calculation} fromAsset={fromAsset} toAsset={toAsset} quote={quote} quoteUnavailable={quoteUnavailable} />}

        {/* Error Messages */}
        <AnimatePresence>
          {isInsufficientBalance && parseFloat(amount) > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex items-center gap-2 text-red-600 text-sm bg-red-50 p-3 rounded-lg"
            >
              <AlertCircle className="w-4 h-4" />
              {displayAsset(fromAsset)} {ui("余额不足")}
            </motion.div>
          )}
          {fromAsset === toAsset && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex items-center gap-2 text-red-600 text-sm bg-red-50 p-3 rounded-lg"
            >
              <AlertCircle className="w-4 h-4" />
              {ui("不能在相同资产之间兑换。")}
            </motion.div>
          )}
          {parseFloat(amount) <= 0 && amount !== "" && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex items-center gap-2 text-red-600 text-sm bg-red-50 p-3 rounded-lg"
            >
              <AlertCircle className="w-4 h-4" />
              {ui("请输入正数金额进行兑换。")}
            </motion.div>
          )}
          {!calculation && amount !== "" && parseFloat(amount) > 0 && (prices[fromAsset.toLowerCase()] === undefined || prices[toAsset.toLowerCase()] === undefined) && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex items-center gap-2 text-red-600 text-sm bg-red-50 p-3 rounded-lg"
            >
              <AlertCircle className="w-4 h-4" />
              {ui("无法获取所选资产的实时价格。")}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Swap Result */}
        <AnimatePresence>
          {swapResult && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className={`flex items-center gap-2 text-sm p-3 rounded-lg ${
                swapResult.success 
                  ? 'text-green-600 bg-green-50' 
                  : 'text-red-600 bg-red-50'
              }`}
            >
              {swapResult.success ? (
                <>
                  <CheckCircle className="w-4 h-4" />
                  {ui("兑换成功！收到")} {tradeAmount(swapResult.netAmount,swapResult.toAsset || toAsset)} {displayAsset(swapResult.toAsset || toAsset)}
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4" />
                  {ui("兑换失败：")}{swapResult.error || ui("未知错误。")}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Execute Button */}
        <Button
          onClick={handleSwap}
          disabled={isSwapButtonDisabled || isLoading}
          className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-lg py-6"
        >
          {isSwapping || isLoading ? (
            <div className="flex items-center gap-2">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
              {ui("正在处理兑换...")}
            </div>
          ) : (
            <>
              <ArrowLeftRight className="w-5 h-5 mr-2" />
              {ui("执行兑换")}
            </>
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
