# Loan EMI calculator

[![CI](https://github.com/pushpendra-devera/emi-calculator/actions/workflows/ci.yml/badge.svg)](https://github.com/pushpendra-devera/emi-calculator/actions/workflows/ci.yml)

A React + TypeScript component: enter a loan amount, annual interest rate and tenure, and see the monthly EMI, total interest and total payment as you type.

**Live demo:** https://emi-calculator-swart-seven.vercel.app · **Design notes:** [docs/DESIGN.md](docs/DESIGN.md)

## Run it

Needs Node 22.12+ (the floor comes from Vitest 5).

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # unit + component tests (jsdom)
npm run e2e     # real-browser tests; builds the app first and drives Chrome
npm run build   # type-check + production build
```

`npm run e2e` uses the Chrome you already have installed. On a machine without one, run `npx playwright install chromium` first and set `CI=1`.

## Use it

```tsx
import { EmiCalculator } from './EmiCalculator'

<EmiCalculator />
<EmiCalculator initialValues={{ amount: '2500000', rate: '8.5', tenure: '20', unit: 'years' }} />
```

## How it works

`EMI = P·r·(1+r)^n / ((1+r)^n − 1)`, where `r` = annual % ÷ 12 ÷ 100 and `n` = months. Total interest = `EMI·n − P`. A 0% rate is handled separately (the formula is 0/0). The maths lives in `src/lib/emi.ts` and has no React in it.

## Assumptions

- **"Web component"** is read as a **React component** (the brief prefers React), not a Custom Element.
- **Limits** are my choice and live in one place, `LIMITS` in `src/lib/validate.ts`: amount ₹1,000 – ₹10 crore, rate 0 – 40% a year, tenure 1 – 30 years or 1 – 360 months (whole numbers).
- **Rounding:** calculated at full precision and rounded to the nearest rupee only for display, so `EMI × months` can differ from the shown total by a few rupees. Lenders round the EMI and adjust the last instalment; this does not.
- **Input:** commas are accepted in the amount only in a well-formed pattern (`10,00,000` or `1,000,000`) and are never silently dropped. In the rate a comma is a decimal comma (`8,5` is 8.5, since some phone keyboards offer nothing else); in the tenure it is rejected.
- **Errors** appear the first time you leave a field, and from then on follow your edits to it. Screen-reader users hear one short sentence ("Monthly EMI ₹21,247") once typing pauses, not the whole results card on every keystroke.
- **`initialValues`** is read once, when the component mounts (like `defaultValue`). To start over with different values, give the component a new `key`.

## Tests

`npm test` covers the maths (checked against an exact-arithmetic reference, plus edge cases), validation (every boundary, malformed and hostile input), the component (through labels and roles), property-based checks over random inputs, and accessibility (axe-core plus WCAG contrast computed from the stylesheet). `npm run e2e` adds a few real-browser checks that jsdom cannot make: no sideways overflow at 320 px, Reset working with a real mouse click, Enter not reloading the page, and visible focus rings. Details are in the design notes.

## AI assistance

Implemented with AI assistance (Claude Code), then reviewed and tested by me.
