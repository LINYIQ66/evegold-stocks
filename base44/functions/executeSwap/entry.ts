import { liveFx } from '../../shared/fxFeed.js'
import { fxKeys, swapQuote, freshFx } from '../../shared/forex.js'
import { postWallet } from '../../shared/posting.js'
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { getCryptoMarket, loadListedTokens } from '../../shared/cryptoMarket.ts';
import { useAveBudget } from '../../shared/aveToken.ts';

const METALS = new Set(['gold', 'silver', 'platinum', 'palladium']);

// Fetch metal prices from MetalPriceAPI for settlement only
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
  } catch {
    // ETF share prices cannot settle units of physical metal.
    return {};
  }
}

export default async function(req) {
  let started=false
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
    if (!body.version || userRecord.updated_date!==body.version || userRecord.account_status==='suspended')
      return Response.json({success:false,error:'账户状态已变化，请刷新并核对余额。'})
    const currentBalances = { ...(userRecord.wallet_balances || {}) };

    // Only published top-20 coins or assets already owned can be swapped.
    const cryptoTrade = fromKey.startsWith('crypto_') || toKey.startsWith('crypto_');
    const held = Object.keys(currentBalances).filter(key => /^crypto_[a-z0-9]{2,15}$/.test(key) && currentBalances[key] > 0).map(key => key.slice(7));
    const crypto = cryptoTrade ? await getCryptoMarket(held, await loadListedTokens(base44)) : { prices: {}, coins: [] };
    const suspended = crypto.coins.find(c => c.tradable === false && [fromKey, toKey].includes(`crypto_${c.symbol.toLowerCase()}`));
    if (suspended) {
      return Response.json({ success: false, error: `${suspended.symbol} 已暂停交易` }, { status: 400 });
    }
    const pair=[fromKey,toKey]
    const fx=pair.filter(k=>fxKeys.includes(k))
    const metalPrices = pair.some(k=>METALS.has(k)) ? await fetchMetalPrices() : {}
    const snapshot = fx.length ? await liveFx(fetch,Deno.env,fx) : null
    const forexRates = snapshot&&freshFx(snapshot.forexUpdatedAt)?snapshot.prices:{}
    if(fx.some(k=>!forexRates?.[k]))return Response.json({success:false,review:false,error:"一小时内无有效汇率，兑换未提交。"})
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
        error: `可用 ${fromAsset} 余额不足，未提交兑换。`
      }, { status: 400 });
    }

    // --- Calculate swap ---
    const quote=swapQuote(fromKey,toKey,fromPrice,toPrice)
    if(!quote)return Response.json({success:false,error:'Invalid quote'},{status:400})
    const {rate:exchangeRate,feeRate,spread,midRate}=quote
    const grossAmountToAsset = numAmount * exchangeRate;
    const feeInToAsset = grossAmountToAsset * feeRate;
    const netAmountToAsset = grossAmountToAsset - feeInToAsset;
    const transactionValueUSD = numAmount * fromPrice;
    const feeValueUSD = feeInToAsset * toPrice;
    const spreadValueUSD=spread?transactionValueUSD-netAmountToAsset*toPrice:0
    const expectedSpread=transactionValueUSD*spread/(quote.selling?1:1+spread)
    if(!Number.isFinite(spreadValueUSD)||spreadValueUSD<0||Math.abs(spreadValueUSD-expectedSpread)>Math.max(1e-8,transactionValueUSD*1e-10))
      return Response.json({success:false,error:'Invalid spread'},{status:400})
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
    started=true
    const trade = await base44.asServiceRole.entities.Transaction.create({
      transaction_type: "swap",
      user_email: user.email,
      from_asset: fromAsset,
      to_asset: toAsset,
      amount_usd: transactionValueUSD,
      source_quantity:numAmount, target_quantity:netAmountToAsset,
      fee_usd: feeValueUSD,
      exchange_rate: exchangeRate,
      ...(snapshot?{fx_source:snapshot.source,fx_as_of:snapshot.forexUpdatedAt}:{}),
      status: "processing_review",
      ...(spread?{reference_exchange_rate:midRate,spread_rate:spread,spread_usd:spreadValueUSD}:{}),
      description: spread?fromKey.toUpperCase()+' → '+toKey.toUpperCase():`${numAmount} ${fromAsset.toUpperCase()} → ${grossAmountToAsset} ${toAsset.toUpperCase()} gross; ${feeInToAsset} ${toAsset.toUpperCase()} fee (${feeRate * 100}%); ${netAmountToAsset} ${toAsset.toUpperCase()} net`,
    });
    const posting=await postWallet(base44.asServiceRole.entities,userRecord,{wallet_balances:currentBalances},'swap:'+trade.id)
      .catch(async error=>{
        if(error?.notPosted)await base44.asServiceRole.entities.Transaction.update(trade.id,{status:'failed'})
        throw error
      })
    await base44.asServiceRole.entities.Transaction.update(trade.id, { status: 'completed', reference_id:posting.id });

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

    await posting.finish()
    return Response.json({
      success: true,
      netAmount: netAmountToAsset,
      fee: feeInToAsset,
      exchangeRate,
      eveReward,
      newBalances: currentBalances,
    });

  } catch (error) {
    console.error('swap',started?'posting':'quote',error.name)
    if(error?.notPosted)return Response.json({success:false,review:false,error:'账户正在处理其他操作，本单未提交、未扣款，请刷新后重试。'})
    return Response.json({success:false,review:started,error:started?'兑换状态待核对，请先查看账单并联系客服，勿重复提交。':'账户或实时行情暂不可用，兑换未提交。'})
  }
}