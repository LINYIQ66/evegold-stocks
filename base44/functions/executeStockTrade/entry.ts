import { legacyOrder, fractionPrices } from '../../shared/legacyShares.js'
import { wholeShareBuy, budgetBuy } from '../../shared/stockOrder.js'
import { postWallet } from '../../shared/posting.js'
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';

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
function requireRecent(stamp){
  const age=Date.now()-Date.parse(stamp)
  if(!Number.isFinite(age)||age< -300000||age>3600000)throw Error('Stale price')
}

async function fetchAlpacaPrice(symbol,strict=false) {
  const apiKey = Deno.env.get('ALPACA_API_KEY');
  const secretKey = Deno.env.get('ALPACA_SECRET_KEY');
  const res = await fetch(
    `https://data.alpaca.markets/v2/stocks/trades/latest?symbols=${encodeURIComponent(symbol)}`,
    { headers: { 'APCA-API-KEY-ID': apiKey, 'APCA-API-SECRET-KEY': secretKey } }
  );
  if (!res.ok) throw new Error(`Market price unavailable for ${symbol}`);
  const data = await res.json();
  if(strict)requireRecent(data.trades?.[symbol]?.t)
  const price = data.trades?.[symbol]?.p || 0;
  if (price <= 0) throw new Error(`No price for ${symbol}`);
  return price;
}

async function fetchStockPrice(symbol,strict=false) {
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
      if(strict)requireRecent(json.data?.[String(defaultStock.id)]?.quote?.USD?.last_updated)
      const price = json.data?.[String(defaultStock.id)]?.quote?.USD?.price || 0;
      if (price <= 0) throw new Error('CMC price unavailable');
      return price;
    } catch (error) {
      return await fetchAlpacaPrice(normalizedSymbol,strict);
    }
  }

  return await fetchAlpacaPrice(normalizedSymbol,strict);
}

function batchPrice(symbols){
  async function read(url,headers){
    const response=await fetch(url,{headers,signal:AbortSignal.timeout(3500)})
    if(!response.ok)throw Error('Quote unavailable')
    return response.json()
  }
  return fractionPrices(symbols,DEFAULT_STOCKS,
    ids=>read('https://pro-api.coinmarketcap.com/v1/cryptocurrency/quotes/latest?id='+ids.join(',')+'&convert=USD',
      {'X-CMC_PRO_API_KEY':Deno.env.get('CMC_API_KEY'),Accept:'application/json'}),
    list=>read('https://data.alpaca.markets/v2/stocks/trades/latest?symbols='+encodeURIComponent(list.join(',')),
      {'APCA-API-KEY-ID':Deno.env.get('ALPACA_API_KEY'),'APCA-API-SECRET-KEY':Deno.env.get('ALPACA_SECRET_KEY')}),
    requireRecent,
    list=>Promise.all(['delayed_sip','overnight'].map(feed=>
      read('https://data.alpaca.markets/v2/stocks/snapshots?feed='+feed+'&symbols='+encodeURIComponent(list.join(',')),
        {'APCA-API-KEY-ID':Deno.env.get('ALPACA_API_KEY'),'APCA-API-SECRET-KEY':Deno.env.get('ALPACA_SECRET_KEY')}).catch(()=>null))))
}

