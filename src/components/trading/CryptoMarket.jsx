import { useUi } from '@/components/common/LanguageProvider';
import React from 'react'
import { MarketRow } from './MarketOverview'

export default function CryptoMarket({ coins, loading, onSelect }) {
  const ui = useUi();
  const top = coins.filter(coin => (coin.rank <= 20 || (coin.onchain && coin.tradable !== false)) && coin.symbol !== 'USDT')
  return <section className="eve-market-book mb-4">
    <h2>{ui("加密货币")}<small>{ui("市值前 20 + 链上代币 · USD")}</small></h2>
    {loading ? <p role="status">{ui("正在加载加密货币报价…")}</p> :
      !top.length ? <p role="status">{ui("暂时无法获取加密货币实时价格，交易已暂停。")}</p> :
      <div className="grid lg:grid-cols-2 gap-x-8">
        {top.map(coin=><MarketRow key={coin.symbol} name={coin.name+' · '+(coin.onchain?'链上':'#'+coin.rank)+' · '+(coin.source||'CoinMarketCap')}
          symbol={coin.symbol} price={coin.price} change={coin.change} onSelect={()=>onSelect('CRYPTO_'+coin.symbol)}/>)}
      </div>}
  </section>
}
