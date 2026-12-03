import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { calculateEmi } from './lib/emi'
import { formatCurrency, formatCurrencyExact } from './lib/format'
import { parseAmount, validate } from './lib/validate'
import type { FieldErrors, FieldName, RawInputs, TenureUnit } from './lib/validate'
import { useDebouncedValue } from './useDebouncedValue'
import './EmiCalculator.css'

const DEFAULT_VALUES: RawInputs = { amount: '1000000', rate: '10', tenure: '5', unit: 'years' }

/** How long the result must sit still before a screen reader is told about it. */
const ANNOUNCE_AFTER_MS = 600

/** Short names for announcing an error away from its field ("Loan amount: Enter a loan amount."). */
const FIELD_NAMES: Record<FieldName, string> = {
  amount: 'Loan amount',
  rate: 'Interest rate',
  tenure: 'Loan tenure',
}
const FIELD_ORDER: FieldName[] = ['amount', 'rate', 'tenure']

/** Any field may be omitted, or passed as `undefined`, to mean "use the default". */
export type InitialValues = { [K in keyof RawInputs]?: RawInputs[K] | undefined }

export interface EmiCalculatorProps {
  /**
   * Pre-fill any of the inputs. Reset returns to these values.
   *
   * Read once, when the component mounts, like an input's `defaultValue`:
   * changing it later does nothing. To start over with different values, give
   * the component a new `key`.
   */
  initialValues?: InitialValues | undefined
}

/**
 * Fill gaps with defaults. A plain `{ ...DEFAULT_VALUES, ...initialValues }` is
 * not enough: an explicit `{ amount: undefined }` would overwrite the default
 * and crash validation. Values from plain-JS callers (a number for the amount,
 * an unknown unit) are coerced or ignored rather than trusted.
 */
function withDefaults(initial: InitialValues | undefined): RawInputs {
  return {
    amount: initial?.amount != null ? String(initial.amount) : DEFAULT_VALUES.amount,
    rate: initial?.rate != null ? String(initial.rate) : DEFAULT_VALUES.rate,
    tenure: initial?.tenure != null ? String(initial.tenure) : DEFAULT_VALUES.tenure,
    unit: initial?.unit === 'months' || initial?.unit === 'years' ? initial.unit : DEFAULT_VALUES.unit,
  }
}

