import StakeReview from './StakeReview'
import CurrencyMark from '@/components/wallet/CurrencyMark'
import { base44 } from '@/api/base44Client'
import { fxKeys } from '../../../base44/shared/forex.js'
import { useLanguage } from '@/components/common/LanguageProvider';
import {cashBalance,positions,availableQuantity,quantity} from '../../../base44/shared/statement.js';
import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PlusCircle, MinusCircle, Search, DollarSign, Lock, Wallet } from "lucide-react";

function FundingMark({asset,amount}){
  const {copy,locale}=useLanguage()
  const [mark,setMark]=useState(null)
  const [loading,setLoading]=useState(false)
  const [failed,setFailed]=useState(false)
  const check=async()=>{
    setLoading(true)
    setMark(null)
    setFailed(false)
    try{
      const {data}=await base44.functions.invoke('getMetalPrices',{bookAsset:asset})
      const book=data?.book
      if(!data?.success||book?.asset!==asset||!(book.rate>0)||!Number.isFinite(book.rate))throw Error()
      setMark(book)
    }catch{setFailed(true)}finally{setLoading(false)}
  }
  const total=Number(amount)*mark?.rate
  return <div className="rounded-xl bg-slate-50 border p-3 text-sm text-slate-700 space-y-1">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>{asset.toUpperCase()} · {copy('按原币入账','Posted in original currency','Dibukukan dalam mata uang asal','Ghi sổ theo nguyên tệ','บันทึกตามสกุลเงินเดิม')}</strong>
      <Button type="button" variant="outline" size="sm" disabled={loading} onClick={check}>
        {loading?'…':copy('预查记账汇率','Preview book rate','Cek kurs pembukuan','Xem tỷ giá ghi sổ','ตรวจสอบอัตราบัญชี')}
      </Button>
    </div>
    <div aria-live="polite" className="text-xs leading-5 tabular-nums">
      {failed&&copy('暂时查不到汇率，请稍后重试。','Rate unavailable. Please retry.','Kurs tidak tersedia. Coba lagi.','Chưa có tỷ giá. Vui lòng thử lại.','ไม่มีอัตรา โปรดลองอีกครั้ง')}
      {mark&&<>
        <p>1 {asset.toUpperCase()} = {mark.rate.toFixed(8)} USD · {mark.source} · {mark.asOf}</p>
        {Number.isFinite(total)&&total>0&&<p>≈ {total.toLocaleString(locale,{minimumFractionDigits:2,maximumFractionDigits:2})} USD</p>}
        <p>{copy('美元折算仅用于报表，提交时重新核价。','USD is for reporting only. Rechecked at posting.','USD hanya untuk laporan. Kurs dicek saat dibukukan.','USD chỉ dùng cho báo cáo. Kiểm tra lại khi ghi sổ.','USD ใช้สำหรับรายงานเท่านั้น ตรวจสอบอีกครั้งเมื่อบันทึก')}</p>
      </>}
    </div>
  </div>
}

