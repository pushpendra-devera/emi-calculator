import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { exactEmiScaled, relativeError } from '../test/exactEmi'
import { calculateEmi } from './emi'
import type { EmiInput } from './emi'

/**
 * Property-based tests: instead of a handful of hand-picked loans, check laws
 * that must hold for *any* valid loan, over hundreds of random ones.
 */

const principal = fc.double({ min: 1_000, max: 100_000_000, noNaN: true })
const ratePercent = fc.double({ min: 0, max: 40, noNaN: true })
const months = fc.integer({ min: 1, max: 360 })
const loan = fc.record({ principal, annualRatePercent: ratePercent, months })

const RUNS = { numRuns: 500 }

/** Simulates the loan month by month: interest accrues, then one instalment is paid. */
function balanceAfterLastInstalment({ principal, annualRatePercent, months }: EmiInput): number {
  const r = annualRatePercent / 12 / 100
  const { emi } = calculateEmi({ principal, annualRatePercent, months })
  let balance = principal
  for (let i = 0; i < months; i++) balance = balance * (1 + r) - emi
  return balance
}

describe('calculateEmi: laws that hold for every valid loan', () => {
  it('repays the loan: the simulated balance ends at ~0 (a coarse sanity check; see the exact test below)', () => {
    fc.assert(
      fc.property(loan, (l) => {
        const r = l.annualRatePercent / 12 / 100
        // Rounding error in the instalment is amplified by compounding, so the
        // tolerance scales with principal * (1 + r)^n. It is ~1e-12 of that.
        // That is deliberately generous (about 13 rupees at 10 crore / 40% /
        // 30 years, where the real error is a fraction of a paisa), because this
        // simulation is itself done in floating point. The tight guard on the
        // instalment is the exact-arithmetic test below.
        const tolerance = 1e-12 * l.principal * (1 + r) ** l.months
        expect(Math.abs(balanceAfterLastInstalment(l))).toBeLessThanOrEqual(tolerance)
      }),
      RUNS,
    )
  })

  it('always returns finite numbers, with interest >= 0 and payment >= principal', () => {
    fc.assert(
      fc.property(loan, (l) => {
        const { emi, totalPayment, totalInterest } = calculateEmi(l)
        for (const n of [emi, totalPayment, totalInterest]) expect(Number.isFinite(n)).toBe(true)
        expect(emi).toBeGreaterThan(0)
        expect(totalInterest).toBeGreaterThanOrEqual(0)
        expect(totalPayment).toBeGreaterThanOrEqual(l.principal * (1 - 1e-12))
      }),
      RUNS,
    )
  })

  it('the instalment is never less than an interest-free split', () => {
    fc.assert(
      fc.property(loan, (l) => {
        expect(calculateEmi(l).emi).toBeGreaterThanOrEqual((l.principal / l.months) * (1 - 1e-12))
      }),
      RUNS,
    )
  })

  it('a higher rate never lowers the instalment', () => {
    fc.assert(
      fc.property(principal, months, ratePercent, ratePercent, (p, n, a, b) => {
        const [low, high] = a <= b ? [a, b] : [b, a]
        const emiLow = calculateEmi({ principal: p, annualRatePercent: low, months: n }).emi
        const emiHigh = calculateEmi({ principal: p, annualRatePercent: high, months: n }).emi
        expect(emiHigh).toBeGreaterThanOrEqual(emiLow * (1 - 1e-12))
      }),
      RUNS,
    )
  })

  it('a longer tenure never raises the instalment, and never lowers the total interest', () => {
    fc.assert(
      fc.property(principal, ratePercent, fc.integer({ min: 1, max: 359 }), (p, a, n) => {
        const shorter = calculateEmi({ principal: p, annualRatePercent: a, months: n })
        const longer = calculateEmi({ principal: p, annualRatePercent: a, months: n + 1 })
        expect(longer.emi).toBeLessThanOrEqual(shorter.emi * (1 + 1e-12))
        // Absolute, not relative, tolerance: at absurdly small rates the interest
        // is just floating-point noise (~1e-13 rupees), and a relative bound on
        // noise is meaningless. A millionth of a rupee is far below any real amount.
        expect(longer.totalInterest).toBeGreaterThanOrEqual(shorter.totalInterest - 1e-6)
      }),
      RUNS,
    )
  })

  it('is proportional: doubling the principal doubles every figure', () => {
    fc.assert(
      fc.property(fc.double({ min: 1_000, max: 50_000_000, noNaN: true }), ratePercent, months, (p, a, n) => {
        const one = calculateEmi({ principal: p, annualRatePercent: a, months: n })
        const two = calculateEmi({ principal: p * 2, annualRatePercent: a, months: n })
        expect(two.emi).toBeCloseTo(one.emi * 2, 6)
        expect(two.totalInterest).toBeCloseTo(one.totalInterest * 2, 4)
      }),
      RUNS,
    )
  })
})

describe('calculateEmi against an exact-arithmetic reference', () => {
  // The reference (src/test/exactEmi.ts) uses BigInt fixed point with 50 decimals
  // and shares no code or rounding with the implementation. The real error of the
  // double-precision result is about 3e-16 relative (roughly one unit in the last
  // place, measured over 432 loans spanning the whole valid range). The bound below
  // is 1e-14: 37x that, so it will not flake, yet it still catches a bias of 1e-13,
  // which the simulation above (about 13 rupees of slack at the extremes) cannot.
  const BOUND = 1e-14

  const wholeRupees = fc.integer({ min: 1_000, max: 100_000_000 })
  const hundredthsOfAPercent = fc.integer({ min: 0, max: 4_000 }) // 0.00% to 40.00%

  it('the instalment is correct to 14 significant digits for any valid loan', () => {
    fc.assert(
      fc.property(wholeRupees, hundredthsOfAPercent, months, (rupees, hundredths, n) => {
        const { emi } = calculateEmi({ principal: rupees, annualRatePercent: hundredths / 100, months: n })
        expect(relativeError(emi, exactEmiScaled(rupees, hundredths, n))).toBeLessThanOrEqual(BOUND)
      }),
      { numRuns: 400 },
    )
  })

  it('the total payment (instalment x months) is correct to 14 significant digits too', () => {
    fc.assert(
      fc.property(wholeRupees, hundredthsOfAPercent, months, (rupees, hundredths, n) => {
        const { totalPayment } = calculateEmi({
          principal: rupees,
          annualRatePercent: hundredths / 100,
          months: n,
        })
        const exactTotal = exactEmiScaled(rupees, hundredths, n) * BigInt(n)
        expect(relativeError(totalPayment, exactTotal)).toBeLessThanOrEqual(BOUND)
      }),
      { numRuns: 400 },
    )
  })

  it.each([
    ['the largest loan, highest rate, longest tenure', 100_000_000, 4_000, 360],
    ['the smallest loan at the lowest non-zero rate for 30 years', 1_000, 1, 360],
    ['one month at the highest rate', 1_000, 4_000, 1],
    ['the largest loan interest-free for one month', 100_000_000, 0, 1],
    ['a typical home loan', 5_000_000, 850, 240],
    ['a typical personal loan', 300_000, 1_450, 36],
  ])('%s', (_name, rupees, hundredths, n) => {
    const { emi } = calculateEmi({ principal: rupees, annualRatePercent: hundredths / 100, months: n })
    expect(relativeError(emi, exactEmiScaled(rupees, hundredths, n))).toBeLessThanOrEqual(BOUND)
  })
})
