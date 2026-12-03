const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const inrWithPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Rupees to the nearest whole rupee, Indian digit grouping: 1000000 -> "₹10,00,000". */
export function formatCurrency(amount: number): string {
  return inr.format(amount)
}

/**
 * Echoes what the user typed without rounding it away: whole amounts stay
 * whole ("₹10,00,000") but paise are kept ("₹10,00,000.50"). Used for the
 * principal; computed results use formatCurrency.
 */
export function formatCurrencyExact(amount: number): string {
  return Number.isInteger(amount) ? inr.format(amount) : inrWithPaise.format(amount)
}
