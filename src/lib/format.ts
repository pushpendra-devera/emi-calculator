const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

/** Rupees to the nearest whole rupee, Indian digit grouping: 1000000 -> "₹10,00,000". */
export function formatCurrency(amount: number): string {
  return inr.format(amount)
}
