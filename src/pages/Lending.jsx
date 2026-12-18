import React, { useState, useEffect } from "react";
import { User, Loan, Transaction } from "@/entities/all";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { base44 } from "@/api/base44Client";
import { getCryptoPrices } from "@/functions/getCryptoPrices";
import { getStockPrices } from "@/functions/getStockPrices";
import Vault from "../components/lending/Vault";
import CreditDesk, { quote, usd } from "../components/lending/CreditDesk";
import "@/components/common/Desk.css";
import { getMetalPrices } from "@/functions/getMetalPrices";

import LoanCalculator from "../components/lending/LoanCalculator";
import ActiveLoans from "../components/lending/ActiveLoans";
import CollateralOverview from "../components/lending/CollateralOverview";

export default function Lending() {
  const [user, setUser] = useState(null);
  const [loans, setLoans] = useState([]);
  const [prices, setPrices] = useState({});
  const [isLoading, setIsLoading] = useState(true);

  const [rows,setRows] = useState([]);
  const [error,setError] = useState('');
  const [updated,setUpdated] = useState('');
  const [ready,setReady] = useState(false);
  const generation = React.useRef(0);
  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    const id = ++generation.current;
    setIsLoading(true);
    setReady(false);
    try {
      const account = await User.me();
      if (!account?.email) throw Error();
      const [legacy,credit,metals,crypto,stocks] = await Promise.all([
        Loan.filter({created_by:account.email,status:'active'}, '-created_date'),
        base44.entities.SecuredLoan.filter({user_email:account.email,status:{$in:['active','opening','closing']}},'-created_date').catch(()=>null),
        getMetalPrices().catch(()=>null), getCryptoPrices({}).catch(()=>null), getStockPrices({}).catch(()=>null)
      ]);
      if (generation.current!==id) return;
      const values = Object.fromEntries(Object.entries(stocks?.data?.prices || {}).map(([s,q])=>[s.toLowerCase(),q.price]));
      const metalPrices = metals?.data?.fallback ? null : metals?.data?.prices;
      setPrices({...values,...crypto?.data?.prices,...metalPrices,usd:1,usdt:1});
      setLoans(legacy);
      setRows(credit || []);
      setUser(account);
      setReady(!!credit && !!account.updated_date && !credit.some(row => row.status !== "active"));
      setError(!credit ? '新借据服务暂不可用，请稍后刷新' : !metalPrices || !crypto?.data?.prices || !stocks?.data?.prices ? '部分行情暂不可用，缺失报价的资产已暂停借入' : '');
      setUpdated(new Date().toLocaleTimeString());
    } catch {
      if (generation.current===id) setError('账户加载失败，请登录后刷新');
    } finally {
      if (generation.current===id) setIsLoading(false);
    }
  };

  const createLoan = async (loanData) => {
    if (!prices[loanData.loan_asset.toLowerCase()] || !prices[loanData.collateral_asset.toLowerCase()]) return {success:false,error:"请刷新报价"};
    try {
      // 1. Create Loan record
      await Loan.create(loanData);
      
      const loanAmountUsd = loanData.loan_amount * (prices[loanData.loan_asset.toLowerCase()] || 1);

      // 2. Create transaction record
      await Transaction.create({
        transaction_type: "loan",
        amount_usd: loanAmountUsd,
        user_email: user.email,
        from_asset: loanData.collateral_asset,
        to_asset: loanData.loan_asset,
        status: "completed"
      });

      // 3. Update user balances - CRITICAL FIX
      const newWalletBalances = { ...user.wallet_balances };
      const newLockedBalances = { ...user.locked_balances || {} }; // Ensure locked_balances is an object

      // Move collateral from available to locked
      const collateralKey = loanData.collateral_asset.toLowerCase();
      newWalletBalances[collateralKey] = (newWalletBalances[collateralKey] || 0) - loanData.collateral_amount;
      newLockedBalances[collateralKey] = (newLockedBalances[collateralKey] || 0) + loanData.collateral_amount;
      
      // Add loan amount to available balance
      const loanAssetKey = loanData.loan_asset.toLowerCase();
      newWalletBalances[loanAssetKey] = (newWalletBalances[loanAssetKey] || 0) + loanData.loan_amount;

      await User.updateMyUserData({ 
        wallet_balances: newWalletBalances,
        locked_balances: newLockedBalances
      });
      
      loadData();
      return { success: true };
    } catch (error) {
      console.error("Error creating loan:", error);
      return { success: false, error: error.message };
    }
  };

  const repayLoan = async (loanId, repaymentAmountUSD, paymentAsset) => {
    try {
      const loan = loans.find(l => l.id === loanId);
      if (!loan) throw new Error("Loan not found");
      if (!user) throw new Error("User data not loaded");

      // --- 1. Calculate Accrued Interest & Total Owed ---
      const loanCreatedDate = new Date(loan.created_date);
      // Ensure interest isn't calculated for the day the loan is taken
      const daysSinceLoan = Math.max(0, Math.floor((new Date() - loanCreatedDate) / (1000 * 60 * 60 * 24)));
      const dailyRate = (loan.interest_rate / 100) / 365;
      const accruedInterest = loan.loan_amount * dailyRate * daysSinceLoan;
      const totalOwed = loan.loan_amount + accruedInterest;

      // --- 2. Check User's Wallet Balance ---
      const paymentAssetPrice = prices[paymentAsset.toLowerCase()] || 1;
      const requiredAssetAmount = repaymentAmountUSD / paymentAssetPrice;
      const userBalance = user.wallet_balances[paymentAsset.toLowerCase()] || 0;

      if (userBalance < requiredAssetAmount) {
        return { success: false, error: `Insufficient ${paymentAsset} balance` };
      }

      // --- 3. Determine Repayment Breakdown & New Loan State ---
      const REPAYMENT_TOLERANCE_USD = 0.01; // Allow for 1 cent of rounding difference
      const isConsideredFullRepayment = Math.abs(totalOwed - repaymentAmountUSD) <= REPAYMENT_TOLERANCE_USD || repaymentAmountUSD > totalOwed;

      let loanUpdatePayload = {};
      let paidInterest = 0;
      let paidPrincipal = 0;
      
      const newWalletBalances = { ...user.wallet_balances };
      const newLockedBalances = { ...user.locked_balances || {} }; // Safe initialization

      if (isConsideredFullRepayment) {
        paidInterest = accruedInterest;
        paidPrincipal = loan.loan_amount;
        // Mark as repaid and clear the principal
        loanUpdatePayload = { status: 'repaid', loan_amount: 0 }; 
        
        // Release collateral
        const collateralKey = loan.collateral_asset.toLowerCase();
        newLockedBalances[collateralKey] = Math.max(0, (newLockedBalances[collateralKey] || 0) - loan.collateral_amount);
        newWalletBalances[collateralKey] = (newWalletBalances[collateralKey] || 0) + loan.collateral_amount;

      } else { // Partial Repayment Logic
        // Payment covers interest first, then principal
        paidInterest = Math.min(repaymentAmountUSD, accruedInterest);
        paidPrincipal = repaymentAmountUSD - paidInterest;
        const newPrincipal = loan.loan_amount - paidPrincipal;
        
        // Update the outstanding principal
        loanUpdatePayload = { loan_amount: newPrincipal };
      }

      // --- 4. Execute Database Updates ---
      
      // a. Deduct from user's wallet and update locked balances if needed
      newWalletBalances[paymentAsset.toLowerCase()] -= requiredAssetAmount;
      await User.updateMyUserData({ 
        wallet_balances: newWalletBalances,
        locked_balances: newLockedBalances
      });

      // b. Update the loan record (status and/or principal)
      await Loan.update(loanId, loanUpdatePayload);

      // c. Create a clear transaction record
      await Transaction.create({
        transaction_type: "repayment",
        amount_usd: repaymentAmountUSD,
        user_email: user.email,
        from_asset: paymentAsset,
        status: "completed",
        description: `Repayment. Principal: $${paidPrincipal.toFixed(2)}, Interest: $${paidInterest.toFixed(2)}.`
      });
      
      loadData();
      return { success: true };
    } catch (error) {
      console.error("Error repaying loan:", error);
      return { success: false, error: error.message };
    }
  };

  const active = rows.filter(row=>row.status==='active');
  const collateral = active.reduce((v,row)=>v+quote(row,prices)*row.units,0)
    + loans.reduce((v,row)=>v+prices[row.collateral_asset.toLowerCase()]*row.collateral_amount,0);
  const debt = active.reduce((v,row)=>v+row.principal,0)
    + loans.reduce((v,row)=>v+prices[row.loan_asset.toLowerCase()]*row.loan_amount,0);
  return (
    <div className="desk min-h-screen p-3 md:p-6">
      <div className="max-w-6xl mx-auto space-y-4">
        <header className="engraving rounded-2xl p-6 sm:p-9">
          <Vault />
          <div className="relative">
            <p className="tracking-widest text-xs text-amber-200">EVE FINANCE　/　CREDIT</p>
            <h1 className="text-3xl font-semibold mt-5">借贷中心</h1>
            <p className="text-sm text-slate-200 mt-3">加密货币 · 代币化美股</p>
            <p className="mt-2 text-sm">最高可借市值的 <b className="text-3xl text-amber-200">70%</b></p>
          </div>
        </header>
        <div className="bg-white rounded-2xl border grid grid-cols-2 md:grid-cols-4 p-4 gap-4 text-sm">
          {[['抵押市值',usd(collateral)],['未还本金',usd(debt)],['活跃借据',active.length+loans.length]].map(([k,v])=>
            <div key={k}><p className="text-slate-500">{k}</p><strong className="text-lg break-all">{ready?v:'—'}</strong></div>)}
          <button onClick={loadData} disabled={isLoading} className="bg-slate-100 rounded-xl hover:bg-teal-50">{isLoading?'刷新中…':'刷新 '+updated}</button>
        </div>
        {error && <p role="alert" className="text-sm text-amber-800">{error}</p>}
        <Tabs defaultValue="crypto" className="space-y-4">
          <TabsList className="grid grid-cols-3 sm:grid-cols-5 h-auto w-full bg-slate-200">
            {[['crypto','加密货币'],['stock','美股'],['calculator','贵金属'],['active','金属借据'],['collateral','金属持仓']].map(([k,label])=>
              <TabsTrigger key={k} value={k} className="py-2 px-1 data-[state=active]:bg-slate-900 data-[state=active]:text-white">{label}</TabsTrigger>)}
          </TabsList>
          {['crypto','stock'].map(group=><TabsContent key={group} value={group}>
            <CreditDesk group={group} user={user} prices={prices} rows={rows} ready={ready} refresh={loadData}/>
          </TabsContent>)}
          <TabsContent value="calculator">
            <LoanCalculator 
              user={user}
              prices={prices}
              onCreateLoan={createLoan}
              isLoading={isLoading}
            />
          </TabsContent>

          <TabsContent value="active">
            <ActiveLoans 
              loans={loans.filter(l => l.status === "active")}
              prices={prices}
              user={user}
              onRepayLoan={repayLoan}
              isLoading={isLoading}
            />
          </TabsContent>

          <TabsContent value="collateral">
            <CollateralOverview 
              user={user}
              loans={loans}
              prices={prices}
              isLoading={isLoading}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}