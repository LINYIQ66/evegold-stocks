import { useUi } from '@/components/common/LanguageProvider';
import {cashText} from '../../../base44/shared/statement.js'
import {budgetBuy} from '../../../base44/shared/stockOrder.js'
import { walletOperation } from '@/lib/walletOperation';
import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Clock, X, TrendingUp, TrendingDown, Lock,
  Edit2, Check, AlertCircle, ChevronDown, ChevronUp, RefreshCw
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

const FEE_RATE = 0.001;

export default function USStockPendingOrders({ transactions = [], onRefresh, livePrice, allPrices = {} }) {
  const ui = useUi();
  const [cancellingId, setCancellingId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editPrice, setEditPrice] = useState("");
  const [editError, setEditError] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [collapsed, setCollapsed] = useState(false);

  // Identify stock limit orders by metadata — works for default AND custom-added stocks
  const pendingOrders = transactions.filter(t => {
    if (t.status !== "pending" || t.transaction_type !== "swap") return false;
    let meta = {};
    try { meta = JSON.parse(t.description || "{}"); } catch {}
    return meta.symbol && meta.side && meta.limitPrice;
  });

  const reserved = new Map()
  for(const order of pendingOrders){
    const meta=JSON.parse(order.description)
    if(meta.side!=='buy')continue
    const currency=meta.currency||order.from_asset||'USDT'
    reserved.set(currency,(reserved.get(currency)||0)+Number(order.amount_usd||0))
  }

  const handleCancel = async (order) => {
    setCancellingId(order.id);
    try {
      await walletOperation('cancel',{id:order.id});
      onRefresh();
    } catch (e) {
      console.error(ui("Cancel failed:"), e);
    }
    setCancellingId(null);
  };

  const startEdit = (order) => {
    let meta = {};
    try { meta = JSON.parse(order.description || "{}"); } catch {}
    setEditingId(order.id);
    setEditPrice(String(meta.limitPrice || order.exchange_rate || ""));
    setEditError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditPrice("");
    setEditError("");
  };

  const handleSaveEdit = async (order) => {
    const newPrice = parseFloat(editPrice);
    if (!newPrice || newPrice <= 0) {
      setEditError(ui("请输入有效的价格。"));
      return;
    }

    setSavingId(order.id);
    try {
      await walletOperation('edit',{id:order.id,price:newPrice});
      setEditingId(null);
      setEditPrice("");
      setEditError("");
      onRefresh();
    } catch (e) {
      setEditError(ui("保存失败，请重试。"));
    }
    setSavingId(null);
  };

  if (pendingOrders.length === 0) return null;

  return (
    <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <Clock className="w-4 h-4 text-yellow-500" />
            {ui("待执行限价订单")}
            <Badge className="bg-yellow-100 text-yellow-700 text-xs font-bold">
              {pendingOrders.length}
            </Badge>
          </CardTitle>
          <div className="flex items-center gap-2">
            <button
              onClick={onRefresh}
              className="text-slate-400 hover:text-blue-500 transition-colors"
              title={ui("Refresh")}
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setCollapsed(c => !c)}
              className="text-slate-400 hover:text-slate-600 transition-colors"
            >
              {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2 mt-2">
          <AlertCircle className="w-3.5 h-3.5 text-yellow-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-yellow-700 leading-relaxed">
            {ui("订单待执行期间资金已")}<strong>{ui("冻结")}</strong>{ui("。取消订单后资金将立即返还至可用余额。修改限价不会改变冻结金额。")}
          </p>
        </div>
      </CardHeader>

      <AnimatePresence>
        {!collapsed && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
          >
            <CardContent className="p-3 pt-1 space-y-2">
              <AnimatePresence>
                {pendingOrders.map((order, i) => {
                  let meta = {};
                  try { meta = JSON.parse(order.description || "{}"); } catch {}
                  const { side, currency, symbol, limitPrice, shares, modifiedAt } = meta;
                  const isBuy = side === "buy";
                  const isEditing = editingId === order.id;
                  const isCancelling = cancellingId === order.id;
                  const isSaving = savingId === order.id;
                  const displaySymbol = (symbol || order.to_asset || order.from_asset || "").toUpperCase();
                  const displayPrice = parseFloat(limitPrice || order.exchange_rate || 0);
                  // Use per-symbol price from allPrices, fall back to livePrice only if same symbol
                  const orderMarketPrice = allPrices[displaySymbol]?.price || null;

                  const legacySell = !isBuy && !Number.isSafeInteger(shares);
                  const fixed = isBuy && meta.quantityMode === "shares";
                  let estimatedNote = null;
                  if (legacySell) {
                    estimatedNote = ui("旧零股卖单已暂停，请撤单后按整股重新下单。");
                  } else if (fixed) {
                    estimatedNote = (ui("固定买入") + " ") + shares + (" " + ui("股 · 如需改价，请撤单重挂"));
                  } else if (isBuy) {
                    const fill=budgetBuy(order.amount_usd,displayPrice);
                    estimatedNote = fill?(ui("按限价可买") + " ")+fill.net+(" " + ui("股，低价成交按预算买入整股。")):ui("按限价不足一股，等待价格降低或撤单。");
                  } else if (orderMarketPrice && side === "sell" && shares) {
                    const net = shares * displayPrice * (1 - FEE_RATE);
                    estimatedNote = `预计到账 ${cashText(net)} ${currency}`;
                  }

                  return (
                    <motion.div
                      key={order.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ delay: i * 0.04 }}
                      className={`rounded-xl border transition-all ${
                        isEditing
                          ? "border-blue-300 bg-blue-50/60"
                          : "border-slate-100 bg-slate-50/80 hover:bg-white hover:border-slate-200"
                      }`}
                    >
                      <div className="p-3">
                        <div className="flex items-start gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${
                            isBuy ? "bg-green-100" : "bg-red-100"
                          }`}>
                            {isBuy
                              ? <TrendingUp className="w-4 h-4 text-green-600" />
                              : <TrendingDown className="w-4 h-4 text-red-600" />}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-0.5">
                              <span className="font-bold text-slate-900 text-sm">
                                {isBuy ? ui("买入") : ui("卖出")} {displaySymbol}
                              </span>
                              <Badge className={`text-xs px-1.5 ${isBuy ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"}`}>
                                {isBuy ? ui("限价买入") : ui("限价卖出")}
                              </Badge>
                              <Badge className="bg-yellow-100 text-yellow-700 text-xs px-1.5 flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5" /> {ui("已冻结")}
                              </Badge>
                              {modifiedAt && (
                                <Badge className="bg-blue-100 text-blue-600 text-xs px-1.5">{ui("已修改")}</Badge>
                              )}
                            </div>

                            <div className="text-xs text-slate-500 space-y-0.5">
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                                <span>
                                  {isBuy
                                    ? <><strong className="text-slate-600">${cashText(order.amount_usd)}</strong> {currency || "USDT"} {ui("已冻结")}</>
                                    : <><strong className="text-slate-600">{shares || 0}</strong> {displaySymbol} {ui("已冻结")}</>
                                  }
                                </span>
                                <span className="text-slate-300">|</span>
                                <span>{ui("限价 @")} <strong className="text-slate-700">${cashText(displayPrice)}</strong></span>
                                {orderMarketPrice && (
                                  <>
                                    <span className="text-slate-300">|</span>
                                    <span>{ui("市价")} <strong className={orderMarketPrice >= displayPrice ? "text-green-600" : "text-red-500"}>${cashText(orderMarketPrice)}</strong></span>
                                  </>
                                )}
                              </div>
                              {estimatedNote && <p className="text-indigo-500 font-medium">{estimatedNote}</p>}
                              <p className="text-slate-400">
                                {ui("下单时间")} {order.created_date ? ui.date(order.created_date) : "—"}
                                {modifiedAt && ` · ${ui("已修改")} ${ui.date(modifiedAt)}`}
                              </p>
                            </div>
                          </div>

                          {!isEditing && (
                            <div className="flex gap-1.5 flex-shrink-0">
                              {!fixed && !legacySell && <Button
                                variant="outline"
                                size="sm"
                                onClick={() => startEdit(order)}
                                disabled={isCancelling}
                                className="h-7 px-2 text-blue-600 border-blue-200 hover:bg-blue-50 text-xs gap-1"
                              >
                                <Edit2 className="w-3 h-3" /> {ui("修改")}
                              </Button>}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleCancel(order)}
                                disabled={isCancelling}
                                className="h-7 px-2 text-red-600 border-red-200 hover:bg-red-50 text-xs gap-1"
                              >
                                {isCancelling
                                  ? <div className="w-3 h-3 border-2 border-red-400 border-t-transparent rounded-full animate-spin" />
                                  : <X className="w-3 h-3" />}
                                {ui("取消")}
                              </Button>
                            </div>
                          )}
                        </div>

                        {isEditing && (
                          <motion.div
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="mt-3 pt-3 border-t border-blue-200"
                          >
                            <p className="text-xs font-medium text-slate-700 mb-2">
                              {ui("修改限价")}
                              {orderMarketPrice && <span className="ml-2 text-slate-400 font-normal">{ui("(当前市价: $")}{cashText(orderMarketPrice)})</span>}
                            </p>
                            <div className="flex gap-2 items-start">
                              <div className="flex-1">
                                <div className="relative">
                                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">$</span>
                                  <Input
                                    type="number"
                                    value={editPrice}
                                    onChange={e => { setEditPrice(e.target.value); setEditError(""); }}
                                    placeholder={ui("输入新限价")}
                                    className="pl-7 h-8 text-sm"
                                    step="0.01"
                                    min="0.01"
                                    autoFocus
                                  />
                                </div>
                                {editError && (
                                  <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                                    <AlertCircle className="w-3 h-3" /> {editError}
                                  </p>
                                )}
                                <p className="text-xs text-slate-400 mt-1">
                                  {isBuy ? ui("Ask 价 ≤ 限价时成交。") : ui("Bid 价 ≥ 限价时成交。")} {ui("冻结金额不变。")}
                                </p>
                              </div>
                              <div className="flex gap-1.5 flex-shrink-0">
                                <Button
                                  size="sm"
                                  onClick={() => handleSaveEdit(order)}
                                  disabled={isSaving}
                                  className="h-8 px-3 bg-blue-600 hover:bg-blue-700 text-xs gap-1"
                                >
                                  {isSaving
                                    ? <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                    : <Check className="w-3 h-3" />}
                                  {ui("保存")}
                                </Button>
                                <Button variant="outline" size="sm" onClick={cancelEdit} disabled={isSaving} className="h-8 px-3 text-xs">
                                  {ui("放弃")}
                                </Button>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              <div className="pt-2 border-t border-slate-100">
                <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                  {[...reserved].map(([currency,amount])=><span key={currency}>
                    {ui("买入冻结")} <strong className="text-slate-700">{cashText(amount)} {currency}</strong>
                  </span>)}
                  <span>
                    <strong className="text-slate-700">
                      {pendingOrders.filter(o => { let m = {}; try { m = JSON.parse(o.description || "{}"); } catch {} return m.side === "sell"; }).length}
                    </strong> {ui("笔卖出订单待执行")}
                  </span>
                </div>
              </div>
            </CardContent>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}