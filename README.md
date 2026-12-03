# Loan EMI calculator

A small, self-contained React component that works out the monthly EMI, total interest and total payment for a loan. Enter an amount, an annual interest rate and a tenure; the result updates as you type.

**Live demo:** https://emi-calculator-swart-seven.vercel.app

## Run it

Requires Node 22.12+ (developed on Node 24); the floor comes from the test runner, Vitest 5.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit + component tests
npm run build    # type-check + production build
npm run lint
```

## Use the component

```tsx
import { EmiCalculator } from './EmiCalculator'

<EmiCalculator />
<EmiCalculator initialValues={{ amount: '2500000', rate: '8.5', tenure: '20', unit: 'years' }} />
```

It has no global state and no dependencies beyond React. Styles are in `EmiCalculator.css` and scoped under `.emi`, with light and dark themes via `prefers-color-scheme`.

## How the EMI is calculated

Standard reducing-balance formula, where `r` is the monthly rate (`annual% / 12 / 100`) and `n` the number of months:

```
EMI            = P · r · (1 + r)^n / ((1 + r)^n − 1)
Total payment  = EMI · n
Total interest = Total payment − P
```

Implementation notes (`src/lib/emi.ts`):

- **0% interest** makes the formula `0/0`, so it is handled explicitly: the principal is split evenly and interest is `0`.
- The formula is evaluated in the equivalent form `P·r / (1 − (1+r)^−n)` using `Math.expm1`/`Math.log1p`, so results stay accurate for very small rates instead of losing precision to cancellation.
- Calculation uses full precision. Amounts are **rounded to the nearest rupee only for display**. So `EMI × months` can differ from the shown total by a few rupees. Real lenders round the EMI and adjust the final instalment; this tool shows the unrounded mathematical figure, the same as most online calculators.
- `calculateEmi` throws a `RangeError` on nonsensical input rather than ever returning `NaN`/`Infinity`. The UI validates first, so users never see that.

## Validation rules

All limits live in one place, `LIMITS` in `src/lib/validate.ts`.

| Field | Accepted | Notes |
|---|---|---|
| Loan amount | ₹1,000 – ₹10,00,00,000 (10 crore) | Grouped input such as `10,00,000` is fine. A formatted echo appears under the field to catch an extra zero. |
| Interest rate | 0% – 40% per year | Decimals allowed; 0% is allowed ("no-cost EMI"). |
| Tenure | 1 – 30 years, or 1 – 360 months | Whole numbers only. |

Numbers are parsed strictly: `1e5`, `0x10`, `Infinity` and `1.2.3` are rejected as "not a number" instead of being silently accepted by `Number()`.

## Behaviour decisions

- **Errors appear after you leave a field (blur)**, not on every keystroke, so you are never told "invalid" halfway through typing `1000000`. Until then, the result panel shows a neutral message instead of a stale or broken figure.
- **Switching the tenure unit does not convert the number.** `60` stays `60`, now meaning months instead of years. Silently converting is ambiguous (18 months is not a whole number of years), and the unit sits right beside the input. If the number is no longer valid in the new unit, the error shows immediately.
- **Inputs are text fields with a numeric keyboard hint** (`inputMode`), not `type="number"`. This avoids the scroll-wheel, `e`-key and locale quirks of number inputs.
- **Accessibility:** every input has a real `<label>`; errors are linked with `aria-describedby` and `aria-invalid`; the results panel is a labelled `aria-live="polite"` region; the principal/interest bar is decorative, with its numbers repeated as text.

## Project structure

```
src/
  lib/emi.ts            pure calculation, no React or formatting
  lib/validate.ts       parsing + validation, returns per-field messages
  lib/format.ts         INR formatting (Indian digit grouping)
  EmiCalculator.tsx     the component
  EmiCalculator.css
  *.test.ts(x)          tests, next to the code they cover
```

`lib/` has no React or DOM dependency, so the same calculation could be dropped into a React Native app unchanged.

## Testing

`npm test` runs 63 tests with Vitest and Testing Library:

- **Maths:** three reference loans checked against the plain textbook formula; a month-by-month amortisation simulation that confirms the balance reaches ~₹0 after the last instalment (an independent check that the closed form is right); 0%, near-0%, one-month and maximum-size loans.
- **Validation:** boundaries on both sides of every limit, bad formats, empty values, unit-dependent limits, several errors at once.
- **Component:** typing recalculates; errors are accessible and clear when fixed; no `NaN` ever reaches the screen; unit switching; reset.

To make sure the tests can actually fail, I temporarily broke the formula (off-by-one tenure; removed the 0% guard) and confirmed that tests failed in each case.

## What I'd do next

- Amortisation schedule (month-by-month principal/interest table).
- Last-instalment adjustment to match how lenders actually bill.
- Currency/locale as props, plus fractional-year tenures.
- Slider inputs and a Playwright smoke test.

## AI assistance

This was implemented with AI assistance (Claude Code) and then reviewed and tested by me. Design decisions above were chosen deliberately and are documented so they can be questioned.
