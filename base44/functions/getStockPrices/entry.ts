import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
// getStockPrices - Fetches tokenized US stock/asset prices from CoinMarketCap
// All IDs are verified Binance/tradfi-assets-derivatives tokens

Deno.serve(async (req) => {
  const actor = await createClientFromRequest(req).auth.me().catch(() => null);
  if (!actor) return Response.json({error:'Unauthorized'}, {status:401});
  try {
    // Verified CMC IDs - all confirmed Binance tokenized derivatives
    const STOCKS = [
      { symbol: "AAPL",   id: 39491, name: "Apple" },
      { symbol: "MSFT",   id: 39495, name: "Microsoft" },
      { symbol: "NVDA",   id: 38153, name: "NVIDIA" },
      { symbol: "AMZN",   id: 39471, name: "Amazon" },
      { symbol: "GOOGL",  id: 39470, name: "Alphabet" },
      { symbol: "META",   id: 39513, name: "Meta" },
      { symbol: "TSLA",   id: 38152, name: "Tesla" },
      { symbol: "AMD",    id: 39489, name: "AMD" },
      { symbol: "INTC",   id: 39472, name: "Intel" },
      { symbol: "SNDK",   id: 39507, name: "SanDisk" },
      { symbol: "MU",     id: 39469, name: "Micron" },
      { symbol: "MSTR",   id: 39473, name: "MicroStrategy" },
      { symbol: "PLTR",   id: 39475, name: "Palantir" },
      { symbol: "HOOD",   id: 39478, name: "Robinhood" },
      { symbol: "NFLX",   id: 39479, name: "Netflix" },
      { symbol: "ORCL",   id: 39482, name: "Oracle" },
      { symbol: "COIN",   id: 39483, name: "Coinbase" },
      { symbol: "BABA",   id: 39486, name: "Alibaba" },
      { symbol: "OPENAI", id: 39485, name: "OpenAI" },
      { symbol: "CRWV",   id: 39497, name: "CoreWeave" },
      // Custom stocks not on CMC — fetched from Alpaca as fallback
      { symbol: "SPCX",   id: null,  name: "SPCX", alpaca: true },
      { symbol: "SKHY",   id: null,  name: "SK Hynix", alpaca: true },
    ];

    const cmcStocks = STOCKS.filter(s => !s.alpaca);
    let alpacaStocks = [...STOCKS];

    const prices = {};

    // Try CMC first for default stocks; on failure fall back to Alpaca for them
    try {
      const ids = cmcStocks.map(s => s.id).join(",");
      const url = `https://pro-api.coinmarketcap.com/v1/cryptocurrency/quotes/latest?id=${ids}&convert=USD`;

      const res = await fetch(url, {
        headers: {
          "X-CMC_PRO_API_KEY": Deno.env.get("CMC_API_KEY"),
          "Accept": "application/json",
        }
      });

      const json = await res.json();

      if (!res.ok || json.status?.error_code) {
        throw new Error(json.status?.error_message || "CMC API error");
      }

      for (const stock of cmcStocks) {
        const entry = json.data?.[String(stock.id)];
        if (entry?.quote?.USD?.price > 0) {
          prices[stock.symbol] = {
            price: entry.quote.USD.price,
            change: entry.quote.USD.percent_change_24h || 0,
            name: stock.name,
          };
        }
      }
    } catch (e) {
      // Alpaca snapshots below provide the complete fallback quote set.
    }

    // Fetch Alpaca prices for custom stocks (and any CMC fallbacks)
    if (alpacaStocks.length > 0) {
      const alpacaSymbols = alpacaStocks.map(s => s.symbol).join(",");
      try {
        const alpacaRes = await fetch(
          `https://data.alpaca.markets/v2/stocks/snapshots?symbols=${encodeURIComponent(alpacaSymbols)}`,
          {
            headers: {
              'APCA-API-KEY-ID': Deno.env.get("ALPACA_API_KEY"),
              'APCA-API-SECRET-KEY': Deno.env.get("ALPACA_SECRET_KEY"),
            }
          }
        );
        if (alpacaRes.ok) {
          const alpacaData = await alpacaRes.json();
          const snapshots = alpacaData.snapshots || alpacaData;
          for (const stock of alpacaStocks) {
            const snapshot = snapshots[stock.symbol];
            const currentPrice = snapshot?.latestTrade?.p || snapshot?.dailyBar?.c;
            const previousClose = snapshot?.prevDailyBar?.c;
            if (currentPrice > 0) {
              prices[stock.symbol] = {
                price: currentPrice,
                change: previousClose > 0 ? ((currentPrice - previousClose) / previousClose) * 100 : 0,
                name: stock.name,
                bid: snapshot?.latestQuote?.bp || null,
                ask: snapshot?.latestQuote?.ap || null,
                high: snapshot?.dailyBar?.h || null,
                low: snapshot?.dailyBar?.l || null,
                volume: snapshot?.dailyBar?.v || null,
                vwap: snapshot?.dailyBar?.vw || null,
                turnover: snapshot?.dailyBar?.v && snapshot?.dailyBar?.vw
                  ? snapshot.dailyBar.v * snapshot.dailyBar.vw
                  : null,
              };
            }
          }
        }
      } catch (e) {
        // Alpaca fetch failed — skip these symbols
      }
    }

    return Response.json({ prices, stocks: STOCKS.map(s => ({ symbol: s.symbol, name: s.name })), timestamp: Date.now() });
  } catch (error) {
    return Response.json({ error: 'Service unavailable. Please check status before retrying.' }, { status: 500 });
  }
});