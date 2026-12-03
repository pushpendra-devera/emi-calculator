/**
 * An exact-arithmetic reference for the EMI, used only by tests.
 *
 * It uses BigInt fixed point with 50 decimal digits and works from the same
 * whole-number inputs the app accepts (rupees, hundredths of a percent, months),
 * so it shares no code and no floating-point rounding with `calculateEmi`:
 *
 *   EMI = P * r / (1 - (1 + r)^-n) = P * r * (1+r)^n / ((1+r)^n - 1)
 *
 * with r = (hundredths / 100) / 100 / 12 = hundredths / 120000, exactly.
 */

const DIGITS = 50
export const SCALE = 10n ** BigInt(DIGITS)

/** The exact EMI, as a fixed-point BigInt with `DIGITS` decimals. */
export function exactEmiScaled(principalRupees: number, rateHundredths: number, months: number): bigint {
  const principal = BigInt(principalRupees)

  if (rateHundredths === 0) return (principal * SCALE) / BigInt(months)

  const r = (BigInt(rateHundredths) * SCALE) / 120_000n
  let growth = SCALE // (1 + r)^i, fixed point
  for (let i = 0; i < months; i++) growth = (growth * (SCALE + r)) / SCALE

  return (principal * r * growth) / (growth - SCALE)
}

/**
 * A double as an exact fixed-point BigInt. toFixed(n) prints the exact decimal
 * expansion of a double (it has at most 52 fractional digits), so nothing is
 * lost for the magnitudes used here (below 1e21).
 */
export function doubleToScaled(x: number): bigint {
  const [whole = '0', fraction = ''] = x.toFixed(DIGITS).split('.')
  return BigInt(whole + fraction.padEnd(DIGITS, '0'))
}

/** Relative difference |actual - exact| / exact, as a double (exact must be non-zero). */
export function relativeError(actual: number, exactScaled: bigint): number {
  const difference = doubleToScaled(actual) - exactScaled
  const absolute = difference < 0n ? -difference : difference
  // Scale by 1e30 before dividing so small ratios survive integer division.
  return Number((absolute * 10n ** 30n) / exactScaled) / 1e30
}