export function EmiCalculator({ initialValues }: EmiCalculatorProps) {
  const [startValues] = useState(() => withDefaults(initialValues))

  const [values, setValues] = useState<RawInputs>(startValues)
  // Once the user has left a field, its error shows from then on, and updates as
  // they edit it. Before that we never shout at someone halfway through typing
  // "1000000".
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({})
  // Nothing is announced to screen readers until the user has done something.
  const [interacted, setInteracted] = useState(false)

  const validation = validate(values)
  const errors: FieldErrors = validation.ok ? {} : validation.errors
  const visibleError = (field: FieldName) => (touched[field] ? errors[field] : undefined)
  const calculation = validation.ok
    ? { input: validation.value, outcome: calculateEmi(validation.value) }
    : null
  // The echo under the amount depends on the amount alone: clearing the rate must
  // not make it vanish and shift the form.
  const principal = parseAmount(values.amount)

  const update = (patch: Partial<RawInputs>) => {
    setInteracted(true)
    setValues((v) => ({ ...v, ...patch }))
  }
  const touch = (field: FieldName) => {
    setInteracted(true)
    setTouched((t) => ({ ...t, [field]: true }))
  }

  const reset = () => {
    setInteracted(true)
    setValues(startValues)
    setTouched({})
  }

  const interestShare = calculation
    ? Math.round((calculation.outcome.totalInterest / calculation.outcome.totalPayment) * 100)
    : 0
  const principalShare = 100 - interestShare

  // What a screen reader is told: the first visible error, otherwise the EMI, as
  // one short sentence, and only once typing has paused. Announcing the whole
  // results card on every keystroke (about 20 words, several times per number)
  // was far too much.
  const firstErrorField = FIELD_ORDER.find((field) => visibleError(field))
  const message = !interacted
    ? ''
    : firstErrorField
      ? `${FIELD_NAMES[firstErrorField]}: ${visibleError(firstErrorField)}`
      : calculation
        ? `Monthly EMI ${formatCurrency(calculation.outcome.emi)}`
        : ''
  const announcement = useDebouncedValue(message, ANNOUNCE_AFTER_MS)

  return (
    <div className="emi">
      <form
        className="emi-form"
        aria-label="Loan details"
        noValidate
        // Live calculation - Enter must not reload the page.
        onSubmit={(e) => e.preventDefault()}
      >
        <Field
          label="Loan amount"
          prefix="₹"
          inputMode="decimal"
          value={values.amount}
          error={visibleError('amount')}
          hint={principal === null ? undefined : formatCurrencyExact(principal)}
          onChange={(amount) => update({ amount })}
          onBlur={() => touch('amount')}
        />

        <Field
          label="Interest rate (per year)"
          suffix="%"
          inputMode="decimal"
          value={values.rate}
          error={visibleError('rate')}
          onChange={(rate) => update({ rate })}
          onBlur={() => touch('rate')}
        />

        <Field
          label="Loan tenure"
          inputMode="numeric"
          value={values.tenure}
          error={visibleError('tenure')}
          onChange={(tenure) => update({ tenure })}
          onBlur={() => touch('tenure')}
          trailing={
            <select
              className="emi-unit"
              aria-label="Tenure unit"
              value={values.unit}
              onChange={(e) => {
                update({ unit: e.target.value as TenureUnit })
                // The same number can be valid in one unit and not the other
                // (60 months vs 60 years), so surface that straight away.
                touch('tenure')
              }}
            >
              <option value="years">Years</option>
              <option value="months">Months</option>
            </select>
          }
        />

        <button
          type="button"
          className="emi-reset"
          onClick={reset}
          // Pressing the mouse button on Reset would blur the field being edited,
          // which can show its error and move things; if that shifts the button
          // before the mouse is released, the click is dropped. Keeping focus
          // where it is lets the click land. Keyboard use is unaffected.
          onMouseDown={(e) => e.preventDefault()}
        >
          Reset
        </button>
      </form>

      <section className="emi-results" aria-labelledby="emi-results-title">
        <h2 id="emi-results-title">Your EMI</h2>

        {calculation ? (
          <>
            <p className="emi-headline">
              <span className="emi-headline-label">Monthly EMI</span>
              <strong className="emi-headline-value">{formatCurrency(calculation.outcome.emi)}</strong>
            </p>

            <dl className="emi-breakdown">
              <Row term="Principal amount" detail={formatCurrencyExact(calculation.input.principal)} />
              <Row term="Total interest" detail={formatCurrency(calculation.outcome.totalInterest)} />
              <Row term="Total payment" detail={formatCurrency(calculation.outcome.totalPayment)} />
            </dl>

            {/* The bar is decorative; the legend below carries the same numbers as text. */}
            <div className="emi-split" aria-hidden="true">
              {principalShare > 0 ? (
                <span className="emi-split-principal" style={{ flexGrow: principalShare }} />
              ) : null}
              {interestShare > 0 ? (
                <span className="emi-split-interest" style={{ flexGrow: interestShare }} />
              ) : null}
            </div>
            {/* oxlint-disable-next-line jsx-a11y/no-redundant-roles -- the role is deliberate: Safari/VoiceOver stops announcing a list once CSS removes its bullets (list-style: none) */}
            <ul className="emi-legend" role="list">
              <li>
                <span className="emi-swatch emi-swatch-principal" aria-hidden="true" />
                Principal {principalShare}%
              </li>
              <li>
                <span className="emi-swatch emi-swatch-interest" aria-hidden="true" />
                Interest {interestShare}%
              </li>
            </ul>
          </>
        ) : (
          <p className="emi-placeholder">Enter valid loan details to see your EMI.</p>
        )}
      </section>

      {/* Present from the start (live regions must exist before their text changes)
          and empty until the user has done something. <output> is the semantic
          element for a status region: implicitly role="status", so polite. */}
      <output className="emi-sr-only">{announcement}</output>
    </div>
  )
}

function Row({ term, detail }: { term: string; detail: string }) {
  return (
    <div className="emi-row">
      <dt>{term}</dt>
      <dd>{detail}</dd>
    </div>
  )
}

interface FieldProps {
  label: string
  value: string
  inputMode: 'decimal' | 'numeric'
  error: string | undefined
  hint?: string | undefined
  prefix?: string
  suffix?: string
  /** Extra control rendered after the input, e.g. a unit select. */
  trailing?: ReactNode
  onChange: (value: string) => void
  onBlur: () => void
}

function Field({
  label,
  value,
  inputMode,
  error,
  hint,
  prefix,
  suffix,
  trailing,
  onChange,
  onBlur,
}: FieldProps) {
  const id = useId()
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  // Point assistive tech at whichever messages are currently on screen.
  const describedBy = [error ? errorId : null, hint && !error ? hintId : null].filter(Boolean).join(' ')

  return (
    <div className="emi-field">
      <label htmlFor={id}>{label}</label>
      <div className={`emi-control${error ? ' emi-control-invalid' : ''}`}>
        {prefix ? (
          <span className="emi-affix" aria-hidden="true">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          spellCheck={false}
          // No real value is anywhere near this long ("₹ 10,00,00,000.00" is 17
          // characters); the cap just bounds the work if something huge is pasted.
          maxLength={64}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
        {suffix ? (
          <span className="emi-affix" aria-hidden="true">
            {suffix}
          </span>
        ) : null}
        {trailing}
      </div>
      <div className="emi-message">
        {error ? (
          <p id={errorId} className="emi-error">
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="emi-hint">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  )
}
