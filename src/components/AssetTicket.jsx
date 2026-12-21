import {spreadBase,swapQuote} from '../../base44/shared/forex.js'
import { useUi } from '@/components/common/LanguageProvider';
import {availableQuantity,cashBalance,cashText} from '../../base44/shared/statement.js'
import StockPicker from './usstocks/StockPicker'
import React,{useState,useRef} from 'react'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {executeStockTrade} from '@/functions/executeStockTrade'
import {executeSwap} from '@/functions/executeSwap'
import {balance,display,estimate,precise,tradeAmount,stockBuyCap} from '@/lib/assetDesk'

export default function AssetTicket({asset,user,rows,quote,reload,loading}){
  const ui = useUi();
  const {symbol,type}=asset
  const stock=type==='stock'
  const [side,setSide]=useState('buy')
  const [currency,setCurrency]=useState(symbol==='USD'?'USDT':'USD')
  const [mode,setMode]=useState('market')
  const [byShares,setByShares]=useState(false)
  const [text,input]=useState('')
  const [limit,setLimit]=useState('')
  const [review,confirm]=useState(null)
  const [status,report]=useState(null)
  const [busy,lock]=useState(false)
  const sending=useRef(false)
  const buy=side==='buy'
  const source=buy?currency:symbol
  const spread=!stock&&!!spreadBase(symbol,currency)
  const ask=spread&&swapQuote(currency,symbol,1,quote?.price)
  const bid=spread&&swapQuote(symbol,currency,quote?.price,1)
  const lot=type==='cash'&&!['USD','USDT'].includes(symbol)?10000:1
  const stockSell=stock&&!buy
  const wholeInput=stockSell||byShares
  const budgetMode=stock&&buy&&!byShares
  const rawAvailable=user&&rows?balance(user,source,rows).free:null
  const available=stockSell&&rawAvailable!=null?Math.floor(rawAvailable):rawAvailable
  const entered=Number(text)
  const order=estimate({asset,side,currency,amount:entered,byShares,price:quote?.price,limit:mode==='limit'?Number(limit):null})
  const amount=order?.amount
  function fillPercent(percent){
    if(!available)return
    const part=percent===100?available:available*percent/100
    input(stockSell?String(Math.floor(part)):cashBalance(source)?availableQuantity(part,source).replaceAll(',',''):String(part))
  }
  const invalidShares=wholeInput&&text&&(!/^\d+$/.test(text)||!Number.isSafeInteger(entered)||entered<1)
  const shareNote=mode==='limit'?ui("按限价冻结含手续费的金额。成交股数固定，差额自动解冻。"):
    byShares?ui("股数固定，按提交时的最新买价成交。实际扣款可能高于预估，最多使用核对时的可用余额。如需限定买价，请用限价单。"):
      ui("仅买整股，按最新买价结算，含手续费不超过输入预算。未用金额留在钱包。")
  const stale=()=>!quote?.time || Date.now()-quote.time>90000
  const reason=loading&&!user?ui("正在加载账户…"):!user?.updated_date||available==null?ui("余额尚未核实，请刷新"):user.account_status==='suspended'?ui("账户已暂停交易"):
    !quote?.price||stale()?ui("缺少有效报价，请刷新"):quote.blocked?ui("该资产暂停交易"):invalidShares?ui("请输入正整数股数"):(budgetMode?entered:amount)>available?ui("可用余额不足"):budgetMode&&entered>0&&!order&&(mode!=='limit'||Number(limit)>0)?ui("预算不足以买入一整股（含手续费）"):amount>0&&available-amount===available?ui("金额低于余额可处理精度"):text&&!order?ui("请检查数量和价格"):''
  const change=(set,value)=>{set(value);input('');setLimit('');setByShares(false)}
  function preview(){
    if(stale()){report({error:ui("报价已过期，请刷新再核对。")});return}
    if(!order||reason||busy)return
    const maxSpend=stock&&buy?stockBuyCap(order,available):null
    if(stock&&buy&&maxSpend==null)return
    confirm({...order,version:user.updated_date,time:quote.time,maxSpend})
  }
  async function submit(){
    if(!review||sending.current)return
    const o=review
    confirm(null)
    if(user?.updated_date!==o.version||Date.now()-o.time>90000||reason){
      report({error:ui("报价或账户已变化，请刷新后重新核对。")});return
    }
    sending.current=true;lock(true);report(null)
    try{
      const {data}=stock ? await executeStockTrade({
        version:o.version,side:o.side,symbol,currency:o.currency,orderType:o.limit?'limit':'market',
        limitPrice:o.limit,
        ...(o.side==='buy'?{quantityMode:'shares',shares:o.net,maxSpend:o.maxSpend}:{shares:o.amount})
      }) : await executeSwap({version:o.version,fromAsset:o.from,toAsset:o.to,amount:o.amount})
      if(data?.success){
        const actual=stock?(o.side==='buy'?data.sharesReceived:data.netUsdt):data.netAmount
        report({ok:o.limit?(ui("限价单已提交，冻结") + " ")+tradeAmount(o.amount,o.from)+' '+display(o.from):
          (ui("成交成功 · 实收") + " ")+tradeAmount(actual,o.to)+' '+display(o.to)+(o.byShares?((" " + ui("· 实付")) + " ")+cashText(data.spent)+' '+o.currency:'')})
        input('');setLimit('')
      } else report({error:data?.error||ui("请核实订单状态"),hold:data?.review||!data})
    }catch(e){
      const rejected=e?.response?.status===400
      report({error:rejected?e.response.data.error:ui("结果未确认，请核对账单，勿重复提交。"),hold:!rejected})
    }finally{void reload();lock(false);sending.current=false}
  }
  const summary=o=><dl className="ad-summary">
    <div><dt>{o.limit?ui("委托限价"):spread?(o.side==="buy"?ui("买入价"):ui("卖出价"))+" · "+lot.toLocaleString("en-US")+" "+symbol:ui("预估单价")}</dt><dd>{cashText(o.rate*lot)} {o.currency}</dd></div>
    <div><dt>{o.limit?ui("冻结（含手续费）"):o.byShares?ui("预计支付（含手续费）"):ui("支付")}</dt><dd>{tradeAmount(o.amount,o.from)} {display(o.from)}</dd></div>
    {o.budget!=null&&<div><dt>{o.limit?ui("未冻结预算"):ui("预计剩余预算")}</dt><dd>{cashText(Number((o.budget-o.amount).toFixed(10)))} {o.currency}</dd></div>}
    {o.fee>0&&<div><dt>{ui("预计手续费 ·")} {stock?'0.1':'0.5'}%</dt><dd>{tradeAmount(o.fee,o.feeAsset)} {display(o.feeAsset)}</dd></div>}
    <div><dt>{o.byShares?ui("固定买入股数"):spread?ui("预计到账"):ui("预计净到账")}</dt><dd>{tradeAmount(o.net,o.to)} {display(o.to)}</dd></div>
  </dl>
  return <section className="ad-box ad-ticket" id="deal">
    {stock?<div className="mb-3 flex items-center justify-between gap-2">
      <StockPicker symbol={symbol} user={user} disabled={busy} refresh={reload}/>
      <span className="text-sm text-slate-500">USD · {cashText(quote?.price)}</span>
    </div>:<h2>{ui("资产兑换 ·")} {display(symbol)}</h2>}
    {spread&&<div className="mb-3">
      <small>{lot.toLocaleString("en-US")} {symbol} · {currency}</small>
      <div className="ad-quotes"><span>{ui("买入价")} <b>{ask?cashText(lot/ask.rate):'—'}</b></span><span>{ui("卖出价")} <b>{bid?cashText(lot*bid.rate):'—'}</b></span></div>
    </div>}
    <fieldset disabled={busy||!!status?.hold} className="min-w-0 space-y-3">
      <div className="ad-options">{['buy','sell'].map(s=><button key={s} aria-pressed={side===s} onClick={()=>change(setSide,s)}>{s==='buy'?ui("买入"):ui("卖出")} {display(symbol)}</button>)}</div>
      {stock&&<div className="ad-options">{['market','limit'].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>change(setMode,m)}>{m==='limit'?ui("限价单"):ui("市价单")}</button>)}</div>}
      <label className="flex items-center justify-between">{buy?ui("支付币种"):ui("到账币种")}
        <select value={currency} onChange={e=>change(setCurrency,e.target.value)}>{['USD','USDT'].filter(c=>c!==symbol).map(c=><option key={c}>{c}</option>)}</select>
      </label>
      {mode==='limit'&&<label className="block">{ui("每股限价 ·")} {currency}<input type="number" min="0" step="any" inputMode="decimal" value={limit} onChange={e=>setLimit(e.target.value)}/></label>}
      {stock&&buy&&<div className="ad-options"><button aria-pressed={!byShares} onClick={()=>{setByShares(false);input('')}}>{ui("按金额")}</button><button aria-pressed={byShares} onClick={()=>{setByShares(true);input('')}}>{ui("按股数")}</button></div>}
      <label className="block">{byShares?(ui("买入股数 ·") + " ")+symbol:<>{budgetMode?ui("买入预算"):buy?ui("支付金额"):stockSell?ui("卖出股数"):ui("卖出数量")} · {display(source)}</>}
        <input type="number" step={wholeInput?1:'any'} inputMode={wholeInput?'numeric':'decimal'} min={wholeInput?1:0} placeholder={wholeInput?ui("整股数量"):'0.00'} value={text} onChange={e=>input(e.target.value)}/>
      </label>
      <p className="text-xs break-all text-slate-600">{ui("可用")} {availableQuantity(available,source,precise)} {display(source)}</p>
      {byShares?<p className="text-xs text-slate-600">{shareNote}</p>:<div className="ad-options">{[25,50,75,100].map(p=><button key={p} disabled={!available} onClick={()=>fillPercent(p)}>{p}%</button>)}</div>}
      {budgetMode&&<p className="text-xs text-slate-600">{shareNote}</p>}
      {stockSell&&rawAvailable!==available&&<p className="text-xs text-slate-600">{ui("可卖数量仅含整股，历史零股仍计入估值。")}</p>}
      {order&&!invalidShares&&summary(order)}
      <p className="text-xs leading-5 text-slate-500">{stock&&buy?ui("买价含 0.3% 点差，手续费按实付金额的 0.1% 计算。显示金额保留两位小数，结算使用完整精度。"):stock?ui("卖出仅限整股，成交额扣除 0.1% 手续费，卖价含 0.3% 点差。"):spread?null:ui("手续费 0.5%，从换入资产中扣除。")}{mode==='limit'?ui("限价单成交后才计费。"):stock&&buy?'':ui("提交时重新报价，实收可能变化。")}</p>
      {reason&&<p className="text-amber-800" role="status">{reason}</p>}
      <button className="ad-submit" disabled={!!reason||!order||busy||loading} onClick={preview}>{busy?ui("提交中…"):ui(stock?"核对订单":"核对兑换")}</button>
    </fieldset>
    {status&&<p role="status" className={status.ok?'ad-ok':'ad-error'}>{status.ok||ui(status.error)}</p>}
    <Dialog open={!!review} onOpenChange={v=>{if(!v)confirm(null)}}>
      <DialogContent className="asset-desk rounded-2xl">
        <DialogTitle>{ui(buy?"确认买入":"确认卖出")} {display(symbol)}</DialogTitle>
        <DialogDescription>{spread?ui("提交时重新报价，实收可能变化。"):review?.byShares?shareNote:review?.limit?ui("提交后将冻结支付资产，等待符合限价时成交。"):ui("市价单按提交时的最新报价结算。请核对数量和手续费。")}</DialogDescription>
        {review&&summary(review)}
        {review?.byShares&&!review.limit&&<p className="text-sm text-slate-600">
          {review.budget==null?ui("可用余额"):ui("买入预算")} · {review.budget==null?availableQuantity(review.maxSpend,review.currency):cashText(review.maxSpend)} {review.currency}
        </p>}
        <button className="ad-submit" onClick={submit} disabled={busy}>{review?.byShares&&!review.limit?ui("确认按市价买入"):ui("确认提交")}</button>
      </DialogContent>
    </Dialog>
  </section>
}
