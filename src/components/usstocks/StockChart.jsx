import { useUi } from '@/components/common/LanguageProvider';
import React, { useEffect, useRef, memo } from "react";
import { Card } from "@/components/ui/card";

import { chartTicker } from "./chartTicker";

const STOCK_TV_MAP = {
  AAPL:   "NASDAQ:AAPL",
  MSFT:   "NASDAQ:MSFT",
  GOOGL:  "NASDAQ:GOOGL",
  AMZN:   "NASDAQ:AMZN",
  NVDA:   "NASDAQ:NVDA",
  TSLA:   "NASDAQ:TSLA",
  META:   "NASDAQ:META",
  AMD:    "NASDAQ:AMD",
  INTC:   "NASDAQ:INTC",
  MU:     "NASDAQ:MU",
  MSTR:   "NASDAQ:MSTR",
  PLTR:   "NASDAQ:PLTR",
  HOOD:   "NASDAQ:HOOD",
  NFLX:   "NASDAQ:NFLX",
  ORCL:   "NYSE:ORCL",
  COIN:   "NASDAQ:COIN",
  BABA:   "NYSE:BABA",
  SNDK:   "NASDAQ:SNDK",
  CRWV:   "NASDAQ:CRWV",
  JPM:    "NYSE:JPM",
  SPY:    "AMEX:SPY",
  QQQ:    "NASDAQ:QQQ",
  VTI:    "AMEX:VTI",
  IWM:    "AMEX:IWM",
  TLT:    "NASDAQ:TLT",
  GLD:    "AMEX:GLD",
};

function StockChart({ symbol = "AAPL" }) {
  const ui = useUi();
  const container = useRef();
  const ticker = chartTicker(symbol);

  useEffect(() => {
    if (!ticker) return;
    const tvSymbol = Object.hasOwn(STOCK_TV_MAP, ticker) ? STOCK_TV_MAP[ticker] : ticker;

    if (container.current) {
      while (container.current.firstChild) {
        container.current.removeChild(container.current.firstChild);
      }
    }

    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.type = "text/javascript";
    script.async = true;
    script.textContent = JSON.stringify({
      allow_symbol_change: false,
      calendar: false,
      details: false,
      hide_side_toolbar: true,
      hide_top_toolbar: false,
      hide_legend: false,
      hide_volume: false,
      hotlist: false,
      interval: "D",
      locale: ui.chartLocale,
      save_image: true,
      style: "1",
      symbol: tvSymbol,
      theme: "light",
      timezone: "Etc/UTC",
      backgroundColor: "rgba(255, 255, 255, 0)",
      gridColor: "rgba(46, 46, 46, 0.06)",
      watchlist: [],
      withdateranges: false,
      compareSymbols: [],
      studies: [],
      autosize: true,
    });

    if (container.current) {
      container.current.appendChild(script);
    }
  }, [ticker,ui]);

  if (!ticker) return <p role="status">{ui("Chart unavailable · 无法加载图表")}</p>;

  return (
    <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg p-2 h-full">
      <div
        className="tradingview-widget-container"
        ref={container}
        style={{ height: "100%", width: "100%" }}
      >
        <div
          className="tradingview-widget-container__widget"
          style={{ height: "calc(100% - 32px)", width: "100%" }}
        />
        <div className="tradingview-widget-copyright" style={{ zIndex: 10, position: "relative" }}>
          <a href="https://www.tradingview.com/" rel="noopener nofollow" target="_blank">
            <span className="blue-text">{ui("Track all markets on TradingView")}</span>
          </a>
        </div>
      </div>
    </Card>
  );
}

export default memo(StockChart);