/**
 * Sprint VS-154 — Lön-bokföringsmall.
 *
 * Single-screen formulär för att bokföra en löne-utbetalning.
 * Kallar `payroll:book-salary-payment` IPC. Verifikatet hamnar i
 * C-serien med source_type='auto_salary'. Från VS-156 finns en
 * historik-vy som filtrerar source_type.
 *
 * Default-konton är 7010/2710/1930/7510/2730 men kan finjusteras
 * via en collapsibel "Avancerat"-sektion.
 */
import { useState } from 'react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { PageHeader } from '../components/layout/PageHeader'
import { Callout } from '../components/ui/Callout'
import { Button } from '../components/ui/Button'
import { useFiscalYearContext } from '../contexts/FiscalYearContext'
import { todayLocal } from '../lib/format'
import { useSalaryPayments } from '../lib/hooks'
import { queryKeys } from '../lib/query-keys'

const DEFAULT_GROSS_ACCOUNT = '7010'
const DEFAULT_TAX_PAYABLE_ACCOUNT = '2710'
const DEFAULT_EMPLOYER_CONTRIB_EXPENSE = '7510'
const DEFAULT_EMPLOYER_CONTRIB_PAYABLE = '2730'
const DEFAULT_BANK_ACCOUNT = '1930'

function toOre(kr: string): number {
  const num = parseFloat(kr.replace(',', '.'))
  if (Number.isNaN(num)) return 0
  return Math.round(num * 100)
}

function fromOre(ore: number): string {
  return (ore / 100).toFixed(2).replace('.', ',')
}

