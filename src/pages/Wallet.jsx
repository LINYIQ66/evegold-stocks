import {Link} from 'react-router-dom'
import {assetUrl} from '@/lib/assetDesk'
import AssetArt from '@/components/common/AssetArt';
import React, { useState, useEffect } from "react";
import { User, FundRequest, SystemSetting } from "@/entities/all";
import { uploadDocument } from '@/lib/privateDocuments';
import {outstanding} from '../../base44/shared/credit.js'
import {base44} from '@/api/base44Client'
import { equity, portfolio } from "@/lib/portfolio";
import "@/components/common/Desk.css";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  RefreshCw,
  PlusCircle,
  AlertCircle
} from "lucide-react";
import { motion } from "framer-motion";
import { getMetalPrices } from "@/functions/getMetalPrices";
import { getCryptoPrices } from "@/functions/getCryptoPrices";
import { getStockPrices } from "@/functions/getStockPrices";
import { getAlpacaPrices } from "@/functions/getAlpacaPrices";
import { getUserTransactions } from "@/functions/getUserTransactions";

import BalanceCards from "../components/wallet/BalanceCards";
import TransactionHistory from "../components/wallet/TransactionHistory";
import QuickActions from "../components/wallet/QuickActions";
import DepositModal from "../components/wallet/DepositModal";
import EveTokenInfoModal from "../components/wallet/EveTokenInfoModal";
import FundRequestList from "../components/wallet/FundRequestList";
import PendingOrdersList from "../components/wallet/PendingOrdersList";
import InterestHistory from "../components/wallet/InterestHistory";
import AveTokenExplorer from "@/components/wallet/ave/AveTokenExplorer";
import { useLanguage } from "@/components/common/LanguageProvider";


