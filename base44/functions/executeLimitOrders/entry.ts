import { wholeShareBuy, budgetBuy } from '../../shared/stockOrder.js'
import { postWallet } from '../../shared/posting.js'
// executeLimitOrders - Checks pending limit orders and executes them if market price conditions are met
// BUY limit: executes when market price <= limit price
// SELL limit: executes when market price >= limit price

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { secrets } from 'base44:runtime';

const FEE_RATE = 0.001;
const SPREAD = 0.003;   // 0.3% bid/ask spread — anti-arbitrage
const BLOCKED_SYMBOLS = new Set(["SKHYV", "GOLD", "SILVER", "PLATINUM", "PALLADIUM"]); // Deprecated tickers + metal-colliding symbols — skip execution

const STOCKS = [
  { symbol: "AAPL",   id: 39491 },
  { symbol: "MSFT",   id: 39495 },
  { symbol: "NVDA",   id: 38153 },
  { symbol: "AMZN",   id: 39471 },
  { symbol: "GOOGL",  id: 39470 },
  { symbol: "META",   id: 39513 },
  { symbol: "TSLA",   id: 38152 },
  { symbol: "AMD",    id: 39489 },
  { symbol: "INTC",   id: 39472 },
  { symbol: "SNDK",   id: 39507 },
  { symbol: "MU",     id: 39469 },
  { symbol: "MSTR",   id: 39473 },
  { symbol: "PLTR",   id: 39475 },
  { symbol: "HOOD",   id: 39478 },
  { symbol: "NFLX",   id: 39479 },
  { symbol: "ORCL",   id: 39482 },
  { symbol: "COIN",   id: 39483 },
  { symbol: "BABA",   id: 39486 },
  { symbol: "OPENAI", id: 39485 },
  { symbol: "CRWV",   id: 39497 },
];

