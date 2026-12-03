# Loan EMI calculator

[![CI](https://github.com/pushpendra-devera/emi-calculator/actions/workflows/ci.yml/badge.svg)](https://github.com/pushpendra-devera/emi-calculator/actions/workflows/ci.yml)

A React + TypeScript component: enter a loan amount, annual interest rate and tenure, and see the monthly EMI, total interest and total payment as you type.

**Live demo:** https://emi-calculator-swart-seven.vercel.app · **Design notes:** [docs/DESIGN.md](docs/DESIGN.md)

## Run it

Needs Node 22.12+ (the floor comes from Vitest 5).

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # unit + component tests
npm run build   # type-check + production build
```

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
- **Input:** commas are accepted only in the amount, and only in a well-formed pattern (`10,00,000` or `1,000,000`). A comma in the rate or tenure is rejected rather than guessed at. Errors appear when you leave a field, not while you type.

## Tests

`npm test` covers the maths (reference loans, an amortisation simulation that must end at ₹0, edge cases), validation (every boundary, malformed input), the component (through labels and roles), property-based checks over random inputs, and accessibility (axe-core plus WCAG contrast computed from the stylesheet). Details are in the design notes.

## AI assistance

Implemented with AI assistance (Claude Code), then reviewed and tested by me.
