import {currentPrices} from '../../base44/shared/forex.js'
import {useFreshFx} from '@/hooks/useFreshFx'
import {Link} from 'react-router-dom'
import EquityHeader from '@/components/wallet/EquityHeader'
import React, { useState, useEffect } from "react";
import { User, FundRequest, SystemSetting } from "@/entities/all";
import { uploadDocument } from '@/lib/privateDocuments';
import {outstanding} from '../../base44/shared/credit.js'
import {base44} from '@/api/base44Client'
import { walletView, walletMoney, walletQuotes } from "@/lib/portfolio";
import "@/components/common/Desk.css";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import WithdrawDialog from "@/components/withdraw/WithdrawDialog";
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
  const [snapshot, setQuotes] = useState({prices:{},fxAt:null});
  const fxAt=useFreshFx(snapshot.fxAt)?snapshot.fxAt:null;
  const prices=currentPrices(snapshot.prices,fxAt);
  const [priceChanges, setPriceChanges] = useState({});
  const [cryptoCoins, setCryptoCoins] = useState([]);
  const [stockPrices, setStockPrices] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isDepositModalOpen, setDepositModalOpen] = useState(false);
  const [isWithdrawOpen, setWithdrawOpen] = useState(false);
  const [isEveInfoModalOpen, setEveInfoModalOpen] = useState(false);
  const { t,copy,locale } = useLanguage();
  const [selection, setSelection] = useState(null);
  const preference = selection?.owner === user?.id ? selection?.code : undefined;
  const selectCurrency = code => {
    if (!user?.id) return;
    setSelection({owner:user.id,code});
    try { localStorage.setItem('eve.wallet.unit.'+user.id,code) } catch { /* session only */ }
  };
  useEffect(()=>{
    if (!user?.id) return;
    try {
      const code=localStorage.getItem('eve.wallet.unit.'+user.id);
      setSelection({owner:user.id,code});
    } catch { /* default to automatic */ }
  },[user?.id]);

  useEffect(() => {
    loadWalletData();
    const onFocus=()=>{if(!document.hidden)void loadWalletData()}
    window.addEventListener('focus',onFocus)
    document.addEventListener('visibilitychange',onFocus)
    return ()=>{
      request.current++
      window.removeEventListener('focus',onFocus)
      document.removeEventListener('visibilitychange',onFocus)
    }
  }, []);

  const lastFxAttempt = React.useRef(0);
  const request = React.useRef(0);
  const [error, setError] = useState(false);
  const [updated, setUpdated] = useState(null);
  // Recheck only the account version while the wallet stays open. Fetch the
  // full statement and quotes only after a change or a missed refresh.
  useEffect(()=>{
    if(isLoading || !user)return
    let cancelled=false, checking=false
    const timer=window.setInterval(async()=>{
      if(document.hidden || checking)return
      checking=true
      try{
        const current=await User.me()
        if(!cancelled && (error || (!fxAt&&Date.now()-lastFxAttempt.current>60000) || current.id!==user.id || current.updated_date!==user.updated_date)){
          void loadWalletData()
        }
      }catch{
        if(!cancelled)setError(true)
      }finally{checking=false}
    },20000)
    return ()=>{cancelled=true;window.clearInterval(timer)}
  },[user,isLoading,error,fxAt])

  const loadWalletData = async (retry = true) => {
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
      if(latest.id!==userData.id)throw Error('Account changed')
      if(latest.updated_date!==userData.updated_date){
        if(retry)return loadWalletData(false)
        throw Error('Account changed')
      }
      setDebts(liabilities)
      const metals = priceData?.data?.success && !priceData.data.fallback ? priceData.data : {};
      lastFxAttempt.current=Date.now();
      setQuotes(walletQuotes(metals,cryptoData?.data?.prices));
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


  const view = walletView(user,prices,stockPrices,debts,preference)
  const {total,positions,missing,value,currency}=view
  const money=user?walletMoney(currency,locale):()=> '—'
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
      <WithdrawDialog isOpen={isWithdrawOpen} onClose={() => setWithdrawOpen(false)} onDone={() => loadWalletData()} user={user} />
      <EveTokenInfoModal
        isOpen={isEveInfoModalOpen}
        onClose={() => setEveInfoModalOpen(false)}
      />
      <div className="desk min-h-screen p-3 md:p-6">
        <div className="max-w-7xl mx-auto">
          {error && <p role="alert" className="mb-3 text-sm text-red-700">{copy('钱包刷新失败，请重试。','Refresh failed. Retry.','Gagal memuat. Coba lagi.','Lỗi tải dữ liệu. Thử lại.','โหลดไม่สำเร็จ ลองอีกครั้ง')}{user&&copy('当前显示上次数据。',' Showing previous data.',' Data sebelumnya ditampilkan.',' Đang hiện dữ liệu cũ.',' แสดงข้อมูลเดิม')}</p>}
          <EquityHeader fxAt={fxAt} view={view} onCurrencyChange={selectCurrency} user={user} value={value} total={total} money={money} updated={updated} allocation={allocation} missing={missing} count={positions.length} loading={isLoading} refresh={loadWalletData} deposit={()=>setDepositModalOpen(true)} withdraw={()=>setWithdrawOpen(true)} approved={isKYCApproved}/>
          <div className="grid lg:grid-cols-3 gap-5">
            {/* Balance Cards */}
            <div className="lg:col-span-2 min-w-0">
              <BalanceCards
                view={view}
                money={money}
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
            <div className="hidden lg:block">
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
                      {copy('挂单','Orders','Pesanan','Lệnh','คำสั่ง')}
                      {transactions.filter(t => t.status === "pending" && t.transaction_type === "swap").length > 0 && (
                        <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 text-xs font-bold bg-yellow-500 text-white rounded-full">
                          {transactions.filter(t => t.status === "pending" && t.transaction_type === "swap").length}
                        </span>
                      )}
                    </TabsTrigger>
                    <TabsTrigger value="requests">{t('wallet.requests_title')}</TabsTrigger>
                    <TabsTrigger value="interest">{copy('利息记录','Interest','Bunga','Tiền lãi','ดอกเบี้ย')}</TabsTrigger>
                </TabsList>
                <TabsContent value="transactions">
                    <TransactionHistory transactions={transactions} isLoading={isLoading} />
                </TabsContent>
                <TabsContent value="pending">
                    <PendingOrdersList orders={transactions} isLoading={isLoading} onRefresh={loadWalletData} />
                </TabsContent>
                <TabsContent value="requests">
                    <FundRequestList requests={fundRequests} isLoading={isLoading} onChanged={() => loadWalletData()} />
                </TabsContent>
                <TabsContent value="interest">
                    <InterestHistory transactions={transactions} isLoading={isLoading} />
                </TabsContent>
            </Tabs>
          </motion.div>

          <div className="mt-8 rounded-xl border bg-white/80 p-5 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900">{t('sidebar.rwa_issuance')}</h2>
              <p className="text-sm text-slate-600 mt-1">{copy('在加密货币区定义项目合约，并由已连接钱包在 Sepolia 完成真实铸造。','Define a contract and mint on Sepolia with your connected wallet.','Buat kontrak dan cetak di Sepolia dengan dompet Anda.','Tạo hợp đồng và đúc trên Sepolia bằng ví đã kết nối.','สร้างสัญญาและออกโทเคนบน Sepolia ด้วยกระเป๋าที่เชื่อมต่อ')}</p>
            </div>
            <Link to="/RwaIssuance" className="inline-flex items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800">{t('sidebar.rwa_issuance')}</Link>
          </div>

          <AveTokenExplorer />
        </div>
      </div>
    </>
  );
}