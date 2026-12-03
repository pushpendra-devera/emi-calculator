import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { calculateEmi } from './lib/emi'
import { formatCurrency, formatCurrencyExact } from './lib/format'
import { parseAmount, validate } from './lib/validate'
import type { FieldErrors, FieldName, RawInputs, TenureUnit } from './lib/validate'
import './EmiCalculator.css'

const DEFAULT_VALUES: RawInputs = { amount: '1000000', rate: '10', tenure: '5', unit: 'years' }

/** Any field may be omitted, or passed as `undefined`, to mean "use the default". */
export type InitialValues = { [K in keyof RawInputs]?: RawInputs[K] | undefined }

export interface EmiCalculatorProps {
  /** Pre-fill any of the inputs. Reset returns to these values. */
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
  const startValues = withDefaults(initialValues)

  const [values, setValues] = useState<RawInputs>(startValues)
  // An error only appears once the user has left that field, so we never
  // shout at someone halfway through typing "1000000".
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({})

  const validation = validate(values)
  const errors: FieldErrors = validation.ok ? {} : validation.errors
  const visibleError = (field: FieldName) => (touched[field] ? errors[field] : undefined)
  const outcome = validation.ok ? calculateEmi(validation.value) : null
  // The echo under the amount depends on the amount alone: clearing the rate must
  // not make it vanish and shift the form.
  const principal = parseAmount(values.amount)

  const update = (patch: Partial<RawInputs>) => setValues((v) => ({ ...v, ...patch }))
  const touch = (field: FieldName) => setTouched((t) => ({ ...t, [field]: true }))

  const reset = () => {
    setValues(startValues)
    setTouched({})
  }

  const interestShare =
    outcome === null ? 0 : Math.round((outcome.totalInterest / outcome.totalPayment) * 100)
  const principalShare = 100 - interestShare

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

      <section
        className="emi-results"
        aria-labelledby="emi-results-title"
        aria-live="polite"
        aria-atomic="true"
      >
        <h2 id="emi-results-title">Your EMI</h2>

        {outcome === null || !validation.ok ? (
          <p className="emi-placeholder">Enter valid loan details to see your EMI.</p>
        ) : (
          <>
            <p className="emi-headline">
              <span className="emi-headline-label">Monthly EMI</span>
              <strong className="emi-headline-value">{formatCurrency(outcome.emi)}</strong>
            </p>

            <dl className="emi-breakdown">
              <Row term="Principal amount" detail={formatCurrencyExact(validation.value.principal)} />
              <Row term="Total interest" detail={formatCurrency(outcome.totalInterest)} />
              <Row term="Total payment" detail={formatCurrency(outcome.totalPayment)} />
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
        )}
      </section>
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
