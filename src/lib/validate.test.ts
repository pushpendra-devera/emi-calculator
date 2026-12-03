import { describe, expect, it } from 'vitest'
import { validate } from './validate'
import type { RawInputs } from './validate'

const valid: RawInputs = { amount: '1000000', rate: '10', tenure: '5', unit: 'years' }
const withOverrides = (o: Partial<RawInputs>): RawInputs => ({ ...valid, ...o })

function errorsOf(raw: RawInputs) {
  const result = validate(raw)
  if (result.ok) throw new Error('expected validation to fail')
  return result.errors
}

describe('validate', () => {
  it('parses valid input and converts tenure to months', () => {
    expect(validate(valid)).toEqual({
      ok: true,
      value: { principal: 1_000_000, annualRatePercent: 10, months: 60 },
    })
  })

  it('keeps tenure as-is when the unit is months', () => {
    expect(validate(withOverrides({ tenure: '18', unit: 'months' }))).toMatchObject({
      ok: true,
      value: { months: 18 },
    })
  })

  describe('number parsing', () => {
    it.each(['10,00,000', '1,000,000', ' 1000000 ', '1000000.50'])('accepts "%s"', (amount) => {
      expect(validate(withOverrides({ amount })).ok).toBe(true)
    })

    it.each(['abc', '1e5', '0x10', '1.2.3', '--5', 'Infinity', 'USD 5000', '₹₹5', 'Rs Rs 5', '12 34 abc'])(
      'rejects "%s" as not a number',
      (amount) => {
        expect(errorsOf(withOverrides({ amount })).amount).toBe('Enter a valid number.')
      },
    )

    it('rejects empty and whitespace-only values as required', () => {
      const errors = errorsOf({ amount: '', rate: '   ', tenure: '', unit: 'years' })
      expect(errors).toEqual({
        amount: 'Enter a loan amount.',
        rate: 'Enter an interest rate.',
        tenure: 'Enter a tenure.',
      })
    })
  })

  describe('commas, spaces and grouping (a comma must never be silently dropped)', () => {
    const AMOUNT_VALUE = (amount: string) => {
      const result = validate(withOverrides({ amount }))
      return result.ok ? result.value.principal : null
    }

    it.each([
      ['10,00,000', 1_000_000], // Indian
      ['1,000,000', 1_000_000], // Western
      ['12,34,567', 1_234_567],
      ['1,000', 1000],
      ['10,00,00,000', 100_000_000],
      ['1,000.50', 1000.5],
      ['-1,000', null], // well-formed, but below the minimum
      ['10 00 000', 1_000_000], // spaces as separators
      ['10 00 000', 1_000_000], // non-breaking spaces, as copied from formatted text
    ])('amount "%s" is well-formed', (amount, expected) => {
      expect(AMOUNT_VALUE(amount)).toBe(expected)
    })

    it.each(['1,0,0,0', '1,00,0', '1,00', '100,00,000', '1,000,00,000', '1,,000', ',100', '1,000,', '1 5'])(
      'amount "%s" is rejected with a message about the commas, not misread',
      (amount) => {
        expect(errorsOf(withOverrides({ amount })).amount).toMatch(/^Check the commas/)
      },
    )

    it('does not call non-numeric text a comma problem', () => {
      expect(errorsOf(withOverrides({ amount: 'abc,def' })).amount).toBe('Enter a valid number.')
      expect(errorsOf(withOverrides({ amount: '12 34 abc' })).amount).toBe('Enter a valid number.')
    })

    // A comma in the rate is a decimal comma (some phone keyboards only offer one),
    // never a thousands separator: "1,5" is 1.5, and must never be read as 15.
    it.each([
      ['1,5', 1.5],
      ['8,5', 8.5],
      ['0,5', 0.5],
      ['12,25', 12.25],
      ['8,5%', 8.5],
      ['8,50', 8.5],
    ])('rate "%s" is read as a decimal comma: %d', (rate, expected) => {
      const result = validate(withOverrides({ rate }))
      expect(result.ok && result.value.annualRatePercent).toBe(expected)
    })

    it.each(['1,000', '8,125', '1,5,5', '-1,5', ',5', '5,', '1,,5'])(
      'rate "%s" is not a decimal comma and is rejected',
      (rate) => {
        expect(errorsOf(withOverrides({ rate })).rate).toBe('Enter a valid number.')
      },
    )

    it('an amount is never read as a decimal comma', () => {
      expect(errorsOf(withOverrides({ amount: '1,5' })).amount).toMatch(/^Check the commas/)
    })

    it.each(['1,2', '1 2', '1,200'])(
      'tenure "%s" is rejected: separators are not valid in a tenure',
      (tenure) => {
        expect(errorsOf(withOverrides({ tenure })).tenure).toBe('Enter a valid number.')
      },
    )

    it('rate with an inner space is rejected, not merged into one number', () => {
      expect(errorsOf(withOverrides({ rate: '1 0' })).rate).toBe('Enter a valid number.')
    })

    it.each(['000,001,000', '0,500', '01,000', '00,000,100', '0,0,0'])(
      'amount "%s": a leading zero in the first group is rejected (was read as a number)',
      (amount) => {
        expect(errorsOf(withOverrides({ amount })).amount).toMatch(/^Check the commas/)
      },
    )

    it.each(['1000 50', '1 ,000', '10 0,000', '1 5'])(
      'amount "%s": a stray space gets the separators message, not "valid number"',
      (amount) => {
        expect(errorsOf(withOverrides({ amount })).amount).toMatch(/^Check the commas and spaces/)
      },
    )

    it('amount "1.000.000" (dots as thousands separators) says to use commas', () => {
      expect(errorsOf(withOverrides({ amount: '1.000.000' })).amount).toBe(
        'Use commas, not dots, to group digits: for example 1,000,000.',
      )
      // ...but a plain decimal is untouched by that hint.
      expect(validate(withOverrides({ amount: '1000.50' })).ok).toBe(true)
    })
  })

  describe('invisible characters and negative zero', () => {
    const ok = (o: Partial<RawInputs>) => {
      const r = validate(withOverrides(o))
      return r.ok ? r.value : null
    }

    it.each([
      ['zero-width space', '1​000'],
      ['zero-width joiner', '1‍000'],
      ['left-to-right mark', '‎1000'],
      ['right-to-left mark', '1000‏'],
      ['byte-order mark', '﻿1000'],
      ['bidi isolate', '⁦1000⁩'],
    ])('amount with a %s is read as 1000', (_name, amount) => {
      expect(ok({ amount })?.principal).toBe(1000)
    })

    it('an invisible character inside the rate is ignored too', () => {
      expect(ok({ rate: '1‎0' })?.annualRatePercent).toBe(10)
    })

    it.each(['-0', '-0.00', '-.0'])('rate "%s" is rejected as negative, not accepted as 0%%', (rate) => {
      expect(errorsOf(withOverrides({ rate })).rate).toMatch(/^Interest rate must be between/)
    })

    it('tenure "-0" is rejected', () => {
      expect(errorsOf(withOverrides({ tenure: '-0' })).tenure).toMatch(/^Tenure must be between/)
    })

    it('a plain "0" rate is still fine', () => {
      expect(ok({ rate: '0' })?.annualRatePercent).toBe(0)
      expect(ok({ rate: '0.00' })?.annualRatePercent).toBe(0)
    })
  })

  describe('whole-number tenure is judged from the digits, not the parsed double', () => {
    it.each([
      ['0.9999999999999999999', 'years'], // parses to exactly 1
      ['30.0000000000000001', 'years'], // parses to exactly 30
      ['360.00000000000001', 'months'], // parses to exactly 360
      ['5.0000000000000001', 'years'],
    ] as const)('tenure "%s" %s is rejected as fractional', (tenure, unit) => {
      expect(errorsOf(withOverrides({ tenure, unit })).tenure).toMatch(/^Tenure must be a whole number/)
    })

    it.each(['5.0', '5.', '5.000', '30.0000'])(
      'tenure "%s" (only zeros after the point) is accepted',
      (tenure) => {
        expect(validate(withOverrides({ tenure })).ok).toBe(true)
      },
    )
  })

  describe('long input does not freeze the page', () => {
    // The old number pattern was quadratic: 100,000 digits then a letter took ~14 s.
    // The limit is generous (the fixed code takes about a millisecond) so a slow
    // CI machine cannot flake it, yet it still fails by orders of magnitude if the
    // backtracking comes back.
    const budgetMs = 250
    const time = (raw: Partial<RawInputs>) => {
      const start = performance.now()
      validate(withOverrides(raw))
      return performance.now() - start
    }

    it.each([
      ['plain digits then a letter', '1'.repeat(100_000) + 'x'],
      ['digits with a decimal point then a letter', '1'.repeat(50_000) + '.' + '1'.repeat(50_000) + 'x'],
      ['Indian groups then a letter', '1' + ',00'.repeat(50_000) + 'x'],
      ['Western groups then a letter', '1' + ',000'.repeat(40_000) + 'x'],
      ['many separators', ', '.repeat(60_000)],
      ['many minus signs', '-'.repeat(100_000)],
    ])('amount: %s', (_name, amount) => {
      expect(time({ amount })).toBeLessThan(budgetMs)
    })

    it('rate and tenure: a long digit run then a letter', () => {
      const long = '1'.repeat(100_000) + 'x'
      expect(time({ rate: long })).toBeLessThan(budgetMs)
      expect(time({ tenure: long })).toBeLessThan(budgetMs)
    })
  })

  describe('pasted symbols', () => {
    const principalOf = (amount: string) => {
      const result = validate(withOverrides({ amount }))
      return result.ok ? result.value.principal : null
    }
    const rateOf = (rate: string) => {
      const result = validate(withOverrides({ rate }))
      return result.ok ? result.value.annualRatePercent : null
    }

    it.each([
      ['₹10,00,000', 1_000_000],
      ['₹ 10,00,000', 1_000_000],
      ['Rs 5000', 5000],
      ['Rs. 5,000', 5000],
      ['rs5000', 5000],
      ['INR 5000', 5000],
      ['inr 1,000,000', 1_000_000],
    ])('amount "%s" has its currency prefix ignored', (amount, expected) => {
      expect(principalOf(amount)).toBe(expected)
    })

    it.each([
      ['10%', 10],
      ['8.5 %', 8.5],
      [' 12% ', 12],
    ])('rate "%s" has its percent sign ignored', (rate, expected) => {
      expect(rateOf(rate)).toBe(expected)
    })

    it('a symbol on its own counts as empty, not as a bad number', () => {
      expect(errorsOf(withOverrides({ amount: '₹' })).amount).toBe('Enter a loan amount.')
      expect(errorsOf(withOverrides({ amount: 'Rs.' })).amount).toBe('Enter a loan amount.')
      expect(errorsOf(withOverrides({ rate: '%' })).rate).toBe('Enter an interest rate.')
    })

    it('does not strip symbols from the wrong field or the wrong end', () => {
      expect(errorsOf(withOverrides({ rate: '₹10' })).rate).toBe('Enter a valid number.')
      expect(errorsOf(withOverrides({ rate: '%10' })).rate).toBe('Enter a valid number.')
      expect(errorsOf(withOverrides({ amount: '5000%' })).amount).toBe('Enter a valid number.')
      expect(errorsOf(withOverrides({ tenure: '5%' })).tenure).toBe('Enter a valid number.')
    })

    it('still enforces the range after stripping', () => {
      expect(errorsOf(withOverrides({ amount: '₹500' })).amount).toMatch(/^Loan amount must be between/)
      expect(errorsOf(withOverrides({ rate: '50%' })).rate).toMatch(/^Interest rate must be between/)
    })
  })

  describe('decimal places', () => {
    it('amount allows paise but no more', () => {
      expect(validate(withOverrides({ amount: '1000.5' })).ok).toBe(true)
      expect(validate(withOverrides({ amount: '1000.55' })).ok).toBe(true)
      expect(errorsOf(withOverrides({ amount: '1000.555' })).amount).toBe(
        'Use at most 2 decimal places (paise).',
      )
    })

    it('rate allows two decimals but no more', () => {
      expect(validate(withOverrides({ rate: '8.25' })).ok).toBe(true)
      expect(errorsOf(withOverrides({ rate: '8.255' })).rate).toBe('Use at most 2 decimal places.')
    })

    it('trailing zeros do not count as extra precision', () => {
      expect(validate(withOverrides({ amount: '1000.500' })).ok).toBe(true)
      expect(validate(withOverrides({ rate: '8.250' })).ok).toBe(true)
      expect(validate(withOverrides({ amount: '1000.000' })).ok).toBe(true)
    })
  })

  describe('amount', () => {
    it('accepts both boundaries', () => {
      expect(validate(withOverrides({ amount: '1000' })).ok).toBe(true)
      expect(validate(withOverrides({ amount: '100000000' })).ok).toBe(true)
    })

    it.each(['999', '100000001', '0', '-5000', '9'.repeat(400)])('rejects "%s"', (amount) => {
      expect(errorsOf(withOverrides({ amount })).amount).toMatch(/^Loan amount must be between/)
    })
  })

  describe('rate', () => {
    it('accepts 0 and 40 (boundaries) and fractions', () => {
      for (const rate of ['0', '40', '8.75', '.5']) {
        expect(validate(withOverrides({ rate })).ok).toBe(true)
      }
    })

    it.each(['-0.1', '40.01', '100'])('rejects "%s"', (rate) => {
      expect(errorsOf(withOverrides({ rate })).rate).toMatch(/^Interest rate must be between/)
    })
  })

  describe('tenure', () => {
    it('limits are 1-30 for years', () => {
      expect(validate(withOverrides({ tenure: '1' })).ok).toBe(true)
      expect(validate(withOverrides({ tenure: '30' })).ok).toBe(true)
      expect(errorsOf(withOverrides({ tenure: '0' })).tenure).toBe('Tenure must be between 1 and 30 years.')
      expect(errorsOf(withOverrides({ tenure: '31' })).tenure).toBe('Tenure must be between 1 and 30 years.')
    })

    it('limits are 1-360 for months', () => {
      const months = (tenure: string) => withOverrides({ tenure, unit: 'months' })
      expect(validate(months('1')).ok).toBe(true)
      expect(validate(months('360')).ok).toBe(true)
      expect(errorsOf(months('361')).tenure).toBe('Tenure must be between 1 and 360 months.')
    })

    it('rejects fractions in either unit', () => {
      expect(errorsOf(withOverrides({ tenure: '2.5' })).tenure).toBe(
        'Tenure must be a whole number of years.',
      )
      expect(errorsOf(withOverrides({ tenure: '6.5', unit: 'months' })).tenure).toBe(
        'Tenure must be a whole number of months.',
      )
    })

    it('the same number can be valid in one unit and invalid in the other', () => {
      expect(validate(withOverrides({ tenure: '60', unit: 'months' })).ok).toBe(true)
      expect(validate(withOverrides({ tenure: '60', unit: 'years' })).ok).toBe(false)
    })
  })

  it('reports every invalid field at once, not just the first', () => {
    const errors = errorsOf({ amount: '5', rate: '99', tenure: 'x', unit: 'years' })
    expect(Object.keys(errors).sort()).toEqual(['amount', 'rate', 'tenure'])
  })
})