export default function Wallet() {
  const [debts,setDebts]=useState(null)
  const [user, setUser] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [fundRequests, setFundRequests] = useState([]);
  const [systemSettings, setSystemSettings] = useState({});
  const [prices, setPrices] = useState({});
  const [priceChanges, setPriceChanges] = useState({});
  const [cryptoCoins, setCryptoCoins] = useState([]);
  const [stockPrices, setStockPrices] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isDepositModalOpen, setDepositModalOpen] = useState(false);
  const [isEveInfoModalOpen, setEveInfoModalOpen] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    loadWalletData();
    const onFocus=()=>{if(!document.hidden)void loadWalletData()}
    window.addEventListener('focus',onFocus)
    return ()=>window.removeEventListener('focus',onFocus)
  }, []);

  const request = React.useRef(0);
  const [error, setError] = useState(false);
  const [updated, setUpdated] = useState(null);
  const loadWalletData = async () => {
    const id = ++request.current;
    setIsLoading(true);
    setError(false);
    try {
      const userData = await User.me();
      const [txResult, allFundRequests, settingsData, priceData, stockData, cryptoData, liabilities] = await Promise.all([
          getUserTransactions({}),
          userData.email ? FundRequest.filter({ user_email: userData.email }, "-created_date", 50) : [],
          SystemSetting.list(),
          getMetalPrices().catch(() => null),
          getStockPrices({}).catch(() => null),
          getCryptoPrices({}).catch(() => null),
          outstanding(base44.entities,userData).catch(()=>null)
      ]);

      const userTransactions = txResult?.data?.transactions || [];

      // Merge default CMC stock prices with Alpaca prices for custom symbols (SPCX, PDD, etc.)
      let mergedStockPrices = {};
      if (stockData?.data?.prices) {
        mergedStockPrices = { ...stockData.data.prices };
      }
      // Find user-held stocks not covered by getStockPrices (custom Alpaca symbols)
      const KNOWN_NON_STOCKS = new Set([
        "usd", "usdt", "gold", "silver", "platinum", "palladium", "eve",
        "eur", "gbp", "aud", "nzd", "jpy", "hkd", "twd", "cad", "aed",
        "sgd", "cnh", "inr", "myr", "thb", "vnd", "idr", "lak"
      ]);
      const missingStocks = [...new Set([...Object.keys(userData.wallet_balances || {}), ...Object.keys(userData.locked_balances || {})]
        .map(k => k.startsWith("frozen_") ? k.slice(7) : k)
        .filter(k => !KNOWN_NON_STOCKS.has(k.toLowerCase()) && !k.toLowerCase().startsWith('crypto_'))
        .filter(k => (userData.wallet_balances?.[k] || 0) > 0 || (userData.wallet_balances?.[`frozen_${k}`] || 0) > 0 || userData.locked_balances?.[k] > 0)
        .filter(k => !mergedStockPrices[k.toUpperCase()]))];
      if (missingStocks.length > 0) {
        try {
          const alpacaResult = await getAlpacaPrices({ symbols: missingStocks.join(",") });
          if (alpacaResult?.data?.prices) {
            mergedStockPrices = { ...mergedStockPrices, ...alpacaResult.data.prices };
          }
        } catch (e) {
          console.error("Error fetching Alpaca prices for custom stocks:", e);
        }
      }
      if (request.current !== id) return;
      const latest=await User.me()
      if(request.current!==id)return
      if(latest.id!==userData.id||latest.updated_date!==userData.updated_date)throw Error('Account changed')
      setDebts(liabilities)
      const metals = priceData?.data?.success && !priceData.data.fallback ? priceData.data : {};
      setPrices({ ...metals.prices, ...cryptoData?.data?.prices, usd:1,usdt:1 });
      setPriceChanges({ ...metals.changes, ...cryptoData?.data?.changes });
      setCryptoCoins(cryptoData?.data?.coins || []);
      setStockPrices(mergedStockPrices);
      setUser(userData);
      setTransactions(userTransactions);
      setFundRequests(allFundRequests.filter(row => row.user_email === userData.email));
      setSystemSettings(Object.fromEntries(settingsData.map(row => [row.setting_key, row.setting_value])));
      setUpdated(new Date().toLocaleTimeString());

    } catch (error) {
      if (request.current === id) setError(true);
      console.error("Error loading wallet data:", error);
    }
    if (request.current === id) setIsLoading(false);
  };

  const handleCreateDepositRequest = async (requestData) => {
    try {
      // 1. Upload proof of payment
      const proof = await uploadDocument(requestData.proofOfPayment);

      // 2. Create FundRequest record
      await FundRequest.create({
        request_type: 'deposit',
        user_email: user.email,
        asset: requestData.asset,
        amount: requestData.amount,
        method: requestData.method,
        proof_of_payment_url: proof,
        status: 'pending'
      });

      loadWalletData(); // Refresh data
      setDepositModalOpen(false); // Close modal
      return { success: true };
    } catch(error) {
      console.error("Error creating deposit request:", error);
      return { success: false, error: error.message };
    }
  };


  const { total, positions, missing } = portfolio(user, prices, stockPrices);
  const value=equity({total,missing},debts,prices)
  const money=n=>!user||!Number.isFinite(n)?'—':n.toLocaleString('en-US',{style:'currency',currency:'USD'})
  const allocation = positions.filter(row => row.value > 0).slice(0, 3);
  const isKYCApproved = user?.kyc_status === 'approved';


  return (
    <>
      <DepositModal
        isOpen={isDepositModalOpen}
        onClose={() => setDepositModalOpen(false)}
        onSubmit={handleCreateDepositRequest}
        settings={systemSettings}
      />
      <EveTokenInfoModal
        isOpen={isEveInfoModalOpen}
        onClose={() => setEveInfoModalOpen(false)}
      />
      <div className="desk min-h-screen p-3 md:p-6">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 gap-3"
          >
            <div>
              <h1 className="eve-title text-2xl md:text-3xl font-bold bg-gradient-to-r from-slate-900 to-blue-900 bg-clip-text text-transparent"><AssetArt page="Wallet" size={52}/>
                {t('wallet.title')}
              </h1>
              <p className="text-slate-600 mt-2">{t('wallet.subtitle')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
               <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="inline-block"> {/* Wrap button in a div for tooltip to work when button is disabled */}
                      <Button
                        onClick={() => setDepositModalOpen(true)}
                        className="gap-2 bg-slate-900 hover:bg-teal-800"
                        disabled={!isKYCApproved || isLoading}
                      >
                        <PlusCircle className="w-4 h-4" />
                        {t('wallet.deposit')}
                      </Button>
                    </div>
                  </TooltipTrigger>
                  {!isKYCApproved && (
                    <TooltipContent>
                      <p className="flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {t('wallet.kyc_required_tooltip')}</p>
                    </TooltipContent>
                  )}
                </Tooltip>
              </TooltipProvider>

              <Button
                variant="outline"
                onClick={loadWalletData}
                disabled={isLoading}
                className="gap-2"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                {t('wallet.refresh')}
              </Button>
            </div>
          </motion.div>

          {error && <p role="alert" className="mb-3 text-sm text-red-700">钱包刷新失败，{user ? '当前显示上次数据。' : '请重试。'}</p>}
          <section className="engraving mb-5 rounded-2xl p-5 sm:p-7 shadow-sm" aria-busy={isLoading}>
            <div className="text-xs tracking-widest text-amber-200">EVEGOLD　/　PORTFOLIO</div>
            <h2 className="mt-4 text-sm text-slate-200">账户净资产 · USD</h2>
            <p className="text-3xl sm:text-4xl font-semibold break-all my-1">
              {money(value.net)}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4 text-sm border-y border-white/15 py-3">
              {[[missing.length?'已报价资产小计':'资产总额',total],['未还本金',value.principal],['应付利息',value.interest],['借贷负债合计',value.debt]].map(([label,n])=><div key={label} className="min-w-0"><p className="text-xs text-slate-300">{label}</p><b className="break-all">{money(n)}</b></div>)}
            </div>
            <div className="mb-3 text-xs text-slate-200 leading-5">净资产 = 资产总额 − 未还本金 − 应付利息。抵押物仍计入资产，USDT 按 1 USD 折算。<Link to="/Lending" className="text-amber-200 underline">查看借据</Link></div>
            {user&&value.reason&&<p role="status" className="text-sm text-amber-200 mb-2">{value.reason}</p>}
            <p className="text-xs text-slate-200">{t('wallet.active_assets')}　{user ? positions.length : '—'}　{updated && '·　' + updated}</p>
            {!!allocation.length && <div className="max-w-md mt-5">
              <p className="text-xs mb-1 text-slate-300">按已报价资产市值占比 · 前三项</p>
              <div className="allocation flex rounded-full overflow-hidden bg-white/20 h-1.5">
                {allocation.map((row,i) => <div key={row.key} style={{ width: row.value / total * 100 + '%', background: ['#ffd581','#67e8cf','#91baff'][i] }} />)}
              </div>
              <div className="flex flex-wrap mt-2 gap-x-4 gap-y-1 text-xs">
                {allocation.map((row,i) => <Link to={assetUrl(row.key)} key={row.key} style={{color:['#ffd581','#67e8cf','#91baff'][i]}}>{row.symbol} {(row.value / total * 100).toFixed(1)}% ↗</Link>)}
              </div>
            </div>}
            {!!missing.length && <p role="status" className="mt-3 text-sm text-amber-200">缺少报价，未计入估值及占比　{missing.map(row => row.symbol).join(' · ')}</p>}
          </section>
          <div className="grid lg:grid-cols-3 gap-5">
            {/* Balance Cards */}
            <div className="lg:col-span-2 min-w-0">
              <BalanceCards
                user={user}
                isLoading={isLoading}
                prices={prices}
                priceChanges={priceChanges}
                cryptoCoins={cryptoCoins}
                stockPrices={stockPrices}
                onInfoClick={() => setEveInfoModalOpen(true)}
                transactions={transactions}
              />
            </div>

            {/* Quick Actions */}
            <div>
              <QuickActions user={user} isLoading={isLoading} />
            </div>
          </div>

          {/* Transaction History & Fund Requests */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="mt-8"
          >
            <Tabs defaultValue="transactions" className="space-y-4">
                <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-4 bg-white shadow-sm">
                    <TabsTrigger value="transactions">{t('wallet.transaction_history')}</TabsTrigger>
                    <TabsTrigger value="pending" className="relative">
                      挂单
                      {transactions.filter(t => t.status === "pending" && t.transaction_type === "swap").length > 0 && (
                        <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 text-xs font-bold bg-yellow-500 text-white rounded-full">
                          {transactions.filter(t => t.status === "pending" && t.transaction_type === "swap").length}
                        </span>
                      )}
                    </TabsTrigger>
                    <TabsTrigger value="requests">{t('wallet.requests_title')}</TabsTrigger>
                    <TabsTrigger value="interest">利息记录</TabsTrigger>
                </TabsList>
                <TabsContent value="transactions">
                    <TransactionHistory transactions={transactions} isLoading={isLoading} />
                </TabsContent>
                <TabsContent value="pending">
                    <PendingOrdersList orders={transactions} isLoading={isLoading} onRefresh={loadWalletData} />
                </TabsContent>
                <TabsContent value="requests">
                    <FundRequestList requests={fundRequests} isLoading={isLoading} />
                </TabsContent>
                <TabsContent value="interest">
                    <InterestHistory transactions={transactions} isLoading={isLoading} />
                </TabsContent>
            </Tabs>
          </motion.div>

          <div className="mt-8 rounded-xl border bg-white/80 p-5 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900">以太坊 RWA 发币</h2>
              <p className="text-sm text-slate-600 mt-1">在加密货币区定义项目合约，并由已连接钱包在 Sepolia 完成真实铸造。</p>
            </div>
            <Link to="/RwaIssuance" className="inline-flex items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800">打开发币页</Link>
          </div>

          <AveTokenExplorer />
        </div>
      </div>
    </>
  );
}