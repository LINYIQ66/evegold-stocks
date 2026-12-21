import {currentPrices} from '../../base44/shared/forex.js'
import {useFreshFx} from '@/hooks/useFreshFx'
import { useUi } from '@/components/common/LanguageProvider';
import {useNavigate, Link} from 'react-router-dom'
import {assetUrl} from '@/lib/assetDesk'
import AssetArt from '@/components/common/AssetArt';
import React, { useState, useEffect } from "react";
import { User } from "@/entities/all";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Coins } from "lucide-react";
import { motion } from "framer-motion";
import { getMetalPrices } from "@/functions/getMetalPrices";
import { getCryptoPrices } from "@/functions/getCryptoPrices";
import { executeSwap as executeSwapFn } from "@/functions/executeSwap";

import SwapInterface from "../components/trading/SwapInterface";
import TradingViewChart from "../components/trading/TradingViewChart";
import MarketOverview from "../components/trading/MarketOverview";
import GoldBullionNews from "@/components/trading/GoldBullionNews";
import CryptoMarket from "@/components/trading/CryptoMarket";

export default function Trading() {
  const ui = useUi();
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [snapshot, setQuote] = useState(null);
  const stamp=Date.parse(snapshot?.forexUpdatedAt)
  const fxAt=useFreshFx(stamp)?stamp:null
  const prices=currentPrices(snapshot?.prices||{},fxAt)
  const quote={...snapshot,prices,forexUpdatedAt:fxAt?snapshot.forexUpdatedAt:null}
  const [quoteStatus, setQuoteStatus] = useState('loading');
  const quoteUnavailable = quoteStatus !== 'ready';
  const [cryptoCoins, setCryptoCoins] = useState([]);
  const [cryptoLoading, setCryptoLoading] = useState(true);

  const [priceChanges, setPriceChanges] = useState({
    gold: 0,
    silver: 0,
    platinum: 0,
    palladium: 0
  });
  const navigate=useNavigate()
  const selectedSymbol='GOLD'
  const [panel,setPanel]=useState('market')

  useEffect(() => {
    const sync=()=>{if(!document.hidden) void loadUserData()}
    window.addEventListener('focus',sync)
    document.addEventListener('visibilitychange',sync)
    return ()=>{window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync)}
  }, [])

  useEffect(() => {
    loadUserData();
    loadPrices();
    
    // Update prices every 30 seconds
    const interval = setInterval(() => {
      loadPrices();
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  const loadUserData = async () => {
    try {
      const userData = await User.me();
      setUser(userData);
    } catch (error) {
      console.error("Error loading user data:", error);
    }
    setIsLoading(false);
  };

  const loadPrices = async () => {
    try {
      const [priceData, cryptoResult] = await Promise.all([getMetalPrices(), getCryptoPrices({}).catch(() => null)]);
      setCryptoCoins(cryptoResult?.data?.coins || []);
      setCryptoLoading(false);
      if (priceData.data.success && !priceData.data.fallback) {
        const combined = { ...priceData.data.prices, ...(cryptoResult?.data?.prices || {}) };
        if (priceData.data.metalSource !== 'spot') {
          for (const asset of ['gold','silver','platinum','palladium']) delete combined[asset];
        }
        setPriceChanges({ ...priceData.data.changes, ...(cryptoResult?.data?.changes || {}) });
        setQuote({ ...priceData.data, prices: combined });
        setQuoteStatus('ready');
      } else {
        setQuoteStatus('error');
        setQuote(null);
      }
    } catch (error) {
      setCryptoLoading(false);
      setQuoteStatus('error');
      setQuote(null);
      console.error("Error loading prices:", error);
    }
  };

  const executeSwap = async (fromAsset, toAsset, amount) => {
    try {
      const result = await executeSwapFn({ version:user?.updated_date, fromAsset, toAsset, amount });
      const data = result.data;

      if (data.success) {
        setUser(current => current ? { ...current, wallet_balances: data.newBalances } : current);
        loadUserData();
        return { success: true, netAmount: data.netAmount, fee: data.fee };
      } else {
        await loadUserData();
        return { success: false, review:data.review, error: data.error };
      }
    } catch (error) {
      const rejected=error?.response?.status===400
      return {success:false,review:!rejected,error:rejected?error.response.data.error:ui("兑换状态未确认，请核对账单，勿重复提交。")}
    }
  };

  const handleSymbolClick = (symbol) => {
    navigate(assetUrl(symbol));
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="eve-trade-head flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4"
        >
          <div>
            <h1 className="eve-title text-3xl md:text-4xl font-bold bg-gradient-to-r from-slate-900 to-blue-900 bg-clip-text text-transparent"><AssetArt page="Trading" size={52}/>
              {ui("交易中心")}
            </h1>
            <p className="text-slate-600 mt-2">{ui("贵金属、外汇与加密资产")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {quoteStatus === 'error' && <Badge role="status" className="bg-amber-100 text-amber-900">{ui("报价暂不可用")}</Badge>}
            <Badge className="bg-blue-100 text-blue-800">
              {ui("外汇和黄金 0.3% · 其他兑换 0.5%")}
            </Badge>
          </div>
        </motion.div>

        <div className="eve-pills eve-switch md:hidden">
          {[['market',ui("贵金属")],['crypto',ui("加密货币")],['fx',ui("外汇")],['swap',ui("兑换")],['chart',ui("金价走势")]].map(([key,title])=>
            <button key={key} aria-pressed={panel===key} onClick={()=>setPanel(key)}>{title}</button>)}
        </div>
        {/* Keep the swap form mounted across switches so drafts and results persist. */}
        <div className={["market","chart"].includes(panel)?"grid lg:grid-cols-3 gap-8 mb-4":"hidden md:grid lg:grid-cols-3 gap-8 mb-4"}>
          {/* Price Chart */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className={panel==="chart"?"lg:col-span-2 h-[400px] md:h-[430px]":"hidden md:block lg:col-span-2 h-[430px]"}
          >
            <TradingViewChart symbol={selectedSymbol} />
          </motion.div>

          {/* Market Overview */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className={panel==="market"?"min-w-0":"hidden md:block min-w-0"}
          >
            <MarketOverview 
              prices={prices} 
              priceChanges={priceChanges} 
              onSymbolClick={handleSymbolClick}
            />
          </motion.div>
        </div>

        <div className={panel==="fx"?"mb-4 md:hidden":"hidden"}>
          {quoteStatus === 'loading'
            ? <div role="status" aria-label={ui("加载外汇行情")} className="h-40 rounded-xl bg-slate-200 motion-safe:animate-pulse" />
            : <MarketOverview fx prices={prices} priceChanges={priceChanges} onSymbolClick={handleSymbolClick}/>}
        </div>
        <div className={panel==="crypto"?"":"hidden md:block"}><CryptoMarket coins={cryptoCoins} loading={cryptoLoading} onSelect={handleSymbolClick} /></div>


        {/* Swap Interface and Trading Tips */}
        <div className={panel==="swap"?"grid lg:grid-cols-3 gap-8 mb-8":"hidden md:grid lg:grid-cols-3 gap-8 mb-8"}>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="lg:col-span-2"
          >
            <SwapInterface 
              user={user}
              cryptoCoins={cryptoCoins}

              prices={prices}
              quote={quote}
              quoteLoading={quoteStatus === 'loading'}
              quoteUnavailable={quoteUnavailable}
              onSwap={executeSwap}
              isLoading={isLoading}
            />
          </motion.div>

          {/* Trading Tips */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, delay: 0.4 }}
            className="flex"
          >
            <Card className="bg-gradient-to-r from-slate-900 to-teal-900 text-white border-0 shadow-lg flex-1 flex flex-col">
              <CardContent className="p-6 flex-1 flex flex-col">
                <h3 className="text-lg font-bold mb-4">{ui("交易提示")}</h3>
                <div className="space-y-3 text-blue-100 flex-1">
                  <div className="flex items-start gap-2">
                    <div className="w-2 h-2 bg-teal-300 rounded-full mt-2 flex-shrink-0" />
                    <p className="text-sm">{ui("所有贵金属价格按金衡盎司（31.1克）计价")}</p>
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="w-2 h-2 bg-blue-300 rounded-full mt-2 flex-shrink-0" />
                    <p className="text-sm">{ui("点击资产查看独立行情、持仓和交易明细")}</p>
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="w-2 h-2 bg-blue-300 rounded-full mt-2 flex-shrink-0" />
                    <p className="text-sm">{ui("大额交易前请先关注价格走势")}</p>
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="w-2 h-2 bg-blue-300 rounded-full mt-2 flex-shrink-0" />
                    <p className="text-sm">{ui("使用百分比按钮快速分配余额")}</p>
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="w-2 h-2 bg-blue-300 rounded-full mt-2 flex-shrink-0" />
                    <p className="text-sm">{ui("外汇和黄金双向兑换收取 0.3%，其他兑换收取 0.5%。手续费从换入资产中扣除。")}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </div>

        {/* Gold and silver news */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.5 }}
          className="mt-4"
        >
          <GoldBullionNews />
          <Card className="mb-8 bg-white border-0 shadow-lg">
          <CardContent className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><Coins className="w-5 h-5" />{ui("以太坊 RWA 发币")}</h2>
              <p className="text-sm text-slate-600 mt-1">{ui("填写项目介绍后，用自己的钱包在 Sepolia 部署 ERC-20 合约并铸造。支持贵金属、大宗商品、房地产、基金国债和自定义项目。当前不要求 KYC。")}</p>
            </div>
            <Link to="/RwaIssuance" className="inline-flex items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800">{ui("进入发币")}</Link>
          </CardContent>
        </Card>
        </motion.div>
      </div>
    </div>
  );
}
