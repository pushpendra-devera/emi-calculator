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

export type ValidationResult = { ok: true; value: EmiInput } | { ok: false; errors: FieldErrors }

const MONTHS_PER_UNIT: Record<TenureUnit, number> = { years: 12, months: 1 }

// Optional minus, then digits with an optional fraction. Deliberately stricter
// than Number(): rejects "1e5", "0x10", "Infinity", "1.2.3", "--5".
//
// Written as `\d+(?:\.\d*)?` rather than the tempting `\d+\.?\d*`: with the dot
// optional, \d+ and \d* can split a run of digits in n ways, so a long paste
// ending in a non-digit backtracked in O(n^2) (14 s for 100,000 digits). This
// form has one way to match and is linear.
const PLAIN_NUMBER = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/

// Thousands separators, but only in a well-formed pattern: Western (1,000,000)
// or Indian (10,00,000). Digits after the decimal point are never grouped, and
// the first group cannot start with 0 ("000,001,000" is not a number anyone
// wrote on purpose). "1,0,0,0" or "1,00,0" must be rejected, not read as 1000.
const GROUPED_NUMBER = /^-?(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d?(?:,\d{2})*,\d{3})(?:\.\d*)?$/

// A comma where a decimal point belongs: "8,5" or "12,25". Some phone keyboards
// (an iPhone set to Germany or France) offer only a comma on the decimal pad.
// At most two digits after it, so "1,000" stays ambiguous and is rejected.
const DECIMAL_COMMA = /^\d+,\d{1,2}$/

// Characters that are invisible on screen but break parsing when pasted from a
// web page or PDF: zero-width spaces and joiners, left/right marks, bidi
// controls and the byte-order mark. They carry no meaning, so they are dropped.
const INVISIBLE = /[​-‏‪-‮⁠-⁤⁦-⁩﻿]/g

interface FieldRule {
  min: number
  max: number
  required: string
  outOfRange: string
  /** When set, fractions are rejected with this message. */
  notWhole?: string
  /** When set, the field accepts thousands separators; this is the message for bad ones. */
  groupingError?: string
  /** When true, "8,5" is read as 8.5 (see DECIMAL_COMMA). */
  decimalComma?: boolean
  /** Removed from the start/end of what was typed before parsing: a pasted "₹", "Rs." or "%". */
  strip?: RegExp
  /** When set, more fractional digits than this are rejected. Trailing zeros ("10.500") do not count. */
  maxDecimals?: { places: number; error: string }
}

type Reading = { value: number } | { error: string }

/** Pick the most helpful message for text that is not a number. */
function explainBadNumber(text: string, rule: FieldRule): string {
  if (rule.groupingError) {
    // Commas or spaces among digits: the separators are the problem, not the number.
    if (/[,\s]/.test(text) && /^[\d.,\s]+$/.test(text)) return rule.groupingError
    // 1.000.000: the European way to group digits.
    if (/^\d{1,3}(?:\.\d{3}){2,}$/.test(text))
      return 'Use commas, not dots, to group digits: for example 1,000,000.'
  }
  return 'Enter a valid number.'
}

function readField(raw: string, rule: FieldRule): Reading {
  const cleaned = raw.replace(INVISIBLE, '').trim()
  const text = (rule.strip ? cleaned.replace(rule.strip, '') : cleaned).trim()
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
  } else if (rule.decimalComma && DECIMAL_COMMA.test(text)) {
    digits = text.replace(',', '.')
  } else {
    return { error: explainBadNumber(text, rule) }
  }

  // Judge wholeness and precision from the digits, not from the parsed double:
  // "0.9999999999999999999" parses to exactly 1, and would pass as whole.
  if (rule.notWhole && /\.\d*[1-9]/.test(digits)) return { error: rule.notWhole }
  if (rule.maxDecimals) {
    const fraction = digits.split('.')[1]?.replace(/0+$/, '') ?? ''
    if (fraction.length > rule.maxDecimals.places) return { error: rule.maxDecimals.error }
  }

  const value = Number(digits)
  // "-0" is zero with a sign: treat it like any other negative, not as 0.
  if (value === 0 && digits.startsWith('-')) return { error: rule.outOfRange }
  if (value < rule.min || value > rule.max) return { error: rule.outOfRange }

  return { value }
}

const AMOUNT_RULE: FieldRule = {
  ...LIMITS.amount,
  required: 'Enter a loan amount.',
  groupingError: 'Check the commas and spaces. Use 10,00,000, 1,000,000, or no commas.',
  strip: /^(?:₹|rs\.?|inr)\s*/i, // a pasted "₹10,00,000", "Rs. 5000" or "INR 5000"
  maxDecimals: { places: 2, error: 'Use at most 2 decimal places (paise).' },
  outOfRange: `Loan amount must be between ${formatCurrency(LIMITS.amount.min)} and ${formatCurrency(LIMITS.amount.max)}.`,
}

const RATE_RULE: FieldRule = {
  ...LIMITS.rate,
  required: 'Enter an interest rate.',
  decimalComma: true,
  strip: /\s*%$/, // a pasted "10%" or "8.5 %"
  maxDecimals: { places: 2, error: 'Use at most 2 decimal places.' },
  outOfRange: `Interest rate must be between ${LIMITS.rate.min}% and ${LIMITS.rate.max}% per year.`,
}

function tenureRule(unit: TenureUnit): FieldRule {
  // Express the month limits in whichever unit is selected: 1-30 years / 1-360 months.
  const factor = MONTHS_PER_UNIT[unit]
  const min = Math.ceil(LIMITS.tenureMonths.min / factor)
  const max = Math.floor(LIMITS.tenureMonths.max / factor)
  return {
    min,
    max,
    required: 'Enter a tenure.',
    outOfRange: `Tenure must be between ${min} and ${max} ${unit}.`,
    notWhole: `Tenure must be a whole number of ${unit}.`,
  }
}

/**
 * The amount on its own, or null if it is not (yet) a valid amount. The UI uses
 * this for the echo under the field, which should not depend on the *other*
 * fields being valid.
 */
export function parseAmount(raw: string): number | null {
  const result = readField(raw, AMOUNT_RULE)
  return 'value' in result ? result.value : null
}

export function validate(raw: RawInputs): ValidationResult {
  const amount = readField(raw.amount, AMOUNT_RULE)
  const rate = readField(raw.rate, RATE_RULE)
  const tenure = readField(raw.tenure, tenureRule(raw.unit))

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
      months: tenure.value * MONTHS_PER_UNIT[raw.unit],
    },
  }
}
