import {legacyShares} from '../../../base44/shared/legacyShares'
import {useMemberLabels} from '../member/labels'
import {Link} from 'react-router-dom'
import {assetUrl} from '@/lib/assetDesk'
import { availableQuantity,walletUnits,cashText,cashBalance } from '../../../base44/shared/statement.js';
import React, { useState, useMemo } from "react";
import CurrencyMark from './CurrencyMark'
import {AssetMark} from '@/components/common/MobileNav'
import {useLanguage} from '@/components/common/LanguageProvider'
import {display} from '@/lib/assetDesk'
import {kind} from '../../../base44/shared/statement.js'
import {
  DollarSign,
  Coins,
  ChevronRight,
  Lock,
  JapaneseYen,

  Info,
  Search,
  ArrowUpDown,
  BarChart2
} from "lucide-react";


const FIAT_AND_METAL_ASSETS = [
  { symbol: "USD",      name: "US Dollar",          icon: DollarSign,  color: "from-green-500 to-emerald-600" },
  { symbol: "EUR",      name: "Euro",               icon: DollarSign,  color: "from-sky-500 to-blue-600" },
  { symbol: "GBP",      name: "British Pound",      icon: DollarSign,  color: "from-indigo-500 to-violet-600" },
  { symbol: "AUD",      name: "Australian Dollar",  icon: DollarSign,  color: "from-cyan-500 to-teal-600" },
  { symbol: "NZD",      name: "New Zealand Dollar", icon: DollarSign,  color: "from-emerald-400 to-green-500" },
  { symbol: "CAD",      name: "Canadian Dollar",    icon: DollarSign,  color: "from-red-600 to-rose-700" },
  { symbol: "AED",      name: "UAE Dirham",         icon: DollarSign,  color: "from-stone-500 to-neutral-600" },
  { symbol: "JPY",      name: "Japanese Yen",       icon: JapaneseYen, color: "from-rose-400 to-red-500" },
  { symbol: "HKD",      name: "Hong Kong Dollar",   icon: DollarSign,  color: "from-amber-500 to-orange-600" },
  { symbol: "TWD",      name: "New Taiwan Dollar",  icon: DollarSign,  color: "from-fuchsia-500 to-pink-600" },
  { symbol: "SGD",      name: "Singapore Dollar",   icon: DollarSign,  color: "from-blue-500 to-cyan-600" },
  { symbol: "CNH",      name: "Chinese Yuan",       icon: JapaneseYen, color: "from-red-500 to-rose-600" },
  { symbol: "INR",      name: "Indian Rupee",       icon: JapaneseYen, color: "from-orange-500 to-orange-600" },
  { symbol: "MYR",      name: "Malaysian Ringgit",  icon: DollarSign,  color: "from-teal-500 to-teal-600" },
  { symbol: "THB",      name: "Thai Baht",          icon: DollarSign,  color: "from-emerald-500 to-emerald-600" },
  { symbol: "VND",      name: "Vietnamese Dong",    icon: DollarSign,  color: "from-sky-500 to-sky-600" },
  { symbol: "IDR",      name: "Indonesian Rupiah",  icon: DollarSign,  color: "from-lime-500 to-green-600" },
  { symbol: "LAK",      name: "Lao Kip",            icon: DollarSign,  color: "from-amber-500 to-yellow-600" },
  { symbol: "USDT",     name: "Tether USD",         icon: Coins,       color: "from-gray-500 to-slate-600" },
  { symbol: "GOLD",     name: "Gold",               icon: Coins,       color: "from-yellow-500 to-orange-600" },
  { symbol: "SILVER",   name: "Silver",             icon: Coins,       color: "from-gray-400 to-gray-600" },
  { symbol: "PLATINUM", name: "Platinum",           icon: Coins,       color: "from-purple-500 to-indigo-600" },
  { symbol: "PALLADIUM",name: "Palladium",          icon: Coins,       color: "from-pink-500 to-rose-600" },
];