export default function FundManagement({ users, onAddFunds, onDeductFunds, isLoading }) {
  const {ui} = useLanguage();
  const formatSummary = ([email,target,action,value,currency]) => [email,ui(target),ui(action),value,currency].join(' · ');
  const [selectedUser, setSelectedUser] = useState("");
  const [amount, setAmount] = useState("");
  const [asset, setAsset] = useState("usd");
  const [balanceType, setBalanceType] = useState("wallet"); // "wallet" or "locked"
  const [notes, setNotes] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  const assets = [
    { value: "usd", label: "USD" },
    { value: "sgd", label: "SGD" },
    { value: "aud", label: "AUD" },
    { value: "nzd", label: "NZD" },
    { value: "cnh", label: "CNH" },
    { value: "inr", label: "INR" },
    { value: "myr", label: "MYR" },
    { value: "thb", label: "THB" },
    { value: "vnd", label: "VND" },
    { value: "idr", label: "IDR" },
    { value: "lak", label: "LAK" },
    { value: "usdt", label: "USDT" },
    { value: "gold", label: ui("Gold") },
    { value: "silver", label: ui("Silver") },
    { value: "platinum", label: ui("Platinum") },
    { value: "palladium", label: ui("Palladium") },
    { value: "aapl", label: ui("AAPL (Apple)") },
    { value: "tsla", label: ui("TSLA (Tesla)") },
    { value: "nvda", label: ui("NVDA (Nvidia)") },
    { value: "msft", label: ui("MSFT (Microsoft)") },
    { value: "googl", label: ui("GOOGL (Google)") },
    { value: "amzn", label: ui("AMZN (Amazon)") },
    { value: "meta", label: ui("META (Meta)") },
    { value: "nflx", label: ui("NFLX (Netflix)") },
    { value: "eve", label: ui("EVE Token") }
  ];

  const filteredUsers = users.filter(user => 
    user.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.email?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const [result,setResult] = useState(null)
  const busy = React.useRef(false)
  const selectedUserData = filteredUsers.find(u=>u.id===selectedUser)
  const blocked = isProcessing || result?.review
  const ready = !blocked && !isLoading && !!selectedUserData?.updated_date && Number.isFinite(Number(amount)) && Number(amount)>0

  const submit = async credit => {
    if (!ready || busy.current) return
    const target = balanceType==='wallet'?'可用余额':'锁定余额'
    const summary = [selectedUserData.email,target,credit?'增加':'扣减',amount,asset.toUpperCase()]
    if(!window.confirm(ui("请核对账户、币种和金额。确认后将变更实际余额。")+"\n"+formatSummary(summary)))return
    busy.current=true
    setIsProcessing(true)
    setResult(null)
    const requestId=crypto.randomUUID()
    try {
      const post=credit?onAddFunds:onDeductFunds
      const receipt=await post({id:selectedUser,version:selectedUserData.updated_date,asset,amount:Number(amount),notes,balanceType,requestId})
      if(!receipt?.success){
        setResult({...receipt,summary})
        return
      }
      if(receipt.reference!=='adj:'+requestId || !receipt.transactionId || !Number.isFinite(receipt.after) ||
          receipt.asset!==asset.toUpperCase() || receipt.amount!==Number(amount) || receipt.balanceType!==balanceType)throw Error('Incomplete receipt')
      setResult({...receipt,summary})
      setAmount('')
      setNotes('')
    } catch {
      setResult({summary,reference:'adj:'+requestId,review:true,error:'结果待核对，请查询余额和流水，勿重复提交。'})
    } finally {
      busy.current=false
      setIsProcessing(false)
    }
  }

  return (
    <div className="grid lg:grid-cols-2 gap-8">
      {/* Fund Management Form */}
      <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-blue-600" />
            {ui("Balance Management")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {result && <div className={'rounded-xl p-3 text-sm break-words '+(result.success?'bg-green-50 text-green-900':'bg-amber-50 text-amber-950')}
            role={result.success?'status':'alert'}>
            <strong>{result.success?ui("已核实余额变动"):ui(result.error)}</strong>
            <p>{formatSummary(result.summary)}</p>
            {result.success && <p>{ui("余额")} {quantity(result.before,result.asset)} → {quantity(result.after,result.asset)} {result.asset}</p>}
            <p className="break-all">{ui("核对编号")} {result.reference}</p>
            {result.book && <p className="mt-1 tabular-nums">{ui("价格 / 汇率")} · 1 {result.asset} = {result.book.rate.toFixed(8)} USD<br/>{result.book.source} · {result.book.asOf} · ≈ {result.usd.toLocaleString(undefined,{maximumFractionDigits:2})} USD</p>}
            {result.transactionId && <p className="break-all">{ui("流水")} {result.transactionId}</p>}
          </div>}
          <fieldset disabled={blocked} className="space-y-4 min-w-0">
          <div>
            <Label>{ui("Search User")}</Label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <Input
                placeholder={ui("Search by name or email...")}
                value={searchTerm}
                onChange={(e) => {setSearchTerm(e.target.value);setSelectedUser("")}}
                className="pl-9"
              />
            </div>
          </div>

          <div>
            <Label>{ui("Select User")}</Label>
            <Select value={selectedUser} onValueChange={setSelectedUser}>
              <SelectTrigger>
                <SelectValue placeholder={ui("Choose a user")} />
              </SelectTrigger>
              <SelectContent className="max-h-48">
                {filteredUsers.length > 0 ? (
                  filteredUsers.map(user => (
                    <SelectItem key={user.id} value={user.id}>
                      {user.full_name} ({user.email})
                    </SelectItem>
                  ))
                ) : (
                  <SelectItem value="no-user" disabled>
                    {ui("No user found")}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>{ui("Asset")}</Label>
              <Select value={asset} disabled={blocked} onValueChange={setAsset}>
                <SelectTrigger aria-label={ui("Asset")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {assets.map(assetOption => (
                    <SelectItem key={assetOption.value} value={assetOption.value}>
                      <span className="inline-flex items-center gap-2">
                        <CurrencyMark code={assetOption.value.toUpperCase()} size={20}/>
                        {assetOption.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>{ui("Amount")}</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
          </div>

          {fxKeys.includes(asset)&&<FundingMark key={asset} asset={asset} amount={amount}/>}
          <div>
            <Label>{ui("Balance Type")}</Label>
            <Select value={balanceType} onValueChange={setBalanceType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="wallet">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4" />
                    {ui("Available Balance")}
                  </div>
                </SelectItem>
                <SelectItem value="locked">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4" />
                    {ui("Locked Balance")}
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>{ui("Admin Notes")}</Label>
            <Textarea
              placeholder={ui("Reason for balance adjustment...")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </div>

          <div className="flex gap-4">
            <Button
              onClick={()=>submit(true)}
              disabled={!ready}
              className="flex-1 bg-green-600 hover:bg-green-700"
            >
              {isProcessing ? (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />
              ) : (
                <PlusCircle className="w-4 h-4 mr-2" />
              )}
              {ui("Add Funds")}
            </Button>

            <Button
              onClick={()=>submit(false)}
              disabled={!ready}
              variant="outline"
              className="flex-1 border-red-300 text-red-600 hover:bg-red-50"
            >
              {isProcessing ? (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-red-600 mr-2" />
              ) : (
                <MinusCircle className="w-4 h-4 mr-2" />
              )}
              {ui("Deduct Funds")}
            </Button>
          </div>
          </fieldset>
        </CardContent>
      </Card>

      {/* Selected User Balance Preview */}
      <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
        <CardHeader>
          <CardTitle>{ui("User Balance Overview")}</CardTitle>
        </CardHeader>
        <CardContent>
          {selectedUserData ? (
            <div className="space-y-6">
              <div className="p-4 bg-slate-50 rounded-lg">
                <h4 className="font-semibold text-slate-900 mb-2">{selectedUserData.full_name}</h4>
                <p className="text-sm text-slate-600 mb-3">{selectedUserData.email}</p>
                <StakeReview key={selectedUserData.id} email={selectedUserData.email}/>
                
                <div className="max-h-72 overflow-auto tabular-nums">
                  <table className="w-full text-right text-sm">
                    <thead className="sticky top-0 bg-white"><tr>{['持仓','可用','挂单冻结','锁定','合计'].map(label=><th key={label} className="p-2">{ui(label)}</th>)}</tr></thead>
                    <tbody>{positions(selectedUserData).map(p=><tr key={p.symbol} className="border-t">
                      <th className="p-2">{p.symbol.replace('CRYPTO_','')}</th>
                      {[p.free,p.frozen,p.locked,p.total].map((n,i)=><td className="p-2" key={i} title={cashBalance(p.symbol)?undefined:String(n)}>{i===0?availableQuantity(n,p.symbol):quantity(n,p.symbol)}</td>)}
                    </tr>)}</tbody>
                  </table>
                </div>
                <small>{ui("⁺ 表示另有零股，悬停查看实际数量。未按模拟汇率折算。")}</small>
              </div>

              <Tabs defaultValue="available" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="available">{ui("Available Balances")}</TabsTrigger>
                  <TabsTrigger value="locked">{ui("Locked Balances")}</TabsTrigger>
                </TabsList>
                
                <TabsContent value="available" className="space-y-3 mt-4">
                  {assets.map(assetOption => {
                    const balance = selectedUserData.wallet_balances?.[assetOption.value] || 0;
                    return (
                      <div key={`wallet-${assetOption.value}`} className="flex justify-between items-center p-3 bg-slate-50 rounded-md">
                        <span className="font-medium">{assetOption.label}</span>
                        <span className="text-slate-600">
                          {availableQuantity(balance,assetOption.value)}
                        </span>
                      </div>
                    );
                  })}
                </TabsContent>

                <TabsContent value="locked" className="space-y-3 mt-4">
                  {assets.map(assetOption => {
                    const balance = selectedUserData.locked_balances?.[assetOption.value] || 0;
                    return (
                      <div key={`locked-${assetOption.value}`} className="flex justify-between items-center p-3 bg-yellow-50 rounded-md">
                        <span className="font-medium flex items-center gap-2">
                          <Lock className="w-4 h-4 text-yellow-600" />
                          {assetOption.label}
                        </span>
                        <span className="text-slate-600">
                          {availableQuantity(balance,assetOption.value)}
                        </span>
                      </div>
                    );
                  })}
                </TabsContent>
              </Tabs>

              {amount && asset && (
                <div className="mt-4 p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <h5 className="font-medium text-blue-900 mb-2">{ui("Preview Adjustment:")}</h5>
                  <div className="text-sm text-blue-700">
                    {ui("Target:")} {balanceType === 'wallet' ? ui("Available") : ui("Locked")} {asset.toUpperCase()} {ui("Balance")}
                    <br />
                    {ui("Current:")} {quantity((balanceType==='wallet'?selectedUserData.wallet_balances:selectedUserData.locked_balances)?.[asset]??0,asset)}
                    <br />
                    {ui("Adjustment amount:")} {quantity(Number(amount),asset)} {asset.toUpperCase()}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-12">
              <DollarSign className="w-12 h-12 text-slate-400 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-slate-900 mb-2">{ui("Select a User")}</h3>
              <p className="text-slate-600">{ui("Choose a user to view and adjust their balances.")}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}