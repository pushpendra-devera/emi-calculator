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

The component stores only what the user did: the raw text in each field, which fields they have left, and whether they have done anything yet (so nothing is announced on load). Results and errors are derived from the text on every render, so there is no second copy of state that can go stale.

```
src/
  lib/emi.ts            pure calculation: no React, no DOM, no formatting
  lib/validate.ts       strict parsing + validation, one message per field
  lib/format.ts         INR formatting (Indian digit grouping)
  EmiCalculator.tsx     the component
  EmiCalculator.css     styles, scoped under .emi; light and dark themes
  useDebouncedValue.ts  tiny hook behind the screen-reader announcement
  test/exactEmi.ts      BigInt exact-arithmetic reference, used by tests only
e2e/                    Playwright tests that need a real browser and layout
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
- **Nonsense in, `RangeError` out.** The function never returns `NaN` or `Infinity`: it throws for invalid input, and also for huge but finite input whose result would not fit in a double. The UI validates first and its limits keep every result far inside that range, so users do not see this; it is a backstop for other callers.
- **Full precision throughout; rounding happens only for display.** So `EMI × months` can differ from the shown total by a few rupees. Real lenders round the EMI and adjust the last instalment; this tool shows the unrounded mathematical figure, like most online calculators.

## Validation (`src/lib/validate.ts`)

All limits live in `LIMITS`. They are my assumptions, not requirements from the brief.

| Field         | Accepted                          | Notes                                                                                                                                                                                                  |
| ------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Loan amount   | ₹1,000 – ₹10,00,00,000 (10 crore) | Commas allowed in well-formed grouping only. A pasted `₹`, `Rs`, `Rs.` or `INR` prefix is ignored. Up to 2 decimals (paise). An exact echo under the field (paise included) helps catch an extra zero. |
| Interest rate | 0% – 40% per year                 | Up to 2 decimals. A pasted `%` is ignored. A comma is read as a decimal comma. 0% is allowed ("no-cost EMI").                                                                                          |
| Tenure        | 1 – 30 years, or 1 – 360 months   | Whole numbers only. Limits follow the selected unit.                                                                                                                                                   |

**Parsing is strict.** `Number()` would accept `1e5`, `0x10` and an empty string (as 0), so a regex decides what counts as a number first. That regex is written to match in one way only: the obvious `\d+\.?\d*` backtracks quadratically, so a long paste of digits followed by a letter froze the page (seconds for 100,000 digits, and validation runs on every render). Inputs are also capped at 64 characters.

**Judged from the digits, not from the parsed number.** `0.9999999999999999999` years parses to exactly 1 in a double and would pass as a whole number, so wholeness and decimal places are checked on the text. `-0` is treated as the negative it is, not accepted as 0%.

**A comma is never silently dropped.** An earlier version stripped every comma and space from every field, which turned a rate of `1,5` into 15%, a tenure of `1,2` into 12 years, and an amount of `1,0,0,0` into ₹1,000. Now:

- _Amount:_ commas (and spaces, including non-breaking ones copied from formatted text) are accepted only in Western (`1,000,000`) or Indian (`10,00,000`) grouping, and the first group cannot start with 0. Anything else gets "Check the commas and spaces…"; `1.000.000` gets a hint to use commas.
- _Rate:_ a comma followed by one or two digits is a decimal comma, so `8,5` is 8.5 (some phone keyboards, such as an iPhone set to a region that uses decimal commas, offer no `.` on the decimal pad). Three digits after it (`1,000`) stay rejected as ambiguous.
- _Tenure:_ separators are rejected outright.

**Invisible characters are ignored.** Zero-width spaces and joiners, left/right marks, bidi controls and the byte-order mark are dropped before parsing, since they are what you get when copying a number from a web page or PDF and the error would otherwise name a problem you cannot see.

**Every invalid field is reported at once**, not just the first.

## Behaviour decisions

- **A field's error appears the first time you leave it**, so you are never told "invalid" halfway through typing `1000000`. From then on it follows your edits (the field stays "touched" until Reset). That is deliberate: clearing it when you come back would also remove the message a screen-reader user is read when they tab into the field. Meanwhile the result panel shows a neutral message instead of a stale or broken figure. Changing the tenure unit also marks tenure as touched, because the same number can be valid in one unit and not the other.
- **Switching the tenure unit does not convert the number.** `60` stays `60`, now meaning months instead of years. Converting is ambiguous (18 months is not a whole number of years) and the unit sits right beside the input.
- **Text inputs with a numeric keyboard hint** (`inputMode`), not `type="number"`, to avoid the scroll-wheel, `e`-key and locale quirks of number inputs.
- **`initialValues` is defensive, and read once.** Missing, `undefined` or `null` fields fall back to defaults, numbers are coerced to strings, and an unknown unit is ignored. It is read when the component mounts, like an input's `defaultValue`, so Reset and the inputs can never disagree; give the component a new `key` to start over with different values.

## Layout stability

A form that moves under the pointer loses clicks. The bug that taught this: with an invalid value still focused in the rate or tenure field, a click on Reset did nothing. Pressing the mouse blurred the field, its error appeared and pushed Reset down 27 px, and the mouse-up landed off the button, so the browser sent no click. jsdom cannot see that, so it is covered by a Playwright test. Three things prevent it:

- Every field keeps a one-line message slot, so a hint or error appearing adds no height.
- Reset ignores `mousedown` focus changes, so a longer error that wraps onto two lines still cannot drop the click. Keyboard use is unaffected.
- The echo under the amount depends on the amount alone, so clearing the rate does not hide it and shift the form.

Every grid, the two cards included, uses a `minmax(0, 1fr)` column. An implicit `auto` column is as wide as an input's built-in `size=20` (about 300 px) and pushed the controls out of the card on phones narrower than about 345 px (WCAG 1.4.10, reflow).

## Accessibility

- Every input has a real `<label>`. Errors and hints are linked with `aria-describedby`, and `aria-invalid` is set on bad fields.
- **One short announcement, not the whole card.** The results card is a plain labelled region. A separate visually hidden `<output>` (implicitly `role="status"`, so polite) says one sentence after typing pauses for 600 ms: the first visible error with its field name, otherwise "Monthly EMI ₹21,247". It is silent until the user has done something. Making the whole card `aria-live` made a screen reader re-read about twenty words on every keystroke (five times for one typed number). In a real browser, seven keystrokes now produce one announcement.
- The principal/interest bar is decorative (`aria-hidden`); the legend repeats the same numbers as text and carries the colour key.
- **Contrast** was computed against WCAG 2.x for both themes: all text is at least 6:1; input outlines are at least 3.4:1 (needs 3:1); chart colours are at least 3.8:1 against the card.
- **Forced colours (Windows high contrast)** replaces background colours, which blanked the bar and its colour key. The bar segments and swatches opt out of that and carry a `CanvasText` outline instead. (Written to the spec; I had no way to emulate forced colours here, so it has not been seen.)

## Testing

`npm test` runs Vitest with Testing Library.

- **Maths:** reference loans checked against the plain textbook formula; a month-by-month amortisation simulation that must end at ~₹0 (a coarse check, because the simulation is itself in floating point); and 0%, near-0%, one-month and maximum-size loans. The real guard is an **exact-arithmetic reference**: a BigInt fixed-point implementation (50 decimal digits, sharing no code or rounding with the app) that the double-precision EMI must match to 14 significant digits for any valid loan. The measured worst error is about 3e-16, so the bound has a wide margin yet still catches an EMI bias of one part in 10¹³, which the simulation (about ₹13 of slack at ₹10 crore, 40%, 30 years) cannot.
- **Validation:** both sides of every boundary, malformed numbers, empty values, unit-dependent limits, every comma and grouping case above.
- **Component:** typing recalculates; errors are accessible and clear once fixed; `NaN` never reaches the screen; unit switching; reset; defensive `initialValues`; the screen-reader announcements (a `MutationObserver` counts what the status region actually says); the form's `preventDefault` and the layout-stability guards.
- **Properties (fast-check):** instead of hand-picked loans, laws that must hold for _any_ valid loan over hundreds of random ones: the amortisation balance ends at ~0; a higher rate never lowers the EMI; a longer tenure never raises it; doubling the principal doubles every figure. For the validator: it never throws on arbitrary text; whatever it accepts is in range and the calculator can handle; its verdict matches an independently written range check around every limit; and it parses whatever `Intl` prints for Indian and Western grouping. Inputs are random per run (fast-check prints the seed on failure so a failure can be replayed).
- **Accessibility:** axe-core runs against the whole app in several states (default, every field in error, 0% in months). jsdom has no layout, so colour contrast is checked separately by `src/test/contrast.test.ts`, which reads the colours straight out of the stylesheet and asserts the WCAG ratios for both themes.

- **Real browser (Playwright, `npm run e2e`):** what jsdom has no layout engine to see. No sideways overflow at 320, 340 and 360 px in light and dark with the largest loan entered; Reset working with a real mouse click (centre, top edge and bottom edge) while the amount, rate or tenure holds an invalid value; Enter not reloading the page; and every control, in tab order, showing a focus ring of at least 2 px. They run against the production build, in Chrome only.

To confirm the tests can fail, I broke the code on purpose and checked that the right tests failed: an off-by-one tenure, no 0% guard, the old comma-stripping `validate`, the old `initialValues` merge, a pale input border, a label detached from its input, an out-of-range overshoot, a dropped Indian grouping, the old quadratic number regex, a 1-in-10¹³ EMI bias, and (in a real browser) the missing card column template and the missing Reset guard. Two mutations initially survived and each led to a better test: an out-of-range overshoot (random strings rarely land just past a limit, so a boundary check was added), and the EMI bias (the amortisation tolerance was too loose, so the exact reference was added).

## Tooling

- **TypeScript** with every strict flag on (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noImplicitOverride`).
- **oxlint** with the React, TypeScript and `jsx-a11y` rule sets, run with `--deny-warnings` so a warning fails the build rather than piling up.
- **Prettier** (`npm run format`, checked by `npm run format:check`), plus `.editorconfig` and `.gitattributes` (LF everywhere).
- **CI** (GitHub Actions) runs the format check, lint, tests and the production build on Node 22 and 24, and the Playwright suite on Node 24 against Playwright's own Chromium. The two third-party Actions are pinned to commit SHAs rather than tags, since a tag can be moved. Deploys to Vercel are manual (`vercel --prod --yes`), not triggered by CI.

