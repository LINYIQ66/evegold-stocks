// executeSwap - Server-side atomic swap execution for metals & currencies
// Fixes: race conditions, stale balances, no server-side validation
// 1. Re-fetches user's CURRENT wallet balances from DB (not client state)
// 2. Fetches live prices server-side (prevents price manipulation)
// 3. Validates sufficient balance server-side
// 4. Updates balances + creates transaction records atomically

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getCryptoMarket, loadListedTokens } from '../../shared/cryptoMarket.ts';
import { useAveBudget } from '../../shared/aveToken.ts';

const METALS = new Set(['gold', 'silver', 'platinum', 'palladium']);
const METAL_FEE_RATE = 0.005;
const CURRENCY_FEE_RATE = 0.005;

// Fetch metal prices from MetalPriceAPI (with Alpaca fallback)
async function fetchMetalPrices() {
  const metalApiKey = Deno.env.get('METALPRICEAPI_KEY');
  
  try {
    if (!metalApiKey) throw new Error('No MetalPriceAPI key');
    const symbols = 'XAU,XAG,XPT,XPD';
    const url = `https://api.metalpriceapi.com/v1/latest?api_key=${metalApiKey}&base=USD&currencies=${symbols}`;
    const response = await fetch(url);
    const data = await response.json();
    if (!data.success) throw new Error('MetalPriceAPI error');
    return {
      gold: 1 / data.rates.XAU,
      silver: 1 / data.rates.XAG,
      platinum: 1 / data.rates.XPT,
      palladium: 1 / data.rates.XPD,
    };
  } catch (e) {
    // Fallback: Alpaca ETF proxies
    const METAL_ETFS = {
      gold:     { symbol: 'GLD',  multiplier: 10  },
      silver:   { symbol: 'SLV',  multiplier: 1   },
      platinum: { symbol: 'PPLT', multiplier: 100 },
      palladium:{ symbol: 'PALL', multiplier: 100 },
    };
    const apiKey = Deno.env.get('ALPACA_API_KEY');
    const secretKey = Deno.env.get('ALPACA_SECRET_KEY');
    const etfSymbols = Object.values(METAL_ETFS).map(m => m.symbol).join(',');
    const tradeRes = await fetch(
      `https://data.alpaca.markets/v2/stocks/trades/latest?symbols=${encodeURIComponent(etfSymbols)}`,
      { headers: { 'APCA-API-KEY-ID': apiKey, 'APCA-API-SECRET-KEY': secretKey } }
    );
    if (!tradeRes.ok) throw new Error('Alpaca trades error');
    const tradeData = await tradeRes.json();
    const prices = {};
    for (const [metal, cfg] of Object.entries(METAL_ETFS)) {
      const trade = tradeData.trades?.[cfg.symbol];
      if (trade?.p) prices[metal] = trade.p * cfg.multiplier;
    }
    return prices;
  }
}

