import { liveFx, bookFx, fxSymbols } from '../../shared/fxFeed.js'
import { fxKeys, freshFx } from '../../shared/forex.js'
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Primary: MetalPriceAPI for spot metal prices
const getMetalPricesFromAPI = async (apiKey) => {
  const symbols = 'XAU,XAG,XPT,XPD,'+fxSymbols;
  const url = `https://api.metalpriceapi.com/v1/latest?api_key=${apiKey}&base=USD&currencies=${symbols}`;
  
  const response = await fetch(url,{signal:AbortSignal.timeout(5200)});
  const data = await response.json();
  
  if (!data.success || data.base && data.base!=='USD') throw Error('Missing spot data')
  return data
}
function spot(data){
  if(!data?.rates?.XAU)throw Error('Missing spot data')
  return {
    gold: 1 / data.rates.XAU,
    silver: 1 / data.rates.XAG,
    platinum: 1 / data.rates.XPT,
    palladium: 1 / data.rates.XPD,
  };
};

// Fallback: Alpaca ETF proxies for metal prices
const METAL_ETFS = {
  gold:     { symbol: 'GLD',  multiplier: 10  },
  silver:   { symbol: 'SLV',  multiplier: 1   },
  platinum: { symbol: 'PPLT', multiplier: 100 },
  palladium:{ symbol: 'PALL', multiplier: 100 },
};

const getMetalPricesFromAlpaca = async () => {
  const apiKey = Deno.env.get('ALPACA_API_KEY');
  const secretKey = Deno.env.get('ALPACA_SECRET_KEY');
  if (!apiKey || !secretKey) throw new Error('Alpaca API keys not configured');

  const etfSymbols = Object.values(METAL_ETFS).map(m => m.symbol).join(',');
  const headers = {
    'APCA-API-KEY-ID': apiKey,
    'APCA-API-SECRET-KEY': secretKey,
  };

  const tradeRes = await fetch(
    `https://data.alpaca.markets/v2/stocks/trades/latest?symbols=${encodeURIComponent(etfSymbols)}`,
    { headers }
  );
  if (!tradeRes.ok) throw new Error('Alpaca trades error');
  const tradeData = await tradeRes.json();

  const snapRes = await fetch(
    `https://data.alpaca.markets/v2/stocks/snapshots?symbols=${encodeURIComponent(etfSymbols)}`,
    { headers }
  );
  const snapData = snapRes.ok ? await snapRes.json() : {};

  const prices = {};
  const changes = {};

  for (const [metal, cfg] of Object.entries(METAL_ETFS)) {
    const trade = tradeData.trades?.[cfg.symbol];
    if (!trade || !trade.p) continue;
    prices[metal] = trade.p * cfg.multiplier;

    const prevClose = snapData[cfg.symbol]?.prevDailyBar?.c;
    if (prevClose && prevClose > 0) {
      const prevSpot = prevClose * cfg.multiplier;
      changes[metal] = ((prices[metal] - prevSpot) / prevSpot) * 100;
    } else {
      changes[metal] = 0;
    }
  }

  return { prices, changes };
};

// Coalesce concurrent display requests per worker. Never extend supplier time.
let cachedFx, pendingFx
async function displayFx(spotRequest){
  if(cachedFx&&freshFx(cachedFx.forexUpdatedAt))return cachedFx
  pendingFx??=liveFx(fetch,Deno.env,fxKeys,spotRequest).finally(()=>{pendingFx=null})
  cachedFx=await pendingFx
  return cachedFx
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const metalApiKey = Deno.env.get('METALPRICEAPI_KEY');
    let body
    try{body=await req.json()}catch{body={}}
    if(body?.bookAsset){
      if(user.role!=='admin')return Response.json({success:false},{status:403})
      const book=await bookFx(fetch,Deno.env,body.bookAsset)
      return Response.json({success:!!book,book})
    }
    const spotRequest=metalApiKey?getMetalPricesFromAPI(metalApiKey).catch(()=>null):Promise.resolve(null)
    const fxRequest=displayFx(spotRequest)
    // Try MetalPriceAPI first, fall back to Alpaca ETFs
    let metalSource = 'spot';
    let metalPrices;
    let metalChanges = { gold: 0, silver: 0, platinum: 0, palladium: 0 };

    try {
      if (!metalApiKey) throw new Error('No MetalPriceAPI key');
      metalPrices = spot(await spotRequest);
    } catch {
      const proxy=await getMetalPricesFromAlpaca().catch(()=>null)
      metalSource=proxy?'etf_proxy':'unavailable'
      metalPrices=proxy?.prices||{}
      if(proxy)metalChanges=proxy.changes
    }
    const fx=await fxRequest
    const valid=fx&&freshFx(fx.forexUpdatedAt)
    const forexUpdatedAt=valid?fx.forexUpdatedAt:null
    const forexRates=valid?fx.prices:{}

    const currentPrices = {
      usd: 1.00,
      usdt: 1.00,
      ...forexRates,
      ...metalPrices
    };

    const priceChanges = {
      ...metalChanges,
      sgd: 0, cnh: 0, inr: 0, myr: 0, thb: 0, vnd: 0, idr: 0, lak: 0,
      eur: 0, gbp: 0, aud: 0, nzd: 0, jpy: 0, hkd: 0, twd: 0, cad: 0, aed: 0,
    };

    return Response.json({
      success: true,
      metalSource,
      forexSource:valid?fx.source:null,
      prices: currentPrices,
      changes: priceChanges,
      timestamp: new Date().toISOString(),
      forexUpdatedAt
    });

  } catch {
    return Response.json({success:false,prices:{},forexUpdatedAt:null},{status:503})
  }
});
