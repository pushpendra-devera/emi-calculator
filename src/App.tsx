import { EmiCalculator } from './EmiCalculator'

export default function App() {
  return (
    <main className="page">
      <h1>Loan EMI calculator</h1>
      <p className="page-intro">
        Work out your monthly instalment and the total interest you will pay.
      </p>
      <EmiCalculator />
    </main>
  )
}
