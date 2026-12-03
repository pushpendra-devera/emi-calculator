# Design notes

The short README covers running and using the component. This file explains _why_ it is built the way it is.

## Shape of the code

Data flows one way through three layers. Only the last one knows about React.

```
what the user typed (strings)
   → validate()        parse + range-check        → errors, or clean numbers
   → calculateEmi()    the maths                  → emi, totalPayment, totalInterest
   → formatCurrency()  + the component            → what is on screen
```

The component stores only two things: the raw text in each field, and which fields the user has left. Results and errors are derived from the text on every render, so there is no second copy of state that can go stale.

```
src/
  lib/emi.ts            pure calculation: no React, no DOM, no formatting
  lib/validate.ts       strict parsing + validation, one message per field
  lib/format.ts         INR formatting (Indian digit grouping)
  EmiCalculator.tsx     the component
  EmiCalculator.css     styles, scoped under .emi; light and dark themes
```

`lib/` has no React or DOM dependency, so the same calculation could be reused unchanged in a React Native app.

## The maths (`src/lib/emi.ts`)

Each month the balance grows by interest and then one instalment `E` is paid:

```
B(k) = B(k-1)·(1 + r) − E,    B(0) = P,    and we need B(n) = 0
```

Solving for `E`:

```
E = P·r·(1+r)^n / ((1+r)^n − 1)  =  P·r / (1 − (1+r)^−n)
```

where `r` is the monthly rate (annual % ÷ 12 ÷ 100) and `n` the number of months.

- **Evaluated as `P·r / −expm1(−n·log1p(r))`.** `log1p` and `expm1` stay accurate for very small `r`, where `(1+r)^n − 1` would lose most of its digits to cancellation.
- **0% is a special case** (the formula is 0/0): the principal is split evenly and interest is exactly 0.
- **Nonsense in, `RangeError` out.** The function never returns `NaN` or `Infinity`. The UI validates first, so users do not see this; it is a backstop for other callers.
- **Full precision throughout; rounding happens only for display.** So `EMI × months` can differ from the shown total by a few rupees. Real lenders round the EMI and adjust the last instalment; this tool shows the unrounded mathematical figure, like most online calculators.

## Validation (`src/lib/validate.ts`)

All limits live in `LIMITS`. They are my assumptions, not requirements from the brief.

| Field         | Accepted                          | Notes                                                                                                                                                                                                  |
| ------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Loan amount   | ₹1,000 – ₹10,00,00,000 (10 crore) | Commas allowed in well-formed grouping only. A pasted `₹`, `Rs`, `Rs.` or `INR` prefix is ignored. Up to 2 decimals (paise). An exact echo under the field (paise included) helps catch an extra zero. |
| Interest rate | 0% – 40% per year                 | Up to 2 decimals. A pasted `%` is ignored. 0% is allowed ("no-cost EMI").                                                                                                                              |
| Tenure        | 1 – 30 years, or 1 – 360 months   | Whole numbers only. Limits follow the selected unit.                                                                                                                                                   |

**Parsing is strict.** `Number()` would accept `1e5`, `0x10` and an empty string (as 0), so a regex decides what counts as a number first.

**A comma is never silently dropped.** An earlier version stripped every comma and space from every field, which turned a rate of `1,5` into 15%, a tenure of `1,2` into 12 years, and an amount of `1,0,0,0` into ₹1,000. Now:

- _Amount:_ commas (and spaces, including non-breaking ones copied from formatted text) are accepted only in Western (`1,000,000`) or Indian (`10,00,000`) grouping. Anything else gets "Check the commas…".
- _Rate:_ a comma is almost certainly a decimal comma, so `8,5` gets "Use a decimal point…" instead of being read as 85.
- _Tenure:_ separators are rejected outright.

**Every invalid field is reported at once**, not just the first.

## Behaviour decisions

