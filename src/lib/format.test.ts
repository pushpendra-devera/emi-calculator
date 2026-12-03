import { describe, expect, it } from 'vitest'
import { formatCurrency, formatCurrencyExact } from './format'

describe('formatCurrency', () => {
  it('uses Indian digit grouping', () => {
    expect(formatCurrency(1_000_000)).toBe('₹10,00,000')
    expect(formatCurrency(100_000_000)).toBe('₹10,00,00,000')
    expect(formatCurrency(1234)).toBe('₹1,234')
  })

  it('rounds to the nearest whole rupee', () => {
    expect(formatCurrency(21247.0447)).toBe('₹21,247')
    expect(formatCurrency(21247.5)).toBe('₹21,248')
  })
})

describe('formatCurrencyExact', () => {
  it('leaves whole amounts whole', () => {
    expect(formatCurrencyExact(1_000_000)).toBe('₹10,00,000')
  })

  it('keeps paise instead of rounding them away', () => {
    expect(formatCurrencyExact(1_000_000.5)).toBe('₹10,00,000.50')
    expect(formatCurrencyExact(1000.05)).toBe('₹1,000.05')
  })
})
