import { describe, expect, it } from 'vitest'
import css from '../EmiCalculator.css?raw'

/**
 * WCAG 2.x contrast, computed from the colours actually in EmiCalculator.css,
 * so changing a colour there that breaks a requirement fails this test.
 */

function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ]
  return (lighter + 0.05) / (darker + 0.05)
}

function customProperties(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/--emi-([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1]!, m[2]!]),
  )
}

const darkStart = css.indexOf('@media (prefers-color-scheme: dark)')
const light = customProperties(css.slice(0, darkStart))
const dark = { ...light, ...customProperties(css.slice(darkStart, css.indexOf('@media', darkStart + 1))) }

describe('contrast helper', () => {
  it('matches known WCAG values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2) // the classic "just fails AA"
  })
})

describe('stylesheet parsing', () => {
  it('finds every colour the checks below depend on, in both themes', () => {
    for (const theme of [light, dark]) {
      for (const name of [
        'bg',
        'surface',
        'text',
        'muted',
        'accent',
        'accent-soft',
        'error',
        'field-border',
        'bar-principal',
        'bar-interest',
      ]) {
        expect(theme, `--emi-${name}`).toHaveProperty(name)
      }
    }
    expect(darkStart).toBeGreaterThan(0)
    expect(dark.accent).not.toBe(light.accent) // the dark block really overrides
  })
})

describe.each([
  ['light', light],
  ['dark', dark],
])('%s theme', (_name, t) => {
  // [description, foreground, background, minimum ratio]
  const text = 4.5 // WCAG 1.4.3, normal text
  const graphic = 3 // WCAG 1.4.11, UI components and graphics
  const checks: [string, string, string, number][] = [
    ['body text on the card', 'text', 'surface', text],
    ['muted text on the card', 'muted', 'surface', text],
    ['muted text on the soft panel', 'muted', 'accent-soft', text],
    ['headline figure on the soft panel', 'accent', 'accent-soft', text],
    ['Reset button text on the card', 'accent', 'surface', text],
    ['error text on the card', 'error', 'surface', text],
    ['input outline against the input background', 'field-border', 'bg', graphic],
    ['input outline against the card', 'field-border', 'surface', graphic],
    ['invalid input outline against the input background', 'error', 'bg', graphic],
    ['principal segment against the card', 'bar-principal', 'surface', graphic],
    ['interest segment against the card', 'bar-interest', 'surface', graphic],
  ]

  it.each(checks)('%s', (_label, fg, bg, minimum) => {
    expect(contrast(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(minimum)
  })
})
