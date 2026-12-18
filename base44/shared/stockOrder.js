// Amounts include the existing 0.1% fee. Keep share count independent of cash
// rounding. Calculate in decimal, rounding cash once at the ticket's precision.
export function wholeShareBuy(shares, price) {
  if (!Number.isSafeInteger(shares) || shares < 1 || !Number.isFinite(price) || price <= 0) return null
  const [mantissa, exponent = '0'] = price.toString().split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const shift = Number(exponent) - fraction.length + 10
  const numerator = BigInt(whole + fraction) * BigInt(shares) * 1000n * 10n ** BigInt(Math.max(0, shift))
  const denominator = 999n * 10n ** BigInt(Math.max(0, -shift))
  const gross = (numerator + denominator / 2n) / denominator
  const amount = Number(gross) / 1e10
  const fee = Number((gross + 500n) / 1000n) / 1e10
  if (!Number.isFinite(amount) || amount > Number.MAX_SAFE_INTEGER || fee <= 0) return null
  return { amount, fee, net: shares }
}

// Select the greatest whole quantity whose actual fee-inclusive debit fits.
// Compare against the same rounded cost as settlement at cent boundaries.
export function budgetBuy(budget, price) {
  if (!Number.isFinite(budget) || budget <= 0 || !Number.isFinite(price) || price <= 0) return null
  let shares = Math.floor(budget / price * 0.999)
  if (!Number.isSafeInteger(shares)) return null
  const extra = wholeShareBuy(shares + 1, price)
  if (extra && extra.amount <= budget) return extra
  let fill = wholeShareBuy(shares, price)
  if (fill && fill.amount > budget) fill = wholeShareBuy(shares - 1, price)
  return fill && fill.amount <= budget ? fill : null
}