export function PagePayroll() {
  const { activeFiscalYear, isReadOnly } = useFiscalYearContext()
  const fiscalYearId = activeFiscalYear?.id
  const queryClient = useQueryClient()
  const { data: payments } = useSalaryPayments(fiscalYearId)

  const [employeeName, setEmployeeName] = useState('')
  const [paymentDate, setPaymentDate] = useState(todayLocal())
  const [periodStart, setPeriodStart] = useState('')
  const [periodEnd, setPeriodEnd] = useState('')
  const [grossKr, setGrossKr] = useState('')
  const [taxKr, setTaxKr] = useState('')
  const [birthYear, setBirthYear] = useState('')
  const [reducedYoung, setReducedYoung] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [grossAccount, setGrossAccount] = useState(DEFAULT_GROSS_ACCOUNT)
  const [taxAccount, setTaxAccount] = useState(DEFAULT_TAX_PAYABLE_ACCOUNT)
  const [contribExpenseAccount, setContribExpenseAccount] = useState(
    DEFAULT_EMPLOYER_CONTRIB_EXPENSE,
  )
  const [contribPayableAccount, setContribPayableAccount] = useState(
    DEFAULT_EMPLOYER_CONTRIB_PAYABLE,
  )
  const [bankAccount, setBankAccount] = useState(DEFAULT_BANK_ACCOUNT)
  const [error, setError] = useState<string | null>(null)
  const [errorField, setErrorField] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!fiscalYearId) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Inget aktivt räkenskapsår.
      </div>
    )
  }

  // Live preview av netto + arb.giv.avg
  const grossOre = toOre(grossKr)
  const taxOre = toOre(taxKr)
  const netOre = Math.max(0, grossOre - taxOre)
  // Mirror av VS-155 (pure-funktion finns i shared/, men för UI-preview räcker
  // enkel approximation utan att importera DB-logik)
  const birthYearNum = parseInt(birthYear, 10)
  const yearOfPayment =
    parseInt(paymentDate.slice(0, 4), 10) || new Date().getUTCFullYear()
  const age = !Number.isNaN(birthYearNum) ? yearOfPayment - birthYearNum : 0
  let previewRate = 0.3142
  let previewCategory = 'Standard'
  if (age >= 66) {
    previewRate = 0.1021
    previewCategory = 'Pensionär'
  } else if (reducedYoung) {
    previewRate = 0.1973
    previewCategory = 'Reducerad (Växa-stöd)'
  }
  const previewContribOre = Math.round(
    (grossOre * Math.round(previewRate * 10000)) / 10000,
  )

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setErrorField(null)

    if (!employeeName.trim()) {
      setError('Anställdens namn krävs.')
      setErrorField('employee_name')
      return
    }
    if (grossOre <= 0) {
      setError('Bruttolön måste vara positiv.')
      setErrorField('gross_ore')
      return
    }
    if (taxOre < 0 || taxOre > grossOre) {
      setError('Preliminär skatt måste vara mellan 0 och bruttolön.')
      setErrorField('preliminary_tax_ore')
      return
    }
    if (Number.isNaN(birthYearNum) || birthYearNum < 1900) {
      setError('Ogiltigt födelseår.')
      setErrorField('birth_year')
      return
    }
    if (!periodStart || !periodEnd) {
      setError('Löneperiod krävs.')
      setErrorField('period_start')
      return
    }

    setSubmitting(true)
    try {
      const r = await window.api.bookSalaryPayment({
        fiscal_year_id: fiscalYearId!,
        employee_name: employeeName.trim(),
        payment_date: paymentDate,
        period_start: periodStart,
        period_end: periodEnd,
        gross_ore: grossOre,
        preliminary_tax_ore: taxOre,
        birth_year: birthYearNum,
        reduced_young: reducedYoung,
        gross_account: grossAccount,
        tax_payable_account: taxAccount,
        employer_contribution_expense_account: contribExpenseAccount,
        employer_contribution_payable_account: contribPayableAccount,
        bank_account: bankAccount,
      })
      if (!r.success) {
        setError(r.error)
        if (r.field) setErrorField(r.field)
        return
      }
      toast.success(
        `Lön bokförd som C${r.data.verification_number}. Arb.giv.avg ${fromOre(r.data.employer_contribution_ore)} kr.`,
      )
      // Invalidera historik så den nya raden dyker upp direkt
      queryClient.invalidateQueries({
        queryKey: queryKeys.salaryPayments(fiscalYearId!),
      })
      // Återställ formuläret för nästa person
      setEmployeeName('')
      setGrossKr('')
      setTaxKr('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Okänt fel')
    } finally {
      setSubmitting(false)
    }
  }

  const inputClass =
    'block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary'
  const labelClass = 'mb-1 block text-sm font-medium text-foreground'
  const errorClass =
    'border-destructive focus:border-destructive focus:ring-destructive'

  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <PageHeader title="Lönebokning" />
      <div className="px-6 pb-12 pt-6">
        <div className="mx-auto max-w-3xl">
          {isReadOnly && (
            <Callout variant="warning" className="mb-4">
              Räkenskapsåret är stängt — nya verifikat kan inte bokföras.
            </Callout>
          )}
          {error && (
            <Callout variant="danger" className="mb-4">
              {error}
            </Callout>
          )}
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="employee_name" className={labelClass}>
                Anställd
              </label>
              <input
                id="employee_name"
                type="text"
                value={employeeName}
                onChange={(e) => setEmployeeName(e.target.value)}
                placeholder="Anna Andersson"
                className={`${inputClass} ${errorField === 'employee_name' ? errorClass : ''}`}
                disabled={isReadOnly || submitting}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="payment_date" className={labelClass}>
                  Utbetalningsdatum
                </label>
                <input
                  id="payment_date"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className={`${inputClass} ${errorField === 'payment_date' ? errorClass : ''}`}
                  disabled={isReadOnly || submitting}
                />
              </div>
              <div>
                <label htmlFor="birth_year" className={labelClass}>
                  Födelseår
                </label>
                <input
                  id="birth_year"
                  type="number"
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  placeholder="1986"
                  min={1900}
                  max={2100}
                  className={`${inputClass} ${errorField === 'birth_year' ? errorClass : ''}`}
                  disabled={isReadOnly || submitting}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="period_start" className={labelClass}>
                  Period-start
                </label>
                <input
                  id="period_start"
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className={`${inputClass} ${errorField === 'period_start' ? errorClass : ''}`}
                  disabled={isReadOnly || submitting}
                />
              </div>
              <div>
                <label htmlFor="period_end" className={labelClass}>
                  Period-slut
                </label>
                <input
                  id="period_end"
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className={`${inputClass} ${errorField === 'period_end' ? errorClass : ''}`}
                  disabled={isReadOnly || submitting}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="gross_kr" className={labelClass}>
                  Bruttolön (kr)
                </label>
                <input
                  id="gross_kr"
                  type="text"
                  inputMode="decimal"
                  value={grossKr}
                  onChange={(e) => setGrossKr(e.target.value)}
                  placeholder="30000,00"
                  className={`${inputClass} ${errorField === 'gross_ore' ? errorClass : ''}`}
                  disabled={isReadOnly || submitting}
                />
              </div>
              <div>
                <label htmlFor="tax_kr" className={labelClass}>
                  Avdragen prel.skatt (kr)
                </label>
                <input
                  id="tax_kr"
                  type="text"
                  inputMode="decimal"
                  value={taxKr}
                  onChange={(e) => setTaxKr(e.target.value)}
                  placeholder="9000,00"
                  className={`${inputClass} ${errorField === 'preliminary_tax_ore' ? errorClass : ''}`}
                  disabled={isReadOnly || submitting}
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <input
                id="reduced_young"
                type="checkbox"
                checked={reducedYoung}
                onChange={(e) => setReducedYoung(e.target.checked)}
                disabled={isReadOnly || submitting}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              <label htmlFor="reduced_young" className="text-sm">
                Reducerad sats (Växa-stöd / första anställning &lt; 26 år)
              </label>
            </div>

            {/* Live preview */}
            {grossOre > 0 && (
              <div
                aria-live="polite"
                className="rounded-md border border-border bg-muted/30 p-3 text-sm"
              >
                <div className="font-medium">Förhandsvisning</div>
                <div className="mt-1 grid grid-cols-2 gap-x-4 text-muted-foreground">
                  <div>
                    Kategori:{' '}
                    <span className="text-foreground">{previewCategory}</span>
                  </div>
                  <div>
                    Sats:{' '}
                    <span className="text-foreground">
                      {(previewRate * 100).toFixed(2).replace('.', ',')}%
                    </span>
                  </div>
                  <div>
                    Arb.giv.avg:{' '}
                    <span className="text-foreground">
                      {fromOre(previewContribOre)} kr
                    </span>
                  </div>
                  <div>
                    Netto till bank:{' '}
                    <span className="text-foreground">
                      {fromOre(netOre)} kr
                    </span>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-sm text-primary hover:underline"
            >
              {showAdvanced ? 'Dölj' : 'Visa'} avancerade konto-inställningar
            </button>

            {showAdvanced && (
              <div className="grid grid-cols-2 gap-4 rounded-md border border-border p-3">
                <div>
                  <label htmlFor="gross_account" className={labelClass}>
                    Bruttolön (D)
                  </label>
                  <input
                    id="gross_account"
                    type="text"
                    value={grossAccount}
                    onChange={(e) => setGrossAccount(e.target.value)}
                    className={inputClass}
                    disabled={isReadOnly || submitting}
                  />
                </div>
                <div>
                  <label htmlFor="tax_account" className={labelClass}>
                    Prel.skatt (K)
                  </label>
                  <input
                    id="tax_account"
                    type="text"
                    value={taxAccount}
                    onChange={(e) => setTaxAccount(e.target.value)}
                    className={inputClass}
                    disabled={isReadOnly || submitting}
                  />
                </div>
                <div>
                  <label
                    htmlFor="contrib_expense_account"
                    className={labelClass}
                  >
                    Arb.giv.avg kostnad (D)
                  </label>
                  <input
                    id="contrib_expense_account"
                    type="text"
                    value={contribExpenseAccount}
                    onChange={(e) => setContribExpenseAccount(e.target.value)}
                    className={inputClass}
                    disabled={isReadOnly || submitting}
                  />
                </div>
                <div>
                  <label
                    htmlFor="contrib_payable_account"
                    className={labelClass}
                  >
                    Arb.giv.avg skuld (K)
                  </label>
                  <input
                    id="contrib_payable_account"
                    type="text"
                    value={contribPayableAccount}
                    onChange={(e) => setContribPayableAccount(e.target.value)}
                    className={inputClass}
                    disabled={isReadOnly || submitting}
                  />
                </div>
                <div>
                  <label htmlFor="bank_account" className={labelClass}>
                    Bank (K)
                  </label>
                  <input
                    id="bank_account"
                    type="text"
                    value={bankAccount}
                    onChange={(e) => setBankAccount(e.target.value)}
                    className={inputClass}
                    disabled={isReadOnly || submitting}
                  />
                </div>
              </div>
            )}

            <div className="pt-2">
              <Button
                type="submit"
                disabled={isReadOnly || submitting}
                isLoading={submitting}
              >
                {submitting ? 'Bokför...' : 'Bokför lön'}
              </Button>
            </div>
          </form>

          {/* VS-156 — historik-sektion */}
          <section className="mt-12">
            <h2 className="mb-3 text-lg font-medium text-foreground">
              Lön-historik{' '}
              {activeFiscalYear?.year_label
                ? `(${activeFiscalYear.year_label})`
                : ''}
            </h2>
            {!payments || payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Inga lönebokningar ännu i detta räkenskapsår.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="min-w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">Datum</th>
                      <th scope="col" className="px-3 py-2 font-medium">Anställd</th>
                      <th scope="col" className="px-3 py-2 font-medium">Period</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Brutto
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Arb.giv.avg
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Netto
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">Verifikat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr
                        key={p.journal_entry_id}
                        className="border-t border-border"
                      >
                        <td className="px-3 py-2">{p.journal_date}</td>
                        <td className="px-3 py-2">{p.employee_name}</td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {p.period_label}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {fromOre(p.gross_ore)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                          {p.employer_contribution_ore > 0
                            ? fromOre(p.employer_contribution_ore)
                            : '—'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {fromOre(p.net_payment_ore)}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">
                          C{p.verification_number}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
