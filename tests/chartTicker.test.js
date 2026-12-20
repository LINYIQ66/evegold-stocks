import test from 'node:test';
import assert from 'node:assert/strict';
import {chartTicker} from '../src/components/usstocks/chartTicker.js';

test('stock charts accept mapped symbols, new tickers and share classes only',()=>{
  for (const ticker of ['AAPL', 'mrna', 'BRK.B', 'BRK-B', 'TQQQ']) assert.equal(chartTicker(ticker),ticker.toUpperCase());
  for (const value of [null, {}, ['AAPL'], '', 'A B', 'USD:XYZ', 'ABC\n', 'ABC<', 'ABC"', 'Z'.repeat(40)]) assert.equal(chartTicker(value),null);
});
