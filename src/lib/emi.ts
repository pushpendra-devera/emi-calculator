/**
 * Pure EMI maths. No React, no DOM, no formatting - so it can be reused as-is
 * in a React Native app or on a server.
 */

export interface EmiInput {
  /** Loan principal in rupees. */
  principal: number
  /** Nominal annual interest rate in percent (10 means 10% per year). */
  annualRatePercent: number
  /** Tenure in whole months. */
  months: number
}

export interface EmiResult {
  /** Fixed monthly instalment. Full precision - round only when displaying. */
  emi: number
  /** emi x months. */
  totalPayment: number
  /** totalPayment - principal. */
  totalInterest: number
}

/**
 * Standard reducing-balance EMI:
 *
 *   EMI = P * r / (1 - (1 + r)^-n)      r = annual% / 12 / 100, n = months
 *
 * This is the textbook P*r*(1+r)^n / ((1+r)^n - 1) rearranged. The rearranged
 * form is evaluated with expm1/log1p so it stays accurate for very small
 * rates, where (1+r)^n - 1 would suffer catastrophic cancellation.
 *
 * At exactly 0% the formula is 0/0, so that case is handled explicitly
 * (the loan is simply split evenly).
 *
 * Throws RangeError rather than ever returning NaN or Infinity: for
 * nonsensical input, and also for huge but finite input whose result does not
 * fit in a double. Callers are expected to validate first (see validate.ts,
 * whose limits keep every result far inside that range); this is a backstop.
 */
export function calculateEmi({ principal, annualRatePercent, months }: EmiInput): EmiResult {
  if (!(Number.isFinite(principal) && principal > 0)) {
    throw new RangeError('principal must be a positive, finite number')
  }
  if (!(Number.isFinite(annualRatePercent) && annualRatePercent >= 0)) {
    throw new RangeError('annualRatePercent must be a non-negative, finite number')
  }
  if (!(Number.isInteger(months) && months > 0)) {
    throw new RangeError('months must be a positive integer')
  }

  const monthlyRate = annualRatePercent / 12 / 100

  if (monthlyRate === 0) {
    return { emi: principal / months, totalPayment: principal, totalInterest: 0 }
  }

  const emi = (principal * monthlyRate) / -Math.expm1(-months * Math.log1p(monthlyRate))
  const totalPayment = emi * months
  // Clamp: for absurdly small rates floating-point noise could yield -1e-10.
  const totalInterest = Math.max(0, totalPayment - principal)

  if (!Number.isFinite(emi) || !Number.isFinite(totalPayment) || !Number.isFinite(totalInterest)) {
    throw new RangeError('the result is too large to represent')
  }

  return { emi, totalPayment, totalInterest }
}
