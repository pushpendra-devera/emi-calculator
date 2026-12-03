import { describe, expect, it } from 'vitest'
import { calculateEmi } from './emi'

describe('calculateEmi', () => {
  // Reference values below come from the plain textbook formula
  // P*r*(1+r)^n / ((1+r)^n - 1), evaluated independently of this module.
  it.each([
    { principal: 1_000_000, annualRatePercent: 10, months: 60, emi: 21247.0447, interest: 274822.68 },
    { principal: 5_000_000, annualRatePercent: 8.5, months: 240, emi: 43391.1617, interest: 5413878.8 },
    { principal: 100_000, annualRatePercent: 12, months: 12, emi: 8884.8789, interest: 6618.55 },
  ])('matches reference: $principal @ $annualRatePercent% for $months months', (c) => {
    const result = calculateEmi(c)
    expect(result.emi).toBeCloseTo(c.emi, 3)
    expect(result.totalInterest).toBeCloseTo(c.interest, 1)
  })

  it('reports totalPayment = emi x months and totalInterest = totalPayment - principal', () => {
    const input = { principal: 750_000, annualRatePercent: 9.25, months: 84 }
    const { emi, totalPayment, totalInterest } = calculateEmi(input)
    expect(totalPayment).toBeCloseTo(emi * 84, 6)
    expect(totalInterest).toBeCloseTo(totalPayment - input.principal, 6)
  })

  it('fully repays the loan: month-by-month balance ends at ~0', () => {
    // Independent proof the closed form is right: simulate the amortisation.
    const { principal, annualRatePercent, months } = {
      principal: 2_345_678,
      annualRatePercent: 11.35,
      months: 187,
    }
    const { emi } = calculateEmi({ principal, annualRatePercent, months })
    const r = annualRatePercent / 12 / 100

    let balance = principal
    for (let i = 0; i < months; i++) balance = balance * (1 + r) - emi

    expect(Math.abs(balance)).toBeLessThan(0.01)
  })

  describe('edge cases', () => {
    it('0% rate splits the principal evenly and charges no interest (no 0/0)', () => {
      const result = calculateEmi({ principal: 120_000, annualRatePercent: 0, months: 12 })
      expect(result).toEqual({ emi: 10_000, totalPayment: 120_000, totalInterest: 0 })
    })

    it('is continuous towards 0%: a tiny rate is ~principal/months, not NaN', () => {
      const { emi, totalInterest } = calculateEmi({
        principal: 600_000,
        annualRatePercent: 1e-9,
        months: 60,
      })
      expect(emi).toBeCloseTo(10_000, 4)
      expect(totalInterest).toBeGreaterThanOrEqual(0)
    })

    it('single-month loan repays principal plus one month of interest', () => {
      const { emi } = calculateEmi({ principal: 100_000, annualRatePercent: 12, months: 1 })
      expect(emi).toBeCloseTo(101_000, 6)
    })

    it('stays finite at the extremes: ₹10 crore at 40% for 30 years', () => {
      const { emi, totalPayment, totalInterest } = calculateEmi({
        principal: 100_000_000,
        annualRatePercent: 40,
        months: 360,
      })
      for (const n of [emi, totalPayment, totalInterest]) expect(Number.isFinite(n)).toBe(true)
      // At 40% p.a. the instalment is barely above the interest-only payment.
      expect(emi).toBeGreaterThan((100_000_000 * 0.4) / 12)
    })
  })

  describe('rejects nonsense instead of returning NaN/Infinity', () => {
    it.each([
      { principal: 0, annualRatePercent: 10, months: 12 },
      { principal: -5, annualRatePercent: 10, months: 12 },
      { principal: Number.NaN, annualRatePercent: 10, months: 12 },
      { principal: 1000, annualRatePercent: -1, months: 12 },
      { principal: 1000, annualRatePercent: Infinity, months: 12 },
      { principal: 1000, annualRatePercent: 10, months: 0 },
      { principal: 1000, annualRatePercent: 10, months: 6.5 },
      // Finite inputs whose *result* overflows a double must throw too, not return Infinity.
      { principal: 1.7e308, annualRatePercent: 40, months: 12 },
      { principal: 1e308, annualRatePercent: 1e300, months: 2 },
    ])('%o', (input) => {
      expect(() => calculateEmi(input)).toThrow(RangeError)
    })
  })
})
