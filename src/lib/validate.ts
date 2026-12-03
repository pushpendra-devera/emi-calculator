import type { EmiInput } from './emi'
import { formatCurrency } from './format'

/** Single source of truth for the accepted ranges. Change them here only. */
export const LIMITS = {
  amount: { min: 1_000, max: 100_000_000 }, // ₹1,000 to ₹10 crore
  rate: { min: 0, max: 40 }, // % per year; 0 allowed ("no-cost EMI")
  tenureMonths: { min: 1, max: 360 }, // 1 month to 30 years
} as const

export type TenureUnit = 'years' | 'months'
export type FieldName = 'amount' | 'rate' | 'tenure'

/** What the user typed, untouched. Parsing happens here, not in the inputs. */
export interface RawInputs {
  amount: string
  rate: string
  tenure: string
  unit: TenureUnit
}

export type FieldErrors = Partial<Record<FieldName, string>>

export type ValidationResult =
  | { ok: true; value: EmiInput }
  | { ok: false; errors: FieldErrors }

const MONTHS_PER_UNIT: Record<TenureUnit, number> = { years: 12, months: 1 }

// Optional minus, then digits with an optional fraction. Deliberately stricter
// than Number(): rejects "1e5", "0x10", "Infinity", "1.2.3", "--5".
const NUMBER_PATTERN = /^-?(\d+\.?\d*|\.\d+)$/

interface FieldRule {
  min: number
  max: number
  required: string
  outOfRange: string
  /** When set, fractions are rejected with this message. */
  notWhole?: string
}

type Reading = { value: number } | { error: string }

function readField(raw: string, rule: FieldRule): Reading {
  // Allow thousands separators of any grouping: "10,00,000" or "1,000,000".
  const cleaned = raw.replace(/[,\s]/g, '')

  if (cleaned === '') return { error: rule.required }
  if (!NUMBER_PATTERN.test(cleaned)) return { error: 'Enter a valid number.' }

  const value = Number(cleaned)
  if (rule.notWhole && !Number.isInteger(value)) return { error: rule.notWhole }
  if (value < rule.min || value > rule.max) return { error: rule.outOfRange }

  return { value }
}

export function validate(raw: RawInputs): ValidationResult {
  const factor = MONTHS_PER_UNIT[raw.unit]
  // Express the month limits in whichever unit is selected: 1-30 years / 1-360 months.
  const tenureMin = Math.ceil(LIMITS.tenureMonths.min / factor)
  const tenureMax = Math.floor(LIMITS.tenureMonths.max / factor)

  const amount = readField(raw.amount, {
    ...LIMITS.amount,
    required: 'Enter a loan amount.',
    outOfRange: `Loan amount must be between ${formatCurrency(LIMITS.amount.min)} and ${formatCurrency(LIMITS.amount.max)}.`,
  })
  const rate = readField(raw.rate, {
    ...LIMITS.rate,
    required: 'Enter an interest rate.',
    outOfRange: `Interest rate must be between ${LIMITS.rate.min}% and ${LIMITS.rate.max}% per year.`,
  })
  const tenure = readField(raw.tenure, {
    min: tenureMin,
    max: tenureMax,
    required: 'Enter a tenure.',
    outOfRange: `Tenure must be between ${tenureMin} and ${tenureMax} ${raw.unit}.`,
    notWhole: `Tenure must be a whole number of ${raw.unit}.`,
  })

  const errors: FieldErrors = {}
  if ('error' in amount) errors.amount = amount.error
  if ('error' in rate) errors.rate = rate.error
  if ('error' in tenure) errors.tenure = tenure.error

  if ('error' in amount || 'error' in rate || 'error' in tenure) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: {
      principal: amount.value,
      annualRatePercent: rate.value,
      months: tenure.value * factor,
    },
  }
}
