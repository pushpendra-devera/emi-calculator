import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { calculateEmi } from './emi'
import { LIMITS, validate } from './validate'
import type { RawInputs } from './validate'

const RUNS = { numRuns: 1000 }
const base: RawInputs = { amount: '1000000', rate: '10', tenure: '5', unit: 'years' }

// Mostly-arbitrary text, plus text biased towards the characters that matter here.
const messyText = fc.oneof(fc.string(), fc.stringMatching(/^[\d,.\s₹%\-a-zA-Z]{0,14}$/))
const unit = fc.constantFrom('years', 'months') as fc.Arbitrary<RawInputs['unit']>

describe('validate: fuzzing', () => {
  it('never throws, and returns either clean in-range numbers or non-empty messages', () => {
    fc.assert(
      fc.property(messyText, messyText, messyText, unit, (amount, rate, tenure, u) => {
        const result = validate({ amount, rate, tenure, unit: u })

        if (result.ok) {
          const { principal, annualRatePercent, months } = result.value
          expect(principal).toBeGreaterThanOrEqual(LIMITS.amount.min)
          expect(principal).toBeLessThanOrEqual(LIMITS.amount.max)
          expect(annualRatePercent).toBeGreaterThanOrEqual(LIMITS.rate.min)
          expect(annualRatePercent).toBeLessThanOrEqual(LIMITS.rate.max)
          expect(Number.isInteger(months)).toBe(true)
          expect(months).toBeGreaterThanOrEqual(LIMITS.tenureMonths.min)
          expect(months).toBeLessThanOrEqual(LIMITS.tenureMonths.max)
          // ...and what validate accepts, the calculator can always handle.
          const { emi } = calculateEmi(result.value)
          expect(Number.isFinite(emi) && emi > 0).toBe(true)
        } else {
          const messages = Object.values(result.errors)
          expect(messages.length).toBeGreaterThan(0)
          for (const m of messages) expect(m.length).toBeGreaterThan(0)
        }
      }),
      RUNS,
    )
  })
})

describe('validate: agrees with an independent range check around every limit', () => {
  // The oracle is deliberately written separately from validate.ts, as plain
  // comparisons against the documented limits: ₹1,000-₹10 crore, 0-40%, 1-30 years / 1-360 months.
  const accepted = (raw: Partial<RawInputs>) => validate({ ...base, ...raw }).ok

  it('amount: accepted exactly when 1,000 <= amount <= 100,000,000', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1_000_000, max: 300_000_000 }), (n) => {
        expect(accepted({ amount: String(n) })).toBe(n >= 1_000 && n <= 100_000_000)
      }),
      RUNS,
    )
  })

  it('rate: accepted exactly when 0 <= rate <= 40 (two decimals)', () => {
    fc.assert(
      fc.property(fc.integer({ min: -500, max: 8_000 }), (hundredths) => {
        expect(accepted({ rate: (hundredths / 100).toFixed(2) })).toBe(hundredths >= 0 && hundredths <= 4_000)
      }),
      RUNS,
    )
  })

  it.each([
    ['years', 1, 30],
    ['months', 1, 360],
  ] as const)('tenure in %s: accepted exactly when %i <= tenure <= %i', (u, min, max) => {
    fc.assert(
      fc.property(fc.integer({ min: -10, max: 1_000 }), (n) => {
        expect(accepted({ tenure: String(n), unit: u })).toBe(n >= min && n <= max)
      }),
      RUNS,
    )
  })

  it('a fractional tenure is never accepted', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 29 }), fc.integer({ min: 1, max: 9 }), (whole, tenth) => {
        expect(accepted({ tenure: `${whole}.${tenth}` })).toBe(false)
      }),
      RUNS,
    )
  })
})

describe('validate: round trips with the platform formatter', () => {
  const principalOf = (amount: string) => {
    const result = validate({ ...base, amount })
    return result.ok ? result.value.principal : null
  }

  it.each(['en-IN', 'en-US', 'en-GB'])('parses what Intl %s prints for any whole-rupee amount', (locale) => {
    const format = new Intl.NumberFormat(locale)
    fc.assert(
      fc.property(fc.integer({ min: LIMITS.amount.min, max: LIMITS.amount.max }), (n) => {
        expect(principalOf(format.format(n))).toBe(n)
      }),
      RUNS,
    )
  })

  it('parses grouped amounts with paise, in Indian and Western grouping', () => {
    for (const locale of ['en-IN', 'en-US']) {
      const format = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      fc.assert(
        fc.property(fc.integer({ min: LIMITS.amount.min * 100, max: LIMITS.amount.max * 100 }), (cents) => {
          expect(principalOf(format.format(cents / 100))).toBeCloseTo(cents / 100, 6)
        }),
        RUNS,
      )
    }
  })

  it('also parses a currency-formatted amount, as pasted from a bank statement', () => {
    const format = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    })
    fc.assert(
      fc.property(fc.integer({ min: LIMITS.amount.min, max: LIMITS.amount.max }), (n) => {
        expect(principalOf(format.format(n))).toBe(n)
      }),
      RUNS,
    )
  })
})