const US_STOCKS = [
  { symbol: "AAPL",   name: "Apple" },
  { symbol: "MSFT",   name: "Microsoft" },
  { symbol: "NVDA",   name: "NVIDIA" },
  { symbol: "AMZN",   name: "Amazon" },
  { symbol: "GOOGL",  name: "Alphabet" },
  { symbol: "META",   name: "Meta" },
  { symbol: "TSLA",   name: "Tesla" },
  { symbol: "AMD",    name: "AMD" },
  { symbol: "INTC",   name: "Intel" },
  { symbol: "SNDK",   name: "SanDisk" },
  { symbol: "MU",     name: "Micron" },
  { symbol: "MSTR",   name: "MicroStrategy" },
  { symbol: "PLTR",   name: "Palantir" },
  { symbol: "HOOD",   name: "Robinhood" },
  { symbol: "NFLX",   name: "Netflix" },
  { symbol: "ORCL",   name: "Oracle" },
  { symbol: "COIN",   name: "Coinbase" },
  { symbol: "BABA",   name: "Alibaba" },
  { symbol: "PDD",    name: "PDD Holdings" },
  { symbol: "SPCX",   name: "SPACEX" },
  { symbol: "OPENAI", name: "OpenAI" },
  { symbol: "CRWV",   name: "CoreWeave" },
];

