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
const PLAIN_NUMBER = /^-?(\d+\.?\d*|\.\d+)$/

// Thousands separators, but only in a well-formed pattern: Western (1,000,000)
// or Indian (10,00,000). Digits after the decimal point are never grouped.
// "1,0,0,0" or "1,00,0" must be rejected, not silently read as 1000.
const GROUPED_NUMBER = /^-?(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})*,\d{3})(\.\d*)?$/

interface FieldRule {
  min: number
  max: number
  required: string
  outOfRange: string
  /** When set, fractions are rejected with this message. */
  notWhole?: string
  /** When set, the field accepts thousands separators; this is the message for bad ones. */
  groupingError?: string
  /** When set, "8,5" gets this hint (a comma typed as a decimal point) instead of being misread as 85. */
  commaDecimalError?: string
  /** Removed from the start/end of what was typed before parsing: a pasted "₹", "Rs." or "%". */
  strip?: RegExp
  /** When set, more fractional digits than this are rejected. Trailing zeros ("10.500") do not count. */
  maxDecimals?: { places: number; error: string }
}

type Reading = { value: number } | { error: string }

function explainBadNumber(text: string, rule: FieldRule): string {
  if (rule.groupingError && text.includes(',') && /^[\d.,]+$/.test(text)) return rule.groupingError
  if (rule.commaDecimalError && /^\d+,\d+$/.test(text)) return rule.commaDecimalError
  return 'Enter a valid number.'
}

function readField(raw: string, rule: FieldRule): Reading {
  const text = (rule.strip ? raw.trim().replace(rule.strip, '') : raw).trim()
  if (text === '') return { error: rule.required }

  // Only fields that opt in treat spaces (incl. non-breaking) as separators, so
  // "10 00 000" pasted from formatted text works. Elsewhere "1 5" is just invalid.
  const allowsGrouping = rule.groupingError !== undefined
  const candidate = allowsGrouping ? text.replace(/\s+/g, ',') : text

  let digits: string
  if (PLAIN_NUMBER.test(candidate)) {
    digits = candidate
  } else if (allowsGrouping && GROUPED_NUMBER.test(candidate)) {
    digits = candidate.replace(/,/g, '')
  } else {
    return { error: explainBadNumber(candidate, rule) }
  }

  const value = Number(digits)
  if (rule.notWhole && !Number.isInteger(value)) return { error: rule.notWhole }
  if (rule.maxDecimals) {
    const fraction = digits.split('.')[1]?.replace(/0+$/, '') ?? ''
    if (fraction.length > rule.maxDecimals.places) return { error: rule.maxDecimals.error }
  }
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
    groupingError: 'Check the commas. Use 10,00,000, 1,000,000, or no commas.',
    strip: /^(?:₹|rs\.?|inr)\s*/i, // a pasted "₹10,00,000", "Rs. 5000" or "INR 5000"
    maxDecimals: { places: 2, error: 'Use at most 2 decimal places (paise).' },
    outOfRange: `Loan amount must be between ${formatCurrency(LIMITS.amount.min)} and ${formatCurrency(LIMITS.amount.max)}.`,
  })
  const rate = readField(raw.rate, {
    ...LIMITS.rate,
    required: 'Enter an interest rate.',
    commaDecimalError: 'Use a decimal point, not a comma: for example 8.5.',
    strip: /\s*%$/, // a pasted "10%" or "8.5 %"
    maxDecimals: { places: 2, error: 'Use at most 2 decimal places.' },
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