- **Errors appear when you leave a field**, not on every keystroke, so you are never told "invalid" halfway through typing `1000000`. Meanwhile the result panel shows a neutral message instead of a stale or broken figure. Changing the tenure unit also marks tenure as touched, because the same number can be valid in one unit and not the other.
- **Switching the tenure unit does not convert the number.** `60` stays `60`, now meaning months instead of years. Converting is ambiguous (18 months is not a whole number of years) and the unit sits right beside the input.
- **Text inputs with a numeric keyboard hint** (`inputMode`), not `type="number"`, to avoid the scroll-wheel, `e`-key and locale quirks of number inputs.
- **`initialValues` is defensive.** Missing, `undefined` or `null` fields fall back to defaults, numbers are coerced to strings, and an unknown unit is ignored.

## Accessibility

- Every input has a real `<label>`. Errors and hints are linked with `aria-describedby`, and `aria-invalid` is set on bad fields.
- Results sit in a labelled `aria-live="polite"` region.
- The principal/interest bar is decorative (`aria-hidden`); the legend repeats the same numbers as text and carries the colour key.
- **Contrast** was computed against WCAG 2.x for both themes: all text is at least 6:1; input outlines are at least 3.4:1 (needs 3:1); chart colours are at least 3.8:1 against the card.

## Testing

`npm test` runs Vitest with Testing Library.

- **Maths:** reference loans checked against the plain textbook formula; a month-by-month amortisation simulation that must end at ~₹0 (an independent check that the closed form is right); and 0%, near-0%, one-month and maximum-size loans.
- **Validation:** both sides of every boundary, malformed numbers, empty values, unit-dependent limits, every comma and grouping case above.
- **Component:** typing recalculates; errors are accessible and clear once fixed; `NaN` never reaches the screen; unit switching; reset; defensive `initialValues`.
- **Properties (fast-check):** instead of hand-picked loans, laws that must hold for _any_ valid loan over hundreds of random ones: the amortisation balance ends at ~0; a higher rate never lowers the EMI; a longer tenure never raises it; doubling the principal doubles every figure. For the validator: it never throws on arbitrary text; whatever it accepts is in range and the calculator can handle; its verdict matches an independently written range check around every limit; and it parses whatever `Intl` prints for Indian and Western grouping. Inputs are random per run (fast-check prints the seed on failure so a failure can be replayed).
- **Accessibility:** axe-core runs against the whole app in several states (default, every field in error, 0% in months). jsdom has no layout, so colour contrast is checked separately by `src/test/contrast.test.ts`, which reads the colours straight out of the stylesheet and asserts the WCAG ratios for both themes.

To confirm the tests can fail, I broke the code on purpose and checked that the right tests failed: an off-by-one tenure, no 0% guard, the old comma-stripping `validate`, the old `initialValues` merge, a pale input border, a label detached from its input, an out-of-range overshoot and a dropped Indian grouping. One mutation initially survived (an out-of-range overshoot), which exposed that random strings rarely land just past a limit; the boundary check above was added as a result.

## Tooling

- **TypeScript** with every strict flag on (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noImplicitOverride`).
- **oxlint** with the React, TypeScript and `jsx-a11y` rule sets, run with `--deny-warnings` so a warning fails the build rather than piling up.
- **Prettier** (`npm run format`, checked by `npm run format:check`), plus `.editorconfig` and `.gitattributes` (LF everywhere).
- **CI** (GitHub Actions) runs the format check, lint, tests and the production build on Node 22 and 24.

## Deployment (`vercel.json`)

Hosted on Vercel as a static site. `vercel.json` adds, on top of Vercel's defaults:

- **A strict Content-Security-Policy** (`default-src 'self'`, no inline script or style, no framing), plus `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy`. The app makes no network requests and loads nothing from other origins, so nothing needs loosening. React sets the bar widths through the CSSOM, which the policy permits.
- **Long-term caching for `/assets/*`** (`immutable`, one year). Those files are content-hashed by Vite, so a new build gets new URLs. The HTML itself stays revalidated.

These apply only on Vercel, not under `npm run dev`. I checked them locally against the production build: the app renders and updates normally under the policy, and an injected inline script and inline style attribute are both blocked.

## Known limitations and next steps

- The limits are assumptions, not requirements.
- Not tested with a real screen reader. There is no browser-level (Playwright) test.
- Only a leading currency symbol and a trailing `%` are cleaned up. Words such as "10 lakh" or a trailing `/-` are rejected.
- Possible additions: amortisation schedule; last-instalment adjustment like lenders do; currency and locale props; fractional-year tenures; slider inputs.