Deno.serve(async (req) => {
  let posting
  let attempted=false
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    if(body.action==='legacyStatus'||body.action==='legacyPreview'||body.action==='legacySell'){
      return Response.json(await legacyOrder({db:base44.asServiceRole.entities,user,body,price:fetchStockPrice,batchPrice,
        postWallet,spread:SPREAD,feeRate:FEE_RATE}))
    }
    const { side, symbol, currency, orderType, spendAmount, shares, limitPrice, quantityMode = 'amount', maxSpend } = body;
    const fixed = quantityMode === 'shares';
    if (side==='buy' && !fixed && shares!==undefined)
      return Response.json({success:false,error:'交易页已更新，旧订单未提交。请刷新页面，重新核对整股数量。'},{status:400})
    // Never accept an amount-only fallback for an order with a share commitment.
    if (!['amount','shares'].includes(quantityMode) || (fixed
      ? side !== 'buy' || !Number.isSafeInteger(shares) || shares < 1 || spendAmount !== undefined ||
        !Number.isFinite(maxSpend) || maxSpend <= 0
      : maxSpend !== undefined)) {
      return Response.json({success:false,error:'请核对整股数量和最高支付金额。'},{status:400})
    }
    const overCap = () => Response.json({success:false,error:'最新应付金额超出订单上限，未成交。请核对预算或刷新报价。'},{status:400})

    if (!['USD','USDT'].includes(currency) || typeof symbol !== 'string' || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol) || ["USD","USDT","EVE","EUR","GBP","AUD","NZD","CAD","SGD","HKD","JPY","THB","AED","CNH","CNY","TWD","INR","MYR","VND","IDR","LAK","CHF","GOLD","SILVER","PLATINUM","PALLADIUM","XAU","XAG","SKHYV"].includes(symbol)) {
      return Response.json({success:false,error:'Unsupported settlement currency or ticker'},{status:400})
    }
    const positive=n=>(typeof n==='number'||typeof n==='string' && /^\d+(?:\.\d+)?$/.test(n)) && Number.isFinite(Number(n)) && Number(n)>0
    if (!positive(side==='buy'&&!fixed?spendAmount:shares) || (orderType==='limit' && !positive(limitPrice))) {
      return Response.json({success:false,error:'Invalid order values'},{status:400})
    }
    if (side === 'sell' && (!Number.isSafeInteger(shares) || shares < 1))
      return Response.json({success:false,error:'美股仅支持整股卖出。'},{status:400})
    const tooSmall = () => Response.json({success:false,error:'预算不足以买入一整股（含手续费），请重新核对。'},{status:400})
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
    if (!body.version || body.version!==userRecord.updated_date || userRecord.account_status==='suspended')
      return Response.json({success:false,error:'账户状态已变化，请刷新并核对持仓。'})
    const commit=async()=>{
      attempted=true
      posting=await postWallet(base44.asServiceRole.entities,userRecord,{wallet_balances:currentBalances},[orderType,side,symbol,currency].join(':'))
    }
    const currentBalances = { ...(userRecord.wallet_balances || {}) };

    // ==================== LIMIT ORDER: freeze funds ====================
    if (orderType === 'limit') {
      const numLimitPrice = parseFloat(limitPrice);
      if (!numLimitPrice || numLimitPrice <= 0) {
        return Response.json({ success: false, error: 'Invalid limit price' }, { status: 400 });
      }

      if (side === 'buy') {
        const reservation = fixed ? wholeShareBuy(shares, numLimitPrice) : budgetBuy(Number(spendAmount), numLimitPrice)
        if (!reservation) return tooSmall()
        if (fixed && reservation.amount !== maxSpend) return overCap()
        const spent = reservation.amount
        // Server-side balance validation
        const newCurrBal = (currentBalances[currencyKey] || 0) - spent;
        if (newCurrBal < 0 || newCurrBal === currentBalances[currencyKey]) {
          return Response.json({
            success: false,
            error: `Insufficient ${currency} balance. Available: ${(currentBalances[currencyKey] || 0).toFixed(2)}, Needed: ${spent.toFixed(2)}`
          }, { status: 400 });
        }
        currentBalances[currencyKey] = Math.max(0, newCurrBal);
        const frozenKey = `frozen_${currencyKey}`;
        currentBalances[frozenKey] = (currentBalances[frozenKey] || 0) + spent;

        const sharesVal = reservation.net;

        await commit()

        await base44.asServiceRole.entities.Transaction.create({
          transaction_type: "swap", reference_id:posting.id,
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
            quantityMode: 'shares',
            shares: sharesVal,
            currency,
            symbol,
          }),
        });

        await posting.finish()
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
        if (newShares < 0) {
          return Response.json({
            success: false,
            error: `Insufficient ${symbol} balance. Available: ${(currentBalances[stockKey] || 0).toFixed(6)}, Needed: ${sharesVal.toFixed(6)}`
          }, { status: 400 });
        }
        currentBalances[stockKey] = Math.max(0, newShares);
        const frozenKey = `frozen_${stockKey}`;
        currentBalances[frozenKey] = (currentBalances[frozenKey] || 0) + sharesVal;

        await commit()

        await base44.asServiceRole.entities.Transaction.create({
          transaction_type: "swap", reference_id:posting.id,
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

        await posting.finish()
      return Response.json({
        success: true,
          message: `Limit sell order placed @ $${numLimitPrice.toFixed(2)}. Shares frozen, awaiting execution.`,
          newBalances: currentBalances,
        });
      }
    }

    // ==================== MARKET ORDER: execute immediately ====================
    // Fetch live price SERVER-SIDE (prevents price manipulation)
    const marketPrice = await fetchStockPrice(symbol).catch(()=>null);
    if (!Number.isFinite(marketPrice) || marketPrice <= 0) {
      return Response.json({ success: false, error: `${symbol} 暂无可用实时报价，订单未提交` }, { status: 400 });
    }

    if (side === 'buy') {
      const askPrice = marketPrice * (1 + SPREAD);
      const fill = fixed ? wholeShareBuy(shares, askPrice) : budgetBuy(Number(spendAmount), askPrice)
      if (!fill) return fixed
        ? Response.json({success:false,error:'报价或股数无效，未成交。请刷新后重新核对。'},{status:400})
        : tooSmall()
      // Always debit the full repriced, fee-inclusive cost. A client ceiling
      // can restrict a purchase but can never authorize an overdraft.
      const spent = fill.amount
      const available = currentBalances[currencyKey] ?? 0
      const newCurrBal = available - spent
      if (!Number.isFinite(available) || newCurrBal<0 || newCurrBal===available)
        return Response.json({success:false,error:currency+' 可用余额不足以支付最新股价及手续费，未成交。'},{status:400})
      if (fixed && spent > maxSpend) return overCap()

      const fee = fill.fee;
      const sharesReceived = fill.net;

      currentBalances[currencyKey] = newCurrBal;
      currentBalances[stockKey] = (currentBalances[stockKey] || 0) + sharesReceived;

      const eveReward = fee * 100;
      if (eveReward > 0) {
        currentBalances.eve = (currentBalances.eve || 0) + eveReward;
      }

      await commit()

      await base44.asServiceRole.entities.Transaction.create({
        transaction_type: "swap", reference_id:posting.id,
        user_email: user.email,
        from_asset: currency,
        to_asset: symbol,
        amount_usd: spent,
        fee_usd: fee,
        exchange_rate: askPrice,
        executed_quantity: sharesReceived,
        source_quantity: spent,
        target_quantity: sharesReceived,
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

      await posting.finish()
      return Response.json({
        success: true,
        message: `Bought successfully! Received ${sharesReceived} ${symbol}`,
        sharesReceived, spent, fee,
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

      await commit()

      await base44.asServiceRole.entities.Transaction.create({
        transaction_type: "swap", reference_id:posting.id,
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

      await posting.finish()
      return Response.json({
        success: true,
        message: `Sold successfully! Received $${netUsdt.toFixed(2)} ${currency}`,
        netUsdt,
        execPrice: bidPrice,
        newBalances: currentBalances,
      });
    }

  } catch (error) {
    console.error('stock_order',posting?'ledger':attempted?'wallet':'validation',error.name)
    if(error?.notPosted)return Response.json({success:false,review:false,error:'账户正在处理其他操作，本单未提交、未扣款，请刷新后重试。'})
    return Response.json({success:false,review:attempted,error:attempted?'订单状态待核对，请查看账单并联系客服，勿重复下单。':'未提交订单，请刷新行情和余额。'})
  }
});