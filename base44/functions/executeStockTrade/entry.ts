// executeStockTrade - Server-side atomic stock trade execution
// Fixes: race conditions, stale balances, no server-side validation
// 1. Re-fetches user's CURRENT wallet balances from DB (not client state)
// 2. Fetches live stock prices server-side (prevents price manipulation)
// 3. Validates sufficient balance server-side
// 4. Updates balances + creates transaction records atomically
// Supports: market orders (immediate) and limit orders (freeze funds)

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const FEE_RATE = 0.001; // 0.1%
const SPREAD = 0.003;   // 0.3% bid/ask spread — anti-arbitrage: buy at ask (higher), sell at bid (lower)
const BLOCKED_SYMBOLS = new Set(["SKHYV", "GOLD", "SILVER", "PLATINUM", "PALLADIUM"]); // Deprecated tickers + symbols colliding with metal wallet keys — not allowed for stock trading

const DEFAULT_STOCKS = [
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

// Fetch live stock price server-side
async function fetchAlpacaPrice(symbol) {
  const apiKey = Deno.env.get('ALPACA_API_KEY');
  const secretKey = Deno.env.get('ALPACA_SECRET_KEY');
  const res = await fetch(
    `https://data.alpaca.markets/v2/stocks/trades/latest?symbols=${encodeURIComponent(symbol)}`,
    { headers: { 'APCA-API-KEY-ID': apiKey, 'APCA-API-SECRET-KEY': secretKey } }
  );
  if (!res.ok) throw new Error(`Market price unavailable for ${symbol}`);
  const data = await res.json();
  const price = data.trades?.[symbol]?.p || 0;
  if (price <= 0) throw new Error(`No price for ${symbol}`);
  return price;
}

async function fetchStockPrice(symbol) {
  const normalizedSymbol = symbol.toUpperCase();
  const defaultStock = DEFAULT_STOCKS.find(s => s.symbol === normalizedSymbol);

  if (defaultStock) {
    try {
      const url = `https://pro-api.coinmarketcap.com/v1/cryptocurrency/quotes/latest?id=${defaultStock.id}&convert=USD`;
      const res = await fetch(url, {
        headers: {
          "X-CMC_PRO_API_KEY": Deno.env.get("CMC_API_KEY"),
          "Accept": "application/json",
        }
      });
      if (!res.ok) throw new Error('CMC unavailable');
      const json = await res.json();
      const price = json.data?.[String(defaultStock.id)]?.quote?.USD?.price || 0;
      if (price <= 0) throw new Error('CMC price unavailable');
      return price;
    } catch (error) {
      return await fetchAlpacaPrice(normalizedSymbol);
    }
  }

  return await fetchAlpacaPrice(normalizedSymbol);
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { side, symbol, currency, orderType, spendAmount, shares, limitPrice } = body;

    if (!['USD','USDT'].includes(currency) || typeof symbol !== 'string' || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol) || ["USD","USDT","EVE","EUR","GBP","AUD","NZD","CAD","SGD","HKD","JPY","THB","AED","CNH","CNY","TWD","INR","MYR","VND","IDR","LAK","CHF","GOLD","SILVER","PLATINUM","PALLADIUM","XAU","XAG","SKHYV"].includes(symbol)) {
      return Response.json({success:false,error:'Unsupported settlement currency or ticker'},{status:400})
    }
    const positive=n=>(typeof n==='number'||typeof n==='string' && /^\d+(?:\.\d+)?$/.test(n)) && Number.isFinite(Number(n)) && Number(n)>0
    if (!positive(side==='buy'?spendAmount:shares) || (orderType==='limit' && !positive(limitPrice))) {
      return Response.json({success:false,error:'Invalid order values'},{status:400})
    }
    // --- Input validation ---
    if (!side || !symbol || !currency || !orderType) {
      return Response.json({ success: false, error: 'Missing parameters' }, { status: 400 });
    }
    if (side !== 'buy' && side !== 'sell') {
      return Response.json({ success: false, error: 'Invalid side' }, { status: 400 });
    }
    if (orderType !== 'market' && orderType !== 'limit') {
      return Response.json({ success: false, error: 'Invalid order type' }, { status: 400 });
    }
    if (BLOCKED_SYMBOLS.has(symbol.toUpperCase())) {
      return Response.json({ success: false, error: `${symbol} is not available for trading. Please use SKHY instead.` }, { status: 400 });
    }

    const stockKey = symbol.toLowerCase();
    const currencyKey = currency.toLowerCase();

    // --- Re-fetch user's CURRENT balances from database ---
    const users = await base44.asServiceRole.entities.User.filter({ email: user.email });
    if (!users.length) {
      return Response.json({ success: false, error: 'User record not found' }, { status: 404 });
    }
    const userRecord = users[0];
    const currentBalances = { ...(userRecord.wallet_balances || {}) };

    // ==================== LIMIT ORDER: freeze funds ====================
    if (orderType === 'limit') {
      const numLimitPrice = parseFloat(limitPrice);
      if (!numLimitPrice || numLimitPrice <= 0) {
        return Response.json({ success: false, error: 'Invalid limit price' }, { status: 400 });
      }

      if (side === 'buy') {
        const spent = parseFloat(spendAmount);
        if (!spent || spent <= 0) {
          return Response.json({ success: false, error: 'Invalid spend amount' }, { status: 400 });
        }
        // Server-side balance validation
        const newCurrBal = (currentBalances[currencyKey] || 0) - spent;
        if (newCurrBal < -1e-9) {
          return Response.json({
            success: false,
            error: `Insufficient ${currency} balance. Available: ${(currentBalances[currencyKey] || 0).toFixed(2)}, Needed: ${spent.toFixed(2)}`
          }, { status: 400 });
        }
        currentBalances[currencyKey] = Math.max(0, newCurrBal);
        const frozenKey = `frozen_${currencyKey}`;
        currentBalances[frozenKey] = (currentBalances[frozenKey] || 0) + spent;

        const sharesVal = parseFloat(shares) || 0;

        if (!userRecord.updated_date || (await base44.asServiceRole.entities.User.updateMany(
        {id:userRecord.id,updated_date:userRecord.updated_date},
        {$set:{wallet_balances:currentBalances}})).updated!==1) {
        return Response.json({success:false,error:'Balance changed. Refresh and retry.'},{status:409});
      }

        await base44.asServiceRole.entities.Transaction.create({
          transaction_type: "swap",
          user_email: user.email,
          from_asset: currency,
          to_asset: symbol,
          amount_usd: spent,
          fee_usd: 0,
          exchange_rate: numLimitPrice,
          status: "pending",
          description: JSON.stringify({
            limitPrice: numLimitPrice,
            side,
            shares: sharesVal,
            currency,
            symbol,
          }),
        });

        return Response.json({
          success: true,
          message: `Limit buy order placed @ $${numLimitPrice.toFixed(2)}. Funds frozen, awaiting execution.`,
          newBalances: currentBalances,
        });

      } else {
        // Sell limit
        const sharesVal = parseFloat(shares);
        if (!sharesVal || sharesVal <= 0) {
          return Response.json({ success: false, error: 'Invalid shares amount' }, { status: 400 });
        }
        // Server-side balance validation
        const newShares = (currentBalances[stockKey] || 0) - sharesVal;
        if (newShares < -1e-9) {
          return Response.json({
            success: false,
            error: `Insufficient ${symbol} balance. Available: ${(currentBalances[stockKey] || 0).toFixed(6)}, Needed: ${sharesVal.toFixed(6)}`
          }, { status: 400 });
        }
        currentBalances[stockKey] = Math.max(0, newShares);
        const frozenKey = `frozen_${stockKey}`;
        currentBalances[frozenKey] = (currentBalances[frozenKey] || 0) + sharesVal;

        if (!userRecord.updated_date || (await base44.asServiceRole.entities.User.updateMany(
        {id:userRecord.id,updated_date:userRecord.updated_date},
        {$set:{wallet_balances:currentBalances}})).updated!==1) {
        return Response.json({success:false,error:'Balance changed. Refresh and retry.'},{status:409});
      }

        await base44.asServiceRole.entities.Transaction.create({
          transaction_type: "swap",
          user_email: user.email,
          from_asset: symbol,
          to_asset: currency,
          amount_usd: sharesVal * numLimitPrice,
          fee_usd: 0,
          exchange_rate: numLimitPrice,
          status: "pending",
          description: JSON.stringify({
            limitPrice: numLimitPrice,
            side,
            shares: sharesVal,
            currency,
            symbol,
          }),
        });

        return Response.json({
          success: true,
          message: `Limit sell order placed @ $${numLimitPrice.toFixed(2)}. Shares frozen, awaiting execution.`,
          newBalances: currentBalances,
        });
      }
    }

    // ==================== MARKET ORDER: execute immediately ====================
    // Fetch live price SERVER-SIDE (prevents price manipulation)
    const marketPrice = await fetchStockPrice(symbol);
    if (!Number.isFinite(marketPrice) || marketPrice <= 0) {
      return Response.json({ success: false, error: `Unable to fetch live price for ${symbol}` }, { status: 400 });
    }

    if (side === 'buy') {
      const spent = parseFloat(spendAmount);
      if (!spent || spent <= 0) {
        return Response.json({ success: false, error: 'Invalid spend amount' }, { status: 400 });
      }
      // Server-side balance validation
      const newCurrBal = (currentBalances[currencyKey] || 0) - spent;
      if (newCurrBal < 0) {
        return Response.json({
          success: false,
          error: `Insufficient ${currency} balance. Available: ${(currentBalances[currencyKey] || 0).toFixed(2)}, Needed: ${spent.toFixed(2)}`
        }, { status: 400 });
      }

      const askPrice = marketPrice * (1 + SPREAD);  // buy at ask
      const fee = spent * FEE_RATE;
      const sharesReceived = (spent - fee) / askPrice;

      currentBalances[currencyKey] = newCurrBal;
      currentBalances[stockKey] = (currentBalances[stockKey] || 0) + sharesReceived;

      const eveReward = fee * 100;
      if (eveReward > 0) {
        currentBalances.eve = (currentBalances.eve || 0) + eveReward;
      }

      if (!userRecord.updated_date || (await base44.asServiceRole.entities.User.updateMany(
        {id:userRecord.id,updated_date:userRecord.updated_date},
        {$set:{wallet_balances:currentBalances}})).updated!==1) {
        return Response.json({success:false,error:'Balance changed. Refresh and retry.'},{status:409});
      }

      await base44.asServiceRole.entities.Transaction.create({
        transaction_type: "swap",
        user_email: user.email,
        from_asset: currency,
        to_asset: symbol,
        amount_usd: spent,
        fee_usd: fee,
        exchange_rate: askPrice,
        executed_quantity: sharesReceived,
        status: "completed",
      });

      if (eveReward > 0) {
        await base44.asServiceRole.entities.Transaction.create({
          transaction_type: "eve_reward",
          user_email: user.email,
          to_asset: "EVE",
          amount_usd: fee,
          eve_amount: eveReward,
          status: "completed",
        });
      }

      return Response.json({
        success: true,
        message: `Bought successfully! Received ${sharesReceived.toFixed(6)} ${symbol}`,
        sharesReceived,
        execPrice: askPrice,
        newBalances: currentBalances,
      });

    } else {
      // Sell
      const sharesVal = parseFloat(shares);
      if (!sharesVal || sharesVal <= 0) {
        return Response.json({ success: false, error: 'Invalid shares amount' }, { status: 400 });
      }
      // Server-side balance validation
      const newShares = (currentBalances[stockKey] || 0) - sharesVal;
      if (newShares < 0) {
        return Response.json({
          success: false,
          error: `Insufficient ${symbol} balance. Available: ${(currentBalances[stockKey] || 0).toFixed(6)}, Needed: ${sharesVal.toFixed(6)}`
        }, { status: 400 });
      }

      const bidPrice = marketPrice * (1 - SPREAD);  // sell at bid
      const gross = sharesVal * bidPrice;
      const fee = gross * FEE_RATE;
      const netUsdt = gross - fee;

      currentBalances[stockKey] = newShares;
      currentBalances[currencyKey] = (currentBalances[currencyKey] || 0) + netUsdt;

      const eveReward = fee * 100;
      if (eveReward > 0) {
        currentBalances.eve = (currentBalances.eve || 0) + eveReward;
      }

      if (!userRecord.updated_date || (await base44.asServiceRole.entities.User.updateMany(
        {id:userRecord.id,updated_date:userRecord.updated_date},
        {$set:{wallet_balances:currentBalances}})).updated!==1) {
        return Response.json({success:false,error:'Balance changed. Refresh and retry.'},{status:409});
      }

      await base44.asServiceRole.entities.Transaction.create({
        transaction_type: "swap",
        user_email: user.email,
        from_asset: symbol,
        to_asset: currency,
        amount_usd: gross,
        fee_usd: fee,
        exchange_rate: bidPrice,
        executed_quantity: sharesVal,
        status: "completed",
      });

      if (eveReward > 0) {
        await base44.asServiceRole.entities.Transaction.create({
          transaction_type: "eve_reward",
          user_email: user.email,
          to_asset: "EVE",
          amount_usd: fee,
          eve_amount: eveReward,
          status: "completed",
        });
      }

      return Response.json({
        success: true,
        message: `Sold successfully! Received $${netUsdt.toFixed(2)} ${currency}`,
        netUsdt,
        execPrice: bidPrice,
        newBalances: currentBalances,
      });
    }

  } catch (error) {
    return Response.json({ success: false, error: 'Service unavailable. Please check status before retrying.' }, { status: 500 });
  }
});