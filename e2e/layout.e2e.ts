import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const amount = (page: Page) => page.getByLabel('Loan amount')
const rate = (page: Page) => page.getByLabel('Interest rate (per year)')
const tenure = (page: Page) => page.getByLabel('Loan tenure')
const reset = (page: Page) => page.getByRole('button', { name: 'Reset' })

test.describe('no sideways overflow on small phones (WCAG 1.4.10, reflow)', () => {
  for (const width of [320, 340, 360]) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`${width}px wide, ${colorScheme}, with the largest loan entered`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 })
        await page.emulateMedia({ colorScheme })
        await page.goto('/')
        await amount(page).fill('10,00,00,000')

        const overflow = await page.evaluate(() => {
          const root = document.documentElement
          let worstBeyondCard = -Infinity
          for (const card of document.querySelectorAll('.emi-form, .emi-results')) {
            const box = card.getBoundingClientRect()
            const style = getComputedStyle(card)
            const innerRight = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
            for (const child of card.querySelectorAll(
              '.emi-control, .emi-headline, .emi-row, .emi-split, .emi-legend',
            )) {
              worstBeyondCard = Math.max(worstBeyondCard, child.getBoundingClientRect().right - innerRight)
            }
          }
          return { page: root.scrollWidth - root.clientWidth, worstBeyondCard }
        })

        // The page must not scroll sideways...
        expect(overflow.page).toBeLessThanOrEqual(0)
        // ...and nothing may stick out of the padding of the card that holds it
        // (the controls used to cross the card's edge by 75px at this width).
        expect(overflow.worstBeyondCard).toBeLessThanOrEqual(0.5)
      })
    }
  }
})

test.describe('Reset works with a real mouse click while another field holds an invalid value', () => {
  // The bug: pressing the mouse on Reset blurred the field being edited, its error
  // appeared and pushed Reset down 27px, and the mouse-up landed off the button,
  // so no click happened. jsdom cannot reproduce this; it needs real layout.
  const cases = [
    { field: 'tenure', locate: tenure, bad: '99999' },
    { field: 'rate', locate: rate, bad: '99999' },
    { field: 'amount', locate: amount, bad: '5' },
  ] as const

  for (const { field, locate, bad } of cases) {
    for (const where of ['centre', 'top edge', 'bottom edge'] as const) {
      test(`${field} invalid and still focused, click on the ${where}`, async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 800 })
        await page.goto('/')

        await locate(page).fill(bad) // fill() focuses the field and types, leaving focus in it
        const box = (await reset(page).boundingBox())!
        const position =
          where === 'centre' ? undefined : { x: box.width / 2, y: where === 'top edge' ? 2 : box.height - 2 }

        await reset(page).click(position ? { position } : {})

        await expect(locate(page)).not.toHaveValue(bad)
        await expect(page.locator('.emi-error')).toHaveCount(0)
      })
    }
  }
})

test('pressing Enter in a field does not submit the form or reload the page', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    document.body.dataset['marker'] = 'still here' // a reload would wipe this
  })

  await amount(page).press('Enter')
  await rate(page).press('Enter')
  await tenure(page).press('Enter')

  expect(await page.evaluate(() => document.body.dataset['marker'])).toBe('still here')
  expect(page.url()).not.toContain('?')
})

test('every control, in tab order, shows a visible focus ring', async ({ page }) => {
  await page.goto('/')
  const expectedOrder = ['Loan amount', 'Interest rate (per year)', 'Loan tenure', 'Tenure unit', 'Reset']

  await amount(page).focus()
  for (const [index, expectedName] of expectedOrder.entries()) {
    if (index > 0) await page.keyboard.press('Tab')

    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLInputElement | HTMLSelectElement | HTMLButtonElement
      // A text input draws its ring on the surrounding control, not on itself.
      const ringed = element.matches('input') ? (element.closest('.emi-control') as HTMLElement) : element
      const style = getComputedStyle(ringed)
      return {
        name:
          element.getAttribute('aria-label') ??
          element.labels?.[0]?.textContent ??
          element.textContent?.trim() ??
          '',
        outlineStyle: style.outlineStyle,
        outlineWidth: parseFloat(style.outlineWidth),
      }
    })

    expect(focused.name).toBe(expectedName)
    expect(focused.outlineStyle).not.toBe('none')
    expect(focused.outlineWidth).toBeGreaterThanOrEqual(2) // WCAG 2.4.7 and 2.4.13
  }
})