async function fetchPrices() {
  const ids = STOCKS.map(s => s.id).join(",");
  const url = `https://pro-api.coinmarketcap.com/v1/cryptocurrency/quotes/latest?id=${ids}&convert=USD`;
  const res = await fetch(url, {
    headers: {
      "X-CMC_PRO_API_KEY": secrets.get("CMC_API_KEY"),
      "Accept": "application/json",
    }
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.status?.error_message || "CMC API error");
  const prices = {};
  for (const stock of STOCKS) {
    const entry = json.data?.[String(stock.id)];
    if (entry?.quote?.USD?.price > 0) {
      prices[stock.symbol] = entry.quote.USD.price;
    }
  }
  return prices;
}

// Fetch prices for custom (non-default) stock symbols via Alpaca
async function fetchAlpacaPrices(symbols) {
  const apiKey = secrets.get("ALPACA_API_KEY");
  const secretKey = secrets.get("ALPACA_SECRET_KEY");
  const symStr = symbols.join(",");
  const prices = {};

  try {
    const tradeRes = await fetch(
      `https://data.alpaca.markets/v2/stocks/trades/latest?symbols=${encodeURIComponent(symStr)}`,
      {
        headers: {
          'APCA-API-KEY-ID': apiKey,
          'APCA-API-SECRET-KEY': secretKey,
        }
      }
    );

    if (!tradeRes.ok) return prices;

    const tradeData = await tradeRes.json();
    for (const [symbol, trade] of Object.entries(tradeData.trades || {})) {
      const price = trade.p || 0;
      if (price > 0) prices[symbol] = price;
    }
  } catch (e) {
    // Best effort — custom symbols without prices will be skipped
  }

  return prices;
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== "admin") {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    // Fetch all pending swap transactions
    const pendingTxs = await base44.asServiceRole.entities.Transaction.filter({
      transaction_type: "swap",
      status: "pending",
    });

    if (!pendingTxs.length) {
      return Response.json({ message: "No pending limit orders.", executed: 0 });
    }

    // Always fetch Alpaca for every pending symbol and CMC in parallel.
    // Alpaca is authoritative for execution; CMC remains a fallback cross-check.
    const pendingSymbols = new Set();
    for (const tx of pendingTxs) {
      let orderInfo;
      try { orderInfo = JSON.parse(tx.description || "{}"); } catch { continue; }
      if (orderInfo.symbol) pendingSymbols.add(String(orderInfo.symbol).toUpperCase());
    }

    const [cmcResult, alpacaResult] = await Promise.allSettled([
      fetchPrices(),
      fetchAlpacaPrices([...pendingSymbols]),
    ]);
    const cmcPrices = cmcResult.status === "fulfilled" ? cmcResult.value : {};
    const alpacaPrices = alpacaResult.status === "fulfilled" ? alpacaResult.value : {};
    const prices = { ...cmcPrices, ...alpacaPrices };

    let executed = 0;
    let errors = [];

    for (const tx of pendingTxs) {
      // Parse limit order info from description
      let orderInfo;
      try {
        orderInfo = JSON.parse(tx.description || "{}");
      } catch {
        continue; // Not a limit order we manage
      }
      if (!orderInfo.limitPrice || !orderInfo.side || !orderInfo.symbol) continue;

      const { limitPrice, side, shares, currency, symbol } = orderInfo;
      if (!['USD','USDT'].includes(currency) || !['buy','sell'].includes(side) || !Number.isFinite(limitPrice) || limitPrice<=0 || typeof symbol !== 'string' || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol) || ["USD","USDT","EVE","EUR","GBP","AUD","NZD","CAD","SGD","HKD","JPY","THB","AED","CNH","CNY","TWD","INR","MYR","VND","IDR","LAK","CHF","GOLD","SILVER","PLATINUM","PALLADIUM","XAU","XAG","SKHYV"].includes(symbol)) continue;
      const normalizedSymbol = String(symbol).toUpperCase();
      if (BLOCKED_SYMBOLS.has(normalizedSymbol)) continue;
      const marketPrice = prices[normalizedSymbol];
      if (!Number.isFinite(marketPrice) || marketPrice<=0) continue;

      // Check execution condition against the ACTUAL fill price (incl. spread),
      // guaranteeing the fill is never worse than the customer's limit price
      const askPrice = marketPrice * (1 + SPREAD);  // buy fills at ask
      const bidPrice = marketPrice * (1 - SPREAD);  // sell fills at bid
      const shouldExecute = side === "buy"
        ? askPrice <= limitPrice   // Buy: fill price (ask) <= limit — pays no more than limit
        : bidPrice >= limitPrice;  // Sell: fill price (bid) >= limit — receives no less than limit

      if (!shouldExecute) continue;
      // Older cash mandates remain capped. Return any unspent funds on fill.
      if (side === 'sell' && (!Number.isSafeInteger(shares) || shares < 1)) continue;
      const { quantityMode = 'amount' } = orderInfo;
      if (!['amount','shares'].includes(quantityMode)) continue;
      const fixed = quantityMode === 'shares';
      const fill = side === 'buy'
        ? (fixed ? wholeShareBuy(shares, askPrice) : budgetBuy(tx.amount_usd, askPrice))
        : null;
      if (side === 'buy' && !fill) continue;
      if (fixed && (side !== 'buy' || !fill || fill.amount > tx.amount_usd ||
          wholeShareBuy(shares, limitPrice)?.amount !== tx.amount_usd)) {
        errors.push({ id: tx.id, reason: 'Invalid share reservation' });
        continue;
      }

      // Risk control: order must still be pending (not cancelled / already filled)
      const fresh = await base44.asServiceRole.entities.Transaction.get(tx.id);
      if (fresh?.status !== "pending" || !tx.updated_date || fresh.updated_date !== tx.updated_date) continue;

      // Fetch the user's current balances
      const users = await base44.asServiceRole.entities.User.filter({ email: tx.user_email });
      if (!users.length) continue;
      const userRecord = users[0];
      const newBalances = { ...(userRecord.wallet_balances || {}) };
      const stockKey = normalizedSymbol.toLowerCase();
      const currencyKey = (currency || "USDT").toLowerCase();
      const frozenCurrKey = `frozen_${currencyKey}`;
      const frozenStockKey = `frozen_${stockKey}`;

      // Risk control: frozen collateral must fully cover the order (spot, no leverage)
      const needed = side === "buy" ? tx.amount_usd : shares;
      const frozenKey = side === "buy" ? frozenCurrKey : frozenStockKey;
      if ((newBalances[frozenKey] || 0) + 1e-9 < needed) {
        errors.push({ id: tx.id, reason: `insufficient ${frozenKey}` });
        continue;
      }

      if (!userRecord.updated_date || !Number.isFinite(needed) || needed<=0) continue;
      const claimed=await base44.asServiceRole.entities.Transaction.updateMany(
        {id:tx.id,updated_date:tx.updated_date,status:'pending'},{$set:{status:'processing_review'}});
      if(claimed.updated!==1) continue;
      let posting
      const commitWallet=async()=>{
        posting=await postWallet(base44.asServiceRole.entities,userRecord,{wallet_balances:newBalances},'fill:'+tx.id)
          .catch(async error=>{
            if(!error?.notPosted)throw error
            // Nothing was written: requeue this order and keep serving other customers.
            await base44.asServiceRole.entities.Transaction.update(tx.id,{status:'pending'})
            errors.push({id:tx.id,reason:'wallet busy'})
            return null
          })
        return posting
      };
      if (side === "buy") {
        const spent = fill.amount;
        const fee = fill.fee;
        const sharesReceived = fill.net;
        const released = Number((tx.amount_usd - spent).toFixed(10));
        const eveReward = fee * 100;

        // Unfreeze and apply
        newBalances[frozenCurrKey] = Math.max(0, (newBalances[frozenCurrKey] || 0) - tx.amount_usd);
        if (released > 0) newBalances[currencyKey] = (newBalances[currencyKey] || 0) + released;
        newBalances[stockKey] = (newBalances[stockKey] || 0) + sharesReceived;
        if (eveReward > 0) newBalances.eve = (newBalances.eve || 0) + eveReward;

        // Update transaction to completed
        if(!await commitWallet()) continue;
        await base44.asServiceRole.entities.Transaction.update(tx.id, {
          status: "completed",
          amount_usd: spent,
          source_quantity: spent,
          target_quantity: sharesReceived,
          fee_usd: fee,
          exchange_rate: askPrice,
          executed_at:new Date().toISOString(), executed_quantity:sharesReceived,
          description: JSON.stringify({
            ...orderInfo,
            executedAt: new Date().toISOString(),
            executedPrice: askPrice,
            shares:sharesReceived, sharesReceived, released, reserved:tx.amount_usd,
          }),
        });

        if (eveReward > 0) {
          await base44.asServiceRole.entities.Transaction.create({
            transaction_type: "eve_reward",
            user_email: tx.user_email,
            to_asset: "EVE",
            amount_usd: fee,
            eve_amount: eveReward,
            status: "completed",
          });
        }
      } else {
        // Shares were frozen: shares = orderInfo.shares
        const bidPrice = marketPrice * (1 - SPREAD);  // sell at bid
        const gross = shares * bidPrice;
        const fee = gross * FEE_RATE;
        const netUsdt = gross - fee;
        const eveReward = fee * 100;

        // Unfreeze stock, credit currency
        newBalances[frozenStockKey] = Math.max(0, (newBalances[frozenStockKey] || 0) - shares);
        newBalances[currencyKey] = (newBalances[currencyKey] || 0) + netUsdt;
        if (eveReward > 0) newBalances.eve = (newBalances.eve || 0) + eveReward;

        if(!await commitWallet()) continue;
        await base44.asServiceRole.entities.Transaction.update(tx.id, {
          status: "completed",
          fee_usd: fee,
          amount_usd: gross,
          exchange_rate: bidPrice,
          executed_at:new Date().toISOString(), executed_quantity:shares,
          description: JSON.stringify({
            ...orderInfo,
            executedAt: new Date().toISOString(),
            executedPrice: bidPrice,
            netUsdt,
          }),
        });

        if (eveReward > 0) {
          await base44.asServiceRole.entities.Transaction.create({
            transaction_type: "eve_reward",
            user_email: tx.user_email,
            to_asset: "EVE",
            amount_usd: fee,
            eve_amount: eveReward,
            status: "completed",
          });
        }
      }

      await posting.finish()
      executed++;
    }

    return Response.json({ message: `Executed ${executed} limit order(s).`, executed, errors });
  } catch (error) {
    return Response.json({ error: 'Service unavailable. Please check status before retrying.' }, { status: 500 });
  }
}