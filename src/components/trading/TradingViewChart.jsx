import { useUi } from '@/components/common/LanguageProvider';

import React, { useEffect, useRef, memo } from 'react';
import { Card } from "@/components/ui/card";

function TradingViewChart({ symbol = "OANDA:XAUUSD" }) {
  const ui = useUi();
  const container = useRef();

  const getSymbolForChart = (symbol) => {
    const symbolMap = {
      "GOLD": "OANDA:XAUUSD",
      "SILVER": "TVC:SILVER", 
      "PLATINUM": "TVC:PLATINUM",
      "PALLADIUM": "TVC:PALLADIUM"
    };
    return Object.hasOwn(symbolMap, symbol) ? symbolMap[symbol] : "OANDA:XAUUSD";
  };

  useEffect(() => {
    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.type = "text/javascript";
    script.async = true;
    script.textContent = JSON.stringify({
      "allow_symbol_change": false,
      "calendar": false,
      "details": false,
      "hide_side_toolbar": true,
      "hide_top_toolbar": false,
      "hide_legend": false,
      "hide_volume": false,
      "hotlist": false,
      "interval": "D",
      "locale": ui.chartLocale,
      "save_image": true,
      "style": "1",
      "symbol": getSymbolForChart(symbol),
      "theme": "light",
      "timezone": "Etc/UTC",
      "backgroundColor": "rgba(255, 255, 255, 0)",
      "gridColor": "rgba(46, 46, 46, 0.06)",
      "watchlist": [],
      "withdateranges": false,
      "compareSymbols": [],
      "studies": [],
      "autosize": true
    });

    if (container.current) {
        while (container.current.firstChild) {
            container.current.removeChild(container.current.firstChild);
        }
        container.current.appendChild(script);
    }
  }, [symbol,ui]);

  return (
    <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg p-2 h-full">
        <div className="tradingview-widget-container" ref={container} style={{ height: "100%", width: "100%" }}>
            <div className="tradingview-widget-container__widget" style={{ height: "calc(100% - 32px)", width: "100%" }}></div>
            <div className="tradingview-widget-copyright" style={{zIndex: 10, position: 'relative'}}>
                <a href="https://www.tradingview.com/" rel="noopener nofollow" target="_blank">
                    <span className="blue-text">{ui("Track all markets on TradingView")}</span>
                </a>
            </div>
        </div>
    </Card>
  );
}

export default memo(TradingViewChart);
