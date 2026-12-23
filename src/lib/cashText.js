const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const cashText = n => Number.isFinite(n) ? money.format(n) : '—'