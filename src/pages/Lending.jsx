import {currentPrices} from '../../base44/shared/forex.js'
import {useFreshFx} from '@/hooks/useFreshFx'
import { useUi } from '@/components/common/LanguageProvider';
import { receipt } from '../components/lending/creditReceipt.js';
import { walletOperation } from '@/lib/walletOperation';
import React, { useState, useEffect } from "react";
import { User, Loan } from "@/entities/all";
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
  const ui = useUi();
  const [user, setUser] = useState(null);
  const [loans, setLoans] = useState([]);
  const [snapshot,setPrices] = useState({prices:{}})
  const prices=currentPrices(snapshot.prices,useFreshFx(snapshot.fxAt)?snapshot.fxAt:null)
  const [isLoading, setIsLoading] = useState(true);

  const [rows,setRows] = useState([]);
  const [error,setError] = useState('');
  const [updated,setUpdated] = useState('');
  const [ready,setReady] = useState(false);
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const inFlight=React.useRef(false)
  const generation = React.useRef(0);
  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    const id = ++generation.current;
    setIsLoading(true);
    setReady(false);
    try {
      const bounded=async task=>{
        let timer
        try {return await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),10000)})])}
        finally {clearTimeout(timer)}
      }
      const account = await bounded(User.me());
      if (!account?.email) throw Error();
      const [legacy,credit,metals,crypto,stocks] = await bounded(Promise.all([
        Loan.filter({$or:[{user_email:account.email},{created_by_id:account.id}],status:'active'}, '-created_date'),
        base44.entities.SecuredLoan.filter({user_email:account.email,status:{$in:['active','opening','closing']}},'-created_date').catch(()=>null),
        getMetalPrices().catch(()=>null), getCryptoPrices({}).catch(()=>null), getStockPrices({}).catch(()=>null)
      ]));
      if (generation.current!==id) return;
      const values = Object.fromEntries(Object.entries(stocks?.data?.prices || {}).map(([s,q])=>[s.toLowerCase(),q.price]));
      const metalPrices = metals?.data?.fallback ? null : metals?.data?.prices;
      const prices={...values,...crypto?.data?.prices,...metalPrices,usd:1,usdt:1}
      if(metals?.data?.metalSource!=='spot')for(const key of ['gold','silver','platinum','palladium'])delete prices[key]
      setPrices({prices,fxAt:Date.parse(metals?.data?.forexUpdatedAt)});
      setLoans(legacy);
      setRows(credit || []);
      setUser(account);
      setReady(!!credit && !!account.updated_date && !credit.some(row => row.status !== "active"));
      setError(!credit ? ui("新借据服务暂不可用，请稍后刷新") : !metalPrices || !crypto?.data?.prices || !stocks?.data?.prices ? ui("部分行情暂不可用，缺失报价的资产已暂停借入") : '');
      setUpdated(new Date().toLocaleTimeString());
    } catch {
      if (generation.current===id) setError(ui("账户加载失败，请登录后刷新"));
    } finally {
      if (generation.current===id) setIsLoading(false);
    }
  };

  async function submitCredit(review) {
    if (inFlight.current) return
    inFlight.current=true
    setBusy(true)
    setNotice(ui("申请已提交，正在核对借据和钱包。请勿重复操作。"))
    try {
      const request={...review,requestId:crypto.randomUUID()}
      const result=await receipt(request,
        payload=>base44.functions.invoke('securedCredit',payload),
        async payload=>{
          const filter=payload.action==='borrow'?{request_id:payload.requestId}:{id:payload.id}
          const [row]=await base44.entities.SecuredLoan.filter({user_email:user.email,...filter},'-created_date',1)
          return row
        })
      setNotice(result.success ? (review.action==='borrow' ? (ui("借款已到账 ·") + " ")+review.principal.toFixed(2)+' '+review.currency+(" " + ui("· 抵押资产已锁定")) : ui("已结清，抵押资产已解锁")) : result.error)
    } catch {setNotice(ui("请先核对借据及余额，勿重复提交。"))}
    finally {
      inFlight.current=false
      setBusy(false)
      void loadData()
    }
  }

  async function processMetal(action,payload) {
    try {
      await walletOperation(action,payload);
      await loadData();
      return {success:true};
    } catch (e) {
      return {success:false,error:e.message};
    }
  }
  const createLoan = row => processMetal('metalLoan',{
    asset:row.collateral_asset, units:row.collateral_amount,
    amount:row.loan_amount, currency:row.loan_asset
  });
  const repayLoan = (id,amount,payment,debit) => processMetal('repayMetal',{id,amount,payment,debit});

  const active = rows.filter(row=>row.status==='active');
  const collateral = active.reduce((v,row)=>v+quote(row,prices)*row.units,0)
    + loans.reduce((v,row)=>v+prices[row.collateral_asset.toLowerCase()]*row.collateral_amount,0);
  const debt = active.reduce((v,row)=>v+row.principal,0)
    + loans.reduce((v,row)=>v+prices[row.loan_asset.toLowerCase()]*row.loan_amount,0);
  return (
    <div className="desk min-h-screen p-3 md:p-6">
      <div className="max-w-6xl mx-auto space-y-4">
        <header className="engraving rounded-2xl p-4 sm:p-6">
          <Vault />
          <div className="relative">
            <p className="tracking-widest text-xs text-amber-200">EVE FINANCE　/　CREDIT</p>
            <h1 className="text-3xl font-semibold mt-2">{ui("借贷中心")}</h1>
            <p className="text-sm text-slate-200 mt-1">{ui("加密货币 · 代币化美股")}</p>
            <p className="mt-2 text-sm">{ui("最高可借市值的")} <b className="text-3xl text-amber-200">70%</b></p>
          </div>
        </header>
        <div className="bg-white rounded-2xl border grid grid-cols-2 md:grid-cols-4 p-4 gap-4 text-sm">
          {[[ui("抵押市值"),usd(collateral)],[ui("未还本金"),usd(debt)],[ui("活跃借据"),active.length+loans.length]].map(([k,v])=>
            <div key={k}><p className="text-slate-500">{k}</p><strong className="text-lg break-all">{ready?v:'—'}</strong></div>)}
          <button onClick={loadData} disabled={isLoading} className="bg-slate-100 rounded-xl hover:bg-teal-50">{isLoading?ui("刷新中…"):(ui("刷新") + " ")+updated}</button>
        </div>
        {error && <p role="alert" className="text-sm text-amber-800">{error}</p>}
        {notice && <div role="status" className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm font-semibold text-teal-950">{notice}</div>}
        <Tabs defaultValue="crypto" className="space-y-4">
          <TabsList className="grid grid-cols-3 sm:grid-cols-5 h-auto w-full bg-slate-200">
            {[['crypto',ui("加密货币")],['stock',ui("美股")],['calculator',ui("贵金属")],['active',ui("金属借据")],['collateral',ui("金属持仓")]].map(([k,label])=>
              <TabsTrigger key={k} value={k} className="py-2 px-1 data-[state=active]:bg-slate-900 data-[state=active]:text-white">{label}</TabsTrigger>)}
          </TabsList>
          {['crypto','stock'].map(group=><TabsContent key={group} value={group}>
            <CreditDesk group={group} user={user} prices={prices} rows={rows} ready={ready} busy={busy} onSubmit={submitCredit}/>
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
            {loans.some(loan=>!loan.ledger_verified) && <p className="mb-3 text-sm text-amber-800">{ui("历史借据需先由客服核对锁仓记录。请在还款前联系平台。")}</p>}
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