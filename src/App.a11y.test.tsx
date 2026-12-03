import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { describe, expect, it } from 'vitest'
import App from './App'

/**
 * Runs axe-core and returns readable violations. jsdom does no layout, so axe
 * cannot compute colour contrast here; that is asserted separately, straight
 * from the stylesheet, in src/test/contrast.test.ts.
 */
async function violationsIn(container: HTMLElement): Promise<string[]> {
  const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  return results.violations.map(
    (v) => `${v.id}: ${v.help} -> ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  )
}

describe('accessibility (axe-core)', () => {
  it('the harness is live: it does flag an unlabelled input', async () => {
    const { container } = render(<input />)
    const violations = await violationsIn(container)
    expect(violations.join('\n')).toMatch(/^label:/m)
  })

  it('has no violations in the default state', async () => {
    const { container } = render(<App />)
    expect(await violationsIn(container)).toEqual([])
  })

  it('has no violations with every field in an error state', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)

    for (const [label, bad] of [
      ['Loan amount', '1,0,0,0'],
      ['Interest rate (per year)', '1,5,5'],
      ['Loan tenure', '2.5'],
    ] as const) {
      const input = screen.getByLabelText(label)
      await user.clear(input)
      await user.type(input, bad)
    }
    await user.tab() // leave the last field so all three errors are showing

    expect(screen.getAllByText(/./, { selector: '.emi-error' })).toHaveLength(3)
    expect(await violationsIn(container)).toEqual([])
  })

  it('has no violations at 0% interest and in months', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)

    const rate = screen.getByLabelText('Interest rate (per year)')
    await user.clear(rate)
    await user.type(rate, '0')
    await user.selectOptions(screen.getByLabelText('Tenure unit'), 'months')

    expect(await violationsIn(container)).toEqual([])
  })
})
