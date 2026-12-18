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