// Fetch forex rates from ExchangeRate-API
async function fetchForexRates() {
  const exchangeRateApiKey = Deno.env.get('EXCHANGERATE_API_KEY');
  if (!exchangeRateApiKey) throw new Error('EXCHANGERATE_API_KEY not configured');
  const url = `https://v6.exchangerate-api.com/v6/${exchangeRateApiKey}/latest/USD`;
  const response = await fetch(url);
  const data = await response.json();
  if (data.result !== 'success') throw new Error('Failed to fetch exchange rates');
  const rates = data.conversion_rates;
  const required = ['SGD','CNY','INR','MYR','THB','VND','IDR','LAK','EUR','GBP','AUD','NZD','JPY','HKD','TWD','CAD','AED'];
  const updated = Date.parse(data.time_last_update_utc || new Date(data.time_last_update_unix * 1000).toISOString());
  if (!required.every(code => Number.isFinite(rates?.[code]) && rates[code] > 0) || !Number.isFinite(updated) || Date.now() - updated > 4 * 24 * 60 * 60 * 1000) throw new Error('Forex quote unavailable or stale');
  return {
    sgd: 1 / rates.SGD,
    cnh: 1 / (rates.CNY || 7.25),
    inr: 1 / (rates.INR || 83.50),
    myr: 1 / (rates.MYR || 4.70),
    thb: 1 / (rates.THB || 36.50),
    vnd: 1 / (rates.VND || 24500),
    idr: 1 / (rates.IDR || 16200),
    lak: 1 / (rates.LAK || 21700),
    eur: 1 / (rates.EUR || 0.92),
    gbp: 1 / (rates.GBP || 0.79),
    aud: 1 / (rates.AUD || 1.50),
    nzd: 1 / (rates.NZD || 1.62),
    jpy: 1 / (rates.JPY || 155),
    hkd: 1 / (rates.HKD || 7.82),
    twd: 1 / (rates.TWD || 32.25),
    cad: 1 / (rates.CAD || 1.37),
    aed: 1 / (rates.AED || 3.67),
  };
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    useAveBudget(base44);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { fromAsset, toAsset, amount } = body;

    // --- Input validation ---
    if (!fromAsset || !toAsset || amount === undefined || amount === null || amount === '') {
      return Response.json({ success: false, error: 'Missing parameters' }, { status: 400 });
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return Response.json({ success: false, error: 'Invalid amount' }, { status: 400 });
    }
    if (typeof fromAsset !== 'string' || typeof toAsset !== 'string') {
      return Response.json({ success: false, error: 'Invalid asset' }, { status: 400 });
    }
    const fromKey = fromAsset.toLowerCase();
    const toKey = toAsset.toLowerCase();
    if (fromKey === toKey) return Response.json({ success: false, error: 'Cannot swap same asset' }, { status: 400 });

    // Always read current balances before pricing or execution.
    const users = await base44.asServiceRole.entities.User.filter({ email: user.email });
    if (!users.length) {
      return Response.json({ success: false, error: 'User record not found' }, { status: 404 });
    }
    const userRecord = users[0];
    const currentBalances = { ...(userRecord.wallet_balances || {}) };

    // Only published top-20 coins or assets already owned can be swapped.
    const cryptoTrade = fromKey.startsWith('crypto_') || toKey.startsWith('crypto_');
    const held = Object.keys(currentBalances).filter(key => /^crypto_[a-z0-9]{2,15}$/.test(key) && currentBalances[key] > 0).map(key => key.slice(7));
    const crypto = cryptoTrade ? await getCryptoMarket(held, await loadListedTokens(base44)) : { prices: {}, coins: [] };
    const suspended = crypto.coins.find(c => c.tradable === false && [fromKey, toKey].includes(`crypto_${c.symbol.toLowerCase()}`));
    if (suspended) {
      return Response.json({ success: false, error: `${suspended.symbol} 已暂停交易` }, { status: 400 });
    }
    const metalPrices = await fetchMetalPrices();
    const forexRates = await fetchForexRates();
    const prices = { usd: 1.0, usdt: 1.0, ...forexRates, ...metalPrices, ...crypto.prices };

    const fromPrice = prices[fromKey];
    const toPrice = prices[toKey];

    if (!Number.isFinite(fromPrice) || !Number.isFinite(toPrice) || fromPrice<=0 || toPrice<=0) {
      return Response.json({ success: false, error: 'Price not available for selected assets' }, { status: 400 });
    }

    // --- Server-side balance validation ---
    const currentBalance = currentBalances[fromKey] || 0;
    if (numAmount > currentBalance) {
      return Response.json({
        success: false,
        error: `Insufficient ${fromAsset} balance. Available: ${currentBalance.toFixed(6)}, Requested: ${numAmount}`
      }, { status: 400 });
    }

    // --- Calculate swap ---
    const exchangeRate = fromPrice / toPrice;
    const grossAmountToAsset = numAmount * exchangeRate;
    const feeRate = METALS.has(fromKey) || METALS.has(toKey) || cryptoTrade ? METAL_FEE_RATE : CURRENCY_FEE_RATE;
    const isForex = !METALS.has(fromKey) && !METALS.has(toKey) && !cryptoTrade;
    const feeInToAsset = grossAmountToAsset * feeRate;
    const netAmountToAsset = grossAmountToAsset - feeInToAsset;
    const transactionValueUSD = numAmount * fromPrice;
    const feeValueUSD = feeInToAsset * toPrice;
    if (![exchangeRate, grossAmountToAsset, netAmountToAsset, transactionValueUSD, feeValueUSD].every(Number.isFinite) || netAmountToAsset <= 0 || Math.abs(feeValueUSD - transactionValueUSD * feeRate) > Math.max(1e-8, feeValueUSD * 1e-10)) {
      return Response.json({ success: false, error: 'Quote reconciliation failed' }, { status: 400 });
    }

    // --- Update balances ---
    currentBalances[fromKey] = currentBalance - numAmount;
    currentBalances[toKey] = (currentBalances[toKey] || 0) + netAmountToAsset;

    // EVE reward: 100 EVE per $1 fee
    const eveReward = feeValueUSD * 100;
    if (eveReward > 0) {
      currentBalances.eve = (currentBalances.eve || 0) + eveReward;
    }

    // Record the intended trade before changing balances; only completed records count as earned fees.
    const trade = await base44.asServiceRole.entities.Transaction.create({
      transaction_type: "swap",
      user_email: user.email,
      from_asset: fromAsset,
      to_asset: toAsset,
      amount_usd: transactionValueUSD,
      source_quantity:numAmount, target_quantity:netAmountToAsset,
      fee_usd: feeValueUSD,
      exchange_rate: exchangeRate,
      status: "pending",
      description: `${numAmount} ${fromAsset.toUpperCase()} → ${grossAmountToAsset} ${toAsset.toUpperCase()} gross; ${feeInToAsset} ${toAsset.toUpperCase()} fee (${feeRate * 100}%); ${netAmountToAsset} ${toAsset.toUpperCase()} net`,
    });
    const feeEntry = isForex ? await base44.asServiceRole.entities.PlatformFee.create({
      user_email: user.email,
      transaction_id: trade.id,
      from_asset: fromAsset.toUpperCase(),
      from_amount: numAmount,
      to_asset: toAsset.toUpperCase(),
      gross_to_amount: grossAmountToAsset,
      fee_to_amount: feeInToAsset,
      net_to_amount: netAmountToAsset,
      fee_usd: feeValueUSD,
      exchange_rate: exchangeRate,
      fee_rate: feeRate,
      status: 'pending',
    }) : null;

    if (!userRecord.updated_date || (await base44.asServiceRole.entities.User.updateMany(
        {id:userRecord.id,updated_date:userRecord.updated_date},
        {$set:{wallet_balances:currentBalances}})).updated!==1) {
        return Response.json({success:false,error:'Balance changed. Refresh and retry.'},{status:409});
      }
    await base44.asServiceRole.entities.Transaction.update(trade.id, { status: 'completed' });
    if (feeEntry) await base44.asServiceRole.entities.PlatformFee.update(feeEntry.id, { status: 'completed' });

    if (eveReward > 0) {
      await base44.asServiceRole.entities.Transaction.create({
        transaction_type: "eve_reward",
        user_email: user.email,
        to_asset: "EVE",
        amount_usd: feeValueUSD,
        eve_amount: eveReward,
        status: "completed",
        description: `EVE token reward for a $${feeValueUSD.toFixed(4)} trading fee.`,
      });
    }

    return Response.json({
      success: true,
      netAmount: netAmountToAsset,
      fee: feeInToAsset,
      exchangeRate,
      eveReward,
      newBalances: currentBalances,
    });

  } catch (error) {
    return Response.json({ success: false, error: 'Service unavailable. Please check status before retrying.' }, { status: 500 });
  }
}