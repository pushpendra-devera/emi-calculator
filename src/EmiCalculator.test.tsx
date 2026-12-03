import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { EmiCalculator } from './EmiCalculator'

const amount = () => screen.getByLabelText('Loan amount')
const rate = () => screen.getByLabelText('Interest rate (per year)')
const tenure = () => screen.getByLabelText('Loan tenure')
const unit = () => screen.getByLabelText('Tenure unit')

/** The value shown next to a label in the results, e.g. "Total interest". */
const breakdown = (term: string) => screen.getByText(term).nextElementSibling
const headlineEmi = () => screen.getByText('Monthly EMI').nextElementSibling

async function replace(input: HTMLElement, text: string) {
  const user = userEvent.setup()
  await user.clear(input)
  if (text) await user.type(input, text)
}

describe('<EmiCalculator />', () => {
  it('shows a result straight away using sensible defaults', () => {
    render(<EmiCalculator />)

    expect(amount()).toHaveValue('1000000')
    expect(rate()).toHaveValue('10')
    expect(tenure()).toHaveValue('5')
    expect(unit()).toHaveValue('years')

    expect(headlineEmi()).toHaveTextContent('₹21,247')
    expect(breakdown('Principal amount')).toHaveTextContent('₹10,00,000')
    expect(breakdown('Total interest')).toHaveTextContent('₹2,74,823')
    expect(breakdown('Total payment')).toHaveTextContent('₹12,74,823')

    // The legend carries the split as text (the bar itself is decorative).
    expect(screen.getByText('Principal 78%')).toBeInTheDocument()
    expect(screen.getByText('Interest 22%')).toBeInTheDocument()
  })

  it('recalculates as the user types', async () => {
    render(<EmiCalculator />)

    await replace(amount(), '5000000')
    await replace(rate(), '8.5')
    await replace(tenure(), '20')

    expect(headlineEmi()).toHaveTextContent('₹43,391')
    expect(breakdown('Total interest')).toHaveTextContent('₹54,13,879')
  })

  it('accepts Indian-style grouped input', async () => {
    render(<EmiCalculator />)
    await replace(amount(), '5,00,000')
    expect(headlineEmi()).toHaveTextContent('₹10,624')
  })

  it('accepts a pasted rupee amount and percent sign', async () => {
    render(<EmiCalculator />)
    await replace(amount(), '₹5,00,000')
    await replace(rate(), '10%')
    expect(headlineEmi()).toHaveTextContent('₹10,624')
    expect(amount()).toBeValid()
    expect(rate()).toBeValid()
  })

  it('echoes the amount exactly, paise included, instead of rounding it', async () => {
    render(<EmiCalculator />)
    await replace(amount(), '1000000.5')

    expect(amount()).toHaveAccessibleDescription('₹10,00,000.50')
    expect(breakdown('Principal amount')).toHaveTextContent('₹10,00,000.50')
  })

  describe('layout stability (a shifting form drops clicks and jumps under the cursor)', () => {
    it('the amount echo depends on the amount alone: clearing the rate does not hide it', async () => {
      render(<EmiCalculator />)
      expect(amount()).toHaveAccessibleDescription('₹10,00,000')

      await replace(rate(), '')

      expect(screen.getByText('Enter valid loan details to see your EMI.')).toBeInTheDocument()
      expect(amount()).toHaveAccessibleDescription('₹10,00,000')
    })

    it('the echo goes away only when the amount itself is not a valid amount', async () => {
      render(<EmiCalculator />)
      await replace(amount(), '5')
      expect(amount()).not.toHaveAccessibleDescription(expect.stringContaining('₹'))
    })

    it('every field keeps a message slot, so a hint or error appearing adds no height', () => {
      const { container } = render(<EmiCalculator />)
      expect(container.querySelectorAll('.emi-field .emi-message')).toHaveLength(3)
    })

    it('Reset does not take focus on mouse down, so the field it would blur keeps its layout', () => {
      render(<EmiCalculator />)
      const reset = screen.getByRole('button', { name: 'Reset' })
      // fireEvent returns false when the event's default action was prevented.
      expect(fireEvent.mouseDown(reset)).toBe(false)
    })

    it('Reset still works with a click, and from the keyboard', async () => {
      const user = userEvent.setup()
      render(<EmiCalculator />)
      await replace(tenure(), '99999')

      await user.click(screen.getByRole('button', { name: 'Reset' }))
      expect(tenure()).toHaveValue('5')

      await replace(tenure(), '99999')
      screen.getByRole('button', { name: 'Reset' }).focus()
      await user.keyboard('{Enter}')
      expect(tenure()).toHaveValue('5')
    })
  })

  it('caps the length of what can be typed or pasted into a field', () => {
    render(<EmiCalculator />)
    for (const input of [amount(), rate(), tenure()]) expect(input).toHaveAttribute('maxlength', '64')
  })

  it('treats 0% interest as an even split with no interest', async () => {
    render(<EmiCalculator initialValues={{ amount: '120000', rate: '0', tenure: '12', unit: 'months' }} />)

    expect(headlineEmi()).toHaveTextContent('₹10,000')
    expect(breakdown('Total interest')).toHaveTextContent('₹0')
    expect(screen.getByText('Principal 100%')).toBeInTheDocument()
    expect(screen.getByText('Interest 0%')).toBeInTheDocument()
  })

  describe('validation', () => {
    it('does not show an error while the user is still typing in the field', async () => {
      render(<EmiCalculator />)
      await replace(amount(), '')

      expect(screen.queryByText('Enter a loan amount.')).not.toBeInTheDocument()
      // ...but there is no misleading stale result either.
      expect(screen.getByText('Enter valid loan details to see your EMI.')).toBeInTheDocument()
    })

    it('shows an accessible error after leaving an invalid field, and no result', async () => {
      const user = userEvent.setup()
      render(<EmiCalculator />)

      await replace(amount(), '')
      await user.tab()

      expect(screen.getByText('Enter a loan amount.')).toBeInTheDocument()
      expect(amount()).toBeInvalid()
      expect(amount()).toHaveAccessibleDescription('Enter a loan amount.')
      expect(screen.queryByText('Monthly EMI')).not.toBeInTheDocument()
      expect(screen.queryByText(/NaN|Infinity/)).not.toBeInTheDocument()
    })

    it('clears the error and brings the result back once the value is fixed', async () => {
      const user = userEvent.setup()
      render(<EmiCalculator />)

      await replace(rate(), '99')
      await user.tab()
      expect(screen.getByText('Interest rate must be between 0% and 40% per year.')).toBeInTheDocument()

      await replace(rate(), '9')
      expect(screen.queryByText(/Interest rate must be/)).not.toBeInTheDocument()
      expect(rate()).toBeValid()
      expect(headlineEmi()).toBeInTheDocument()
    })

    it.each([
      ['amount', 'abc', 'Enter a valid number.'],
      ['amount', '500', 'Loan amount must be between ₹1,000 and ₹10,00,00,000.'],
      ['rate', '-1', 'Interest rate must be between 0% and 40% per year.'],
      ['tenure', '2.5', 'Tenure must be a whole number of years.'],
      ['tenure', '31', 'Tenure must be between 1 and 30 years.'],
    ] as const)('flags %s = "%s"', async (field, input, message) => {
      const user = userEvent.setup()
      render(<EmiCalculator />)
      const target = { amount, rate, tenure }[field]()

      await replace(target, input)
      await user.tab()

      expect(screen.getByText(message)).toBeInTheDocument()
      expect(target).toBeInvalid()
    })

    it('reports several problems at once', async () => {
      const user = userEvent.setup()
      render(<EmiCalculator initialValues={{ amount: '', rate: '', tenure: '' }} />)

      await user.click(amount())
      await user.tab() // leave amount
      await user.tab() // leave rate
      await user.tab() // leave tenure

      expect(screen.getByText('Enter a loan amount.')).toBeInTheDocument()
      expect(screen.getByText('Enter an interest rate.')).toBeInTheDocument()
      expect(screen.getByText('Enter a tenure.')).toBeInTheDocument()
    })
  })

  describe('tenure unit', () => {
    it('reinterprets the same number in months and gives the same EMI as years', async () => {
      const user = userEvent.setup()
      render(<EmiCalculator />)

      await replace(tenure(), '60')
      await user.tab()
      expect(screen.getByText('Tenure must be between 1 and 30 years.')).toBeInTheDocument()

      await user.selectOptions(unit(), 'months')

      expect(screen.queryByText(/Tenure must be/)).not.toBeInTheDocument()
      expect(headlineEmi()).toHaveTextContent('₹21,247') // 60 months == the default 5 years
    })

    it('flags a tenure that becomes invalid after switching unit, without waiting for blur', async () => {
      const user = userEvent.setup()
      render(<EmiCalculator initialValues={{ tenure: '60', unit: 'months' }} />)
      expect(headlineEmi()).toBeInTheDocument()

      await user.selectOptions(unit(), 'years')

      expect(screen.getByText('Tenure must be between 1 and 30 years.')).toBeInTheDocument()
      expect(tenure()).toBeInvalid()
    })
  })

  describe('reset', () => {
    it('restores the starting values and hides errors', async () => {
      const user = userEvent.setup()
      render(<EmiCalculator />)

      await replace(amount(), '5')
      await user.tab()
      expect(screen.getByText(/Loan amount must be between/)).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Reset' }))

      expect(amount()).toHaveValue('1000000')
      expect(screen.queryByText(/Loan amount must be between/)).not.toBeInTheDocument()
      expect(headlineEmi()).toHaveTextContent('₹21,247')
    })
  })

  describe('initialValues', () => {
    it('falls back to the default for any field that is undefined or null (used to crash)', () => {
      render(<EmiCalculator initialValues={{ amount: undefined, rate: null as never, tenure: '7' }} />)

      expect(amount()).toHaveValue('1000000')
      expect(rate()).toHaveValue('10')
      expect(tenure()).toHaveValue('7')
      expect(headlineEmi()).toBeInTheDocument()
    })

    it('does not touch the defaults when no props are given, or an empty object', () => {
      render(<EmiCalculator initialValues={{}} />)
      expect(amount()).toHaveValue('1000000')
      expect(unit()).toHaveValue('years')
    })

    it('coerces numbers from plain-JS callers instead of crashing', () => {
      render(<EmiCalculator initialValues={{ amount: 500000 as unknown as string }} />)
      expect(amount()).toHaveValue('500000')
      expect(headlineEmi()).toHaveTextContent('₹10,624')
    })

    it('ignores an unknown unit rather than producing NaN', () => {
      render(<EmiCalculator initialValues={{ unit: 'weeks' as never }} />)
      expect(unit()).toHaveValue('years')
      expect(screen.queryByText(/NaN/)).not.toBeInTheDocument()
      expect(headlineEmi()).toHaveTextContent('₹21,247')
    })

    it('Reset returns to the cleaned starting values', async () => {
      const user = userEvent.setup()
      render(<EmiCalculator initialValues={{ amount: undefined, rate: '8' }} />)

      await replace(rate(), '12')
      await user.click(screen.getByRole('button', { name: 'Reset' }))

      expect(rate()).toHaveValue('8')
      expect(amount()).toHaveValue('1000000')
    })
  })

  it('exposes the results as a labelled live region', () => {
    render(<EmiCalculator />)
    const region = screen.getByRole('region', { name: 'Your EMI' })
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(within(region).getByText('Monthly EMI')).toBeInTheDocument()
  })
})
