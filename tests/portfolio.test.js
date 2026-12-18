import test from 'node:test'
import assert from 'node:assert/strict'
import { portfolio, rankStocks } from '../src/lib/portfolio.js'

test('counts a position once across available, staked and frozen funds', () => {
  const user = { wallet_balances: { usd: 30, frozen_usd: 10 }, locked_balances: { usd: 5 } }
  const result = portfolio(user, { usd: 1 }, {})
  assert.equal(result.total, 45)
  assert.equal(result.positions.length, 1)
})
test('includes frozen-only fractional stocks and locked-only tokens', () => {
  const user = { wallet_balances: { frozen_xyz: 0.005 }, locked_balances: { eve: 100 } }
  assert.equal(portfolio(user, {}, { XYZ: { price: 200 } }).total, 2)
})
test('separates missing prices from priced assets', () => {
  const user = { wallet_balances: { crypto_btc: 1, usd: 20, zero: 0 } }
  const result = portfolio(user, { usd: 1 }, {})
  assert.equal(result.total, 20)
  assert.deepEqual(result.missing.map(p => p.symbol), ['BTC'])
})
test('rank missing changes last in both directions without mutating the source', () => {
  const stocks = ['A','B','C'].map(symbol => ({ symbol }))
  const prices = { B: { change: -1 }, C: { change: 0 } }
  const order = mode => rankStocks(stocks, prices, mode).map(s => s.symbol).join('')
  assert.equal(order(1), 'CBA')
  assert.equal(order(-1), 'BCA')
  assert.equal(order(0), 'ABC')
})