export default function BalanceCards({ view, money, user, isLoading, prices, priceChanges, cryptoCoins = [], stockPrices, onInfoClick, transactions = [] }) {
  const [heldOnly, setHeldOnly] = useState(true);
  const [search, setSearch] = useState("");
  const [sortByValue, setSortByValue] = useState(true);

  // Compute frozen amounts from pending limit orders (covers both manual and API-created orders)
  const pendingFrozen = useMemo(() => {
    const frozen = {};
    for (const tx of transactions) {
      if (tx.status !== "pending" || tx.transaction_type !== "swap") continue;
      let meta = {};
      try { meta = JSON.parse(tx.description || "{}"); } catch {}
      if (!meta.side || !meta.symbol) continue;
      if (meta.side === "buy") {
        const key = (meta.currency || "usdt").toLowerCase();
        frozen[key] = (frozen[key] || 0) + (tx.amount_usd || 0);
      } else {
        const key = meta.symbol.toLowerCase();
        frozen[key] = (frozen[key] || 0) + (meta.shares || 0);
      }
    }
    return frozen;
  }, [transactions]);

  const getAvailableBalance = (symbol) => {
    const key = symbol.toLowerCase();
    const raw = user?.wallet_balances?.[key] || 0;
    // If wallet already has frozen_key deducted (manual orders), don't double-subtract.
    // Use whichever frozen amount is larger: what wallet says vs what pending txs say.
    const walletFrozen = user?.wallet_balances?.[`frozen_${key}`] || 0;
    const txFrozen = pendingFrozen[key] || 0;
    // The actual available = raw - max(0, txFrozen - walletFrozen)
    // If txFrozen > walletFrozen, the API created orders not yet reflected in wallet frozen keys
    const extraFrozen = Math.max(0, txFrozen - walletFrozen);
    return Math.max(0, raw - extraFrozen);
  };

  // locked_balances = staking locks; frozen_* in wallet_balances = pending limit order freezes
  const getLockedBalance = (symbol) => {
    const key = symbol.toLowerCase();
    const staked = user?.locked_balances?.[key] || 0;
    const walletFrozen = user?.wallet_balances?.[`frozen_${key}`] || 0;
    const txFrozen = pendingFrozen[key] || 0;
    // Use the larger of the two to avoid double counting
    const frozen = Math.max(walletFrozen, txFrozen);
    return staked + frozen;
  };

  // Build combined asset list with USD values
  const allAssets = useMemo(() => {
    const fiatMetals = FIAT_AND_METAL_ASSETS.map(asset => {
      const avail = getAvailableBalance(asset.symbol);
      const locked = getLockedBalance(asset.symbol);
      const total = avail + locked;
      const price = prices[asset.symbol.toLowerCase()] || 0;
      const change = priceChanges[asset.symbol.toLowerCase()] || 0;
      return { ...asset, avail, locked, total, price, change, usdValue: total * price, isStock: false };
    });

    const knownSymbols = new Set([...FIAT_AND_METAL_ASSETS.map(a => a.symbol.toUpperCase()), ...US_STOCKS.map(s => s.symbol.toUpperCase()), "EVE"]);
    const stocks = US_STOCKS.map(stock => {
      const avail = getAvailableBalance(stock.symbol);
      const locked = getLockedBalance(stock.symbol);
      const total = avail + locked;
      const priceData = stockPrices?.[stock.symbol];
      const price = priceData?.price || 0;
      const change = priceData?.change || 0;
      return {
        ...stock,
        icon: BarChart2,
        color: "from-blue-500 to-indigo-600",
        avail, locked, total, price, change,
        usdValue: total * price,
        isStock: true
      };
    });

    // Dynamically include any user-held stock not in the predefined US_STOCKS list
    const heldKeys = [...new Set([...Object.keys(user?.wallet_balances || {}), ...Object.keys(user?.locked_balances || {})].map(k => k.replace(/^frozen_/, '')))];
    const customStocks = heldKeys
      .filter(k => !k.startsWith("frozen_") && !k.startsWith('crypto_'))
      .filter(k => !knownSymbols.has(k.toUpperCase()))
      .filter(k => getAvailableBalance(k) + getLockedBalance(k) > 0)
      .map(symbol => {
        const sym = symbol.toUpperCase();
        const avail = getAvailableBalance(sym);
        const locked = getLockedBalance(sym);
        const total = avail + locked;
        const priceData = stockPrices?.[sym];
        const price = priceData?.price || 0;
        const change = priceData?.change || 0;
        return {
          symbol: sym,
          name: priceData?.name || sym,
          icon: BarChart2,
          color: "from-blue-500 to-indigo-600",
          avail, locked, total, price, change,
          usdValue: total * price,
          isStock: true
        };
      });

    const heldCryptoSymbols = heldKeys.filter(k => /^crypto_[a-z0-9]{2,15}$/.test(k)).map(k => k.slice(7).toUpperCase());
    const allCrypto = [...cryptoCoins, ...heldCryptoSymbols.filter(symbol => !cryptoCoins.some(coin => coin.symbol === symbol)).map(symbol => ({ symbol, name: symbol, change: 0 }))];
    const cryptoAssets = allCrypto.filter(coin => coin.symbol !== 'USDT').map(coin => {
      const symbol = `CRYPTO_${coin.symbol}`;
      const avail = getAvailableBalance(symbol);
      const locked = getLockedBalance(symbol);
      const total = avail + locked;
      const price = prices[symbol.toLowerCase()] || 0;
      return { symbol, name: coin.name, icon: Coins, color: 'from-blue-500 to-indigo-600', avail, locked, total, price, change: coin.change || 0, usdValue: total * price, isCrypto: true };
    });
    return [...fiatMetals, ...stocks, ...customStocks, ...cryptoAssets];
  }, [user, prices, priceChanges, stockPrices, cryptoCoins, pendingFrozen]);

  const filteredAssets = useMemo(() => {
    let list;
    if (search) {
      const q = search.toLowerCase();
      list = allAssets.filter(a => a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q));
    } else {
      list = allAssets.filter(a => a.total > 0 || a.price > 0);
    }

    if (heldOnly) list = list.filter(asset => asset.total > 0);

    if (sortByValue) {
      list = [...list].sort((a, b) => b.usdValue - a.usdValue);
    }

    return list;
  }, [allAssets, search, sortByValue, heldOnly]);

  const {copy:label,ui} = useLanguage()
  const {currency,priceIn}=view
  const [group,setGroup]=useState('all')
  const [finding,setFinding]=useState(false)
  const rows=filteredAssets.filter(a=>group==='all'||kind(a.symbol)===group)
  const member=useMemberLabels()
  const eveBalance=user?.wallet_balances?.eve || 0
  const showEve=group==='all' && (!heldOnly || eveBalance>0) && 'eve reward token'.includes(search.toLowerCase())
  return (
    <section className="eve-book">
      <div className="eve-tools">
        <h2>{heldOnly?label('我的持仓','Holdings'):label('全部资产','All assets')}</h2>
        <button aria-pressed={heldOnly} onClick={()=>setHeldOnly(!heldOnly)}>{label('仅持仓','Held only')}</button>
        <button aria-pressed={sortByValue} aria-label={label('按价值排序','Sort by value')} onClick={()=>setSortByValue(!sortByValue)}><ArrowUpDown size={17}/></button>
        <button aria-label={label('筛选资产','Find in assets')} aria-expanded={finding} onClick={()=>{setFinding(!finding);setSearch('')}}><Search size={18}/></button>
      </div>
      {finding&&<input autoFocus type="search" className="w-full mt-2 rounded-xl bg-slate-100 p-3 text-base" placeholder={label('搜索资产…','Find asset…')} value={search} onChange={e=>setSearch(e.target.value)}/>}
      <div className="eve-pills">
        {[['all','全部','All'],['stock','美股','Stocks'],['crypto','数字货币','Crypto'],['metal','金属','Metals'],['cash','法币','Cash']].map(([k,cn,en])=>
          <button key={k} aria-pressed={group===k} onClick={()=>setGroup(k)}>{label(cn,en)}</button>)}
      </div>
      {['all','stock'].includes(group)&&legacyShares(user?.wallet_balances).length>0&&
        <Link to="/Account?section=fractions" className="flex min-h-12 items-center justify-center rounded-xl bg-teal-700 text-white font-bold">{member('bulk')} ↗</Link>}
      <div className="eve-labels"><span>{label('资产 / 单价','Asset / Price')}</span><span>{label('市值','Value','Nilai','Giá trị','มูลค่า')} ({currency}) / {label('数量','Units','Unit','Số lượng','จำนวน')}</span></div>
      {isLoading&&!user ? <div className="py-8 text-center" role="status">{label('正在加载持仓…','Loading holdings…')}</div> : <>
        {rows.map(a=>{
          const cash=cashBalance(a.symbol)
          const price=priceIn(a.symbol,a.price)
          const marketValue=price===null?'—':money(a.total*price)
          return <Link key={a.symbol} to={assetUrl(a.symbol)} className="eve-row">
            {cash?<CurrencyMark code={a.symbol}/>:<AssetMark symbol={a.symbol}/>}
            <div><b>{display(a.symbol)}</b>
              {cash?<small>{a.symbol==='USDT'?'Tether':ui.currency(a.symbol)}</small>
                :<small>{money(price)} {currency==='USD'&&a.change!==0&&Number.isFinite(a.change)&&<em className={a.change>0?'text-emerald-700':'text-rose-600'}>{a.change>0?'+':''}{a.change.toFixed(2)}%</em>}</small>}
            </div>
            {cash ? <div>
              <b>{walletUnits(a.total,a.symbol)} {display(a.symbol)}</b>
              {currency!==a.symbol&&<small>{price===null?'—':'≈ '+marketValue+' '+currency}</small>}
            </div> : <div><b>{marketValue}</b>
              <small title={String(a.total)}>{walletUnits(a.total,a.symbol)} {a.isStock?label('股','sh'):display(a.symbol)}</small>
            </div>}
            <ChevronRight size={15}/>
            {a.locked>0 && <small className="eve-lock"><Lock size={12}/> {label('锁定','Locked')} {walletUnits(a.locked,a.symbol)} · {label('可用','Available')} {availableQuantity(a.avail,a.symbol,walletUnits)}</small>}
          </Link>
        })}
        {showEve&&<div className="eve-row">
          <AssetMark symbol="EVE"/><Link to={assetUrl('EVE')}><b>EVE</b><small>{label('奖励代币','Rewards')}</small></Link>
          <Link to={assetUrl('EVE')}><b>{money(priceIn('EVE',0.01*eveBalance))}</b><small>{cashText(eveBalance)} EVE</small></Link>
          <button aria-label="EVE" onClick={onInfoClick}><Info size={16}/></button>
        </div>}
        {!rows.length&&!showEve&&<div className="py-8 text-center text-sm text-slate-500">{label('没有符合条件的资产','No matching assets')}</div>}
      </>}
    </section>
  )
}