## Deployment (`vercel.json`)

Hosted on Vercel as a static site. `vercel.json` adds, on top of Vercel's defaults:

- **A strict Content-Security-Policy** (`default-src 'self'`, no inline script or style, no framing), plus `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy`. The app makes no network requests and loads nothing from other origins, so nothing needs loosening. React sets the bar widths through the CSSOM, which the policy permits.
- **Long-term caching for `/assets/*`** (`immutable`, one year). Those files are content-hashed by Vite, so a new build gets new URLs. The HTML itself stays revalidated.

These apply only on Vercel, not under `npm run dev`. I checked them locally against the production build: the app renders and updates normally under the policy, and an injected inline script and inline style attribute are both blocked.

## Porting to React Native (a plan, not built)

`src/lib/` has no React or DOM dependency and would move over unchanged. What would change is the UI layer:

- `TextInput` with `keyboardType="decimal-pad"`. The decimal comma rule above is what makes this safe on phones whose keypad offers only a comma.
- Announcements through `AccessibilityInfo.announceForAccessibility(...)` (and `accessibilityLiveRegion="polite"` on Android), driven by the same debounced sentence.
- Error feedback could add haptics. The layout-stability rule still applies: a form that shifts under a finger drops taps just as it drops clicks.

## Known limitations and next steps

- The limits are assumptions, not requirements.
- **Never run against a real screen reader.** The announcement behaviour is checked from the DOM (what the status region says, and when), not from VoiceOver, NVDA or TalkBack.
- **Browser coverage is Chrome only.** Firefox and Safari/WebKit have not been run, and nothing has been tried on a real phone, including how an iOS decimal pad behaves in a comma-decimal region.
- The forced-colours styles have not been seen (see above).
- Only a leading currency symbol and a trailing `%` are cleaned up. Words such as "10 lakh" or a trailing `/-` are rejected.
- Possible additions: amortisation schedule; last-instalment adjustment like lenders do; currency and locale props; fractional-year tenures; slider inputs.
