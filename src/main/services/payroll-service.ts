/**
 * Sprint VS-154 — Lön-bokföringsmall.
 *
 * Bokför en löne-utbetalning som ett verifikat i C-serien med
 * `source_type='auto_salary'`. Verifikatet får 5 rader:
 *
 *   D 7010  Bruttolön (gross_ore)
 *   D 7510  Arbetsgivaravgifter (beräknat via VS-155)
 *   K 2710  Avdragen prel.skatt (preliminary_tax_ore)
 *   K 2730  Arbetsgivaravgifter att betala (samma som D 7510)
 *   K 1930  Netto till bank (gross - prel.skatt)
 *
 * Konton är konfigurerbara via input för att stödja varianter (t.ex.
 * 1940 istället för 1930, eller 7510 ↔ 7515 för olika kategorier).
 *
 * Ett verifikat per löne-utbetalning per anställd (BFL 5 kap kräver
 * spårbarhet per anställd). Aggregering per period görs INTE i bokföringen
 * — varje individs lön är en egen verifikation.
 *
 * Ingen integration mot Skatteverket-API i v1 (manuell mall).
 *
 * Anropas från IPC `payroll:book-salary-payment`.
 */

import type Database from 'better-sqlite3'
import log from 'electron-log'
import { validateAccountsActive } from './account-service'
import { checkChronology } from './chronology-guard'
import { getCompanyIdForFiscalYear } from '../utils/active-context'
import { safeRebuildSearchIndex } from './search-service'
import {
  getEmployerContributionOre,
  getContributionCategory,
  type ContributionCategory,
} from '../../shared/payroll-rates'
import type { IpcResult, ErrorCode } from '../../shared/types'

export interface BookSalaryPaymentInput {
  fiscal_year_id: number
  /** Fri text (v1, ingen employee-tabell). T.ex. "Anna Andersson". */
  employee_name: string
  /** ISO yyyy-mm-dd. Detta är journal_date och styr chronology + period. */
  payment_date: string
  /** ISO yyyy-mm-dd — löneperiodens start (används bara i description). */
  period_start: string
  /** ISO yyyy-mm-dd — löneperiodens slut (används bara i description). */
  period_end: string
  /** Bruttolön i ören (heltal). */
  gross_ore: number
  /** Avdragen prel.skatt i ören (heltal). 0 = ingen skatt drogs. */
  preliminary_tax_ore: number
  /** Födelseår — driver arbetsgivaravgifts-satsen via VS-155. */
  birth_year: number
  /** Optionell flagga för Växa-stöd / reducerad sats för unga. */
  reduced_young?: boolean
  /** Optionell konto-override (default '7010'). */
  gross_account?: string
  /** Optionell konto-override (default '2710'). */
  tax_payable_account?: string
  /** Optionell konto-override (default '7510'). */
  employer_contribution_expense_account?: string
  /** Optionell konto-override (default '2730'). */
  employer_contribution_payable_account?: string
  /** Optionell konto-override (default '1930'). */
  bank_account?: string
}

export interface BookSalaryPaymentResult {
  journal_entry_id: number
  verification_number: number
  /** Beräknad arb.giv.avg i ören (intern beräkning från VS-155). */
  employer_contribution_ore: number
  /** Netto-utbetalning i ören (gross − prel.skatt). */
  net_payment_ore: number
  /** Kategorin som användes för beräkning (audit). */
  contribution_category: ContributionCategory
}

const DEFAULT_GROSS_ACCOUNT = '7010'
const DEFAULT_TAX_PAYABLE_ACCOUNT = '2710'
const DEFAULT_EMPLOYER_CONTRIB_EXPENSE = '7510'
const DEFAULT_EMPLOYER_CONTRIB_PAYABLE = '2730'
const DEFAULT_BANK_ACCOUNT = '1930'

/**
 * Bokför en löne-utbetalning som verifikat i C-serien.
 */
export function bookSalaryPayment(
  db: Database.Database,
  input: BookSalaryPaymentInput,
): IpcResult<BookSalaryPaymentResult> {
  try {
    // Pre-flight valideringar (utanför transaktionen för snabbare feedback)
    if (!Number.isInteger(input.gross_ore) || input.gross_ore <= 0) {
      return {
        success: false,
        error: 'Bruttolön måste vara positivt heltal (öre).',
        code: 'VALIDATION_ERROR' as const,
        field: 'gross_ore',
      }
    }
    if (
      !Number.isInteger(input.preliminary_tax_ore) ||
      input.preliminary_tax_ore < 0
    ) {
      return {
        success: false,
        error: 'Preliminär skatt får inte vara negativ.',
        code: 'VALIDATION_ERROR' as const,
        field: 'preliminary_tax_ore',
      }
    }
    if (input.preliminary_tax_ore > input.gross_ore) {
      return {
        success: false,
        error: 'Preliminär skatt kan inte överstiga bruttolön.',
        code: 'VALIDATION_ERROR' as const,
        field: 'preliminary_tax_ore',
      }
    }
    if (!input.employee_name || input.employee_name.trim() === '') {
      return {
        success: false,
        error: 'Anställdens namn krävs.',
        code: 'VALIDATION_ERROR' as const,
        field: 'employee_name',
      }
    }
    const year = new Date(`${input.payment_date}T00:00:00Z`).getUTCFullYear()
    if (Number.isNaN(year)) {
      return {
        success: false,
        error: 'Ogiltigt utbetalningsdatum.',
        code: 'VALIDATION_ERROR' as const,
        field: 'payment_date',
      }
    }

    const employerContributionOre = getEmployerContributionOre(
      input.gross_ore,
      {
        birthYear: input.birth_year,
        year,
        reducedYoung: input.reduced_young,
      },
    )
    const contributionCategory = getContributionCategory({
      birthYear: input.birth_year,
      year,
      reducedYoung: input.reduced_young,
    })
    const netPaymentOre = input.gross_ore - input.preliminary_tax_ore

    const grossAccount = input.gross_account ?? DEFAULT_GROSS_ACCOUNT
    const taxPayableAccount =
      input.tax_payable_account ?? DEFAULT_TAX_PAYABLE_ACCOUNT
    const employerContribExpense =
      input.employer_contribution_expense_account ??
      DEFAULT_EMPLOYER_CONTRIB_EXPENSE
    const employerContribPayable =
      input.employer_contribution_payable_account ??
      DEFAULT_EMPLOYER_CONTRIB_PAYABLE
    const bankAccount = input.bank_account ?? DEFAULT_BANK_ACCOUNT

    // 5-rads-arrayen. Tomma rader (employer_contribution_ore=0 för
    // pensionärer m.fl. om gross är minimal och avrundas till noll)
    // filtreras bort så raderna alltid balanserar.
    interface JournalLine {
      account_number: string
      debit_ore: number
      credit_ore: number
      description: string
    }
    const lines: JournalLine[] = [
      {
        account_number: grossAccount,
        debit_ore: input.gross_ore,
        credit_ore: 0,
        description: `Bruttolön ${input.employee_name}`,
      },
      {
        account_number: taxPayableAccount,
        debit_ore: 0,
        credit_ore: input.preliminary_tax_ore,
        description: `Avdragen A-skatt ${input.employee_name}`,
      },
      {
        account_number: bankAccount,
        debit_ore: 0,
        credit_ore: netPaymentOre,
        description: `Nettolön ${input.employee_name}`,
      },
    ]
    // Lägg till arb.giv.avg-rader bara om beloppet är > 0 (annars
    // blir det två rader med noll-belopp som inget tillför).
    if (employerContributionOre > 0) {
      lines.push({
        account_number: employerContribExpense,
        debit_ore: employerContributionOre,
        credit_ore: 0,
        description: `Arb.giv.avg ${input.employee_name}`,
      })
      lines.push({
        account_number: employerContribPayable,
        debit_ore: 0,
        credit_ore: employerContributionOre,
        description: `Arb.giv.avg att betala ${input.employee_name}`,
      })
    }
    // Filtrera bort eventuella noll-rader (t.ex. preliminary_tax=0 skapar
    // en K2710:0-rad). De är inte ogiltiga men onödiga i journalen.
    const nonZeroLines = lines.filter(
      (l) => l.debit_ore > 0 || l.credit_ore > 0,
    )

    // Balanskoll (defense-in-depth — verifikatets DB-trigger fångar också)
    const sumDebit = nonZeroLines.reduce((s, l) => s + l.debit_ore, 0)
    const sumCredit = nonZeroLines.reduce((s, l) => s + l.credit_ore, 0)
    if (sumDebit !== sumCredit) {
      log.error(
        `[payroll-service] obalanserad: debit=${sumDebit}, credit=${sumCredit}, input=${JSON.stringify(input)}`,
      )
      return {
        success: false,
        error: `Internt fel: obalanserat verifikat (debet ${sumDebit} ≠ kredit ${sumCredit}).`,
        code: 'UNEXPECTED_ERROR' as const,
      }
    }

    const result = db.transaction(() => {
      // FY-validering
      const fy = db
        .prepare('SELECT * FROM fiscal_years WHERE id = ?')
        .get(input.fiscal_year_id) as
        | { start_date: string; end_date: string; is_closed?: number }
        | undefined
      if (!fy) {
        throw {
          code: 'VALIDATION_ERROR' as const,
          error: 'Räkenskapsår hittades inte.',
          field: 'fiscal_year_id',
        }
      }
      if (fy.is_closed === 1) {
        throw {
          code: 'YEAR_IS_CLOSED' as const,
          error:
            'Räkenskapsåret är stängt. Nya verifikationer kan inte bokföras.',
        }
      }
      if (
        input.payment_date < fy.start_date ||
        input.payment_date > fy.end_date
      ) {
        throw {
          code: 'VALIDATION_ERROR' as const,
          error: 'Utbetalningsdatum utanför räkenskapsåret.',
          field: 'payment_date',
        }
      }

      // Period-validering
      const period = db
        .prepare(
          'SELECT is_closed FROM accounting_periods WHERE fiscal_year_id = ? AND ? BETWEEN start_date AND end_date',
        )
        .get(input.fiscal_year_id, input.payment_date) as
        | { is_closed: number }
        | undefined
      if (period && period.is_closed) {
        throw {
          code: 'YEAR_IS_CLOSED' as const,
          error: 'Perioden är stängd.',
        }
      }

      // Konton existerar + aktiva
      const accountNumbers = Array.from(
        new Set(nonZeroLines.map((l) => l.account_number)),
      )
      const placeholders = accountNumbers.map(() => '?').join(', ')
      const existingRows = db
        .prepare(
          `SELECT account_number FROM accounts WHERE account_number IN (${placeholders})`,
        )
        .all(...accountNumbers) as { account_number: string }[]
      const existingSet = new Set(existingRows.map((r) => r.account_number))
      const missing = accountNumbers.find((a) => !existingSet.has(a))
      if (missing) {
        throw {
          code: 'ACCOUNT_NOT_FOUND' as const,
          error: `Ogiltigt konto: ${missing}`,
        }
      }
      validateAccountsActive(db, accountNumbers)

      // M142 chronology-check (C-serie)
      checkChronology(db, input.fiscal_year_id, 'C', input.payment_date)

      // Allokera C-serie-nummer
      const nextVer = db
        .prepare(
          "SELECT COALESCE(MAX(verification_number), 0) + 1 as next_ver FROM journal_entries WHERE fiscal_year_id = ? AND verification_series = 'C'",
        )
        .get(input.fiscal_year_id) as { next_ver: number }
      const verificationNumber = nextVer.next_ver

      const companyId = getCompanyIdForFiscalYear(db, input.fiscal_year_id)
      const periodLabel =
        input.period_start === input.period_end
          ? input.period_start
          : `${input.period_start}–${input.period_end}`
      const description = `Lön ${input.employee_name} (${periodLabel})`

      // INSERT journal_entry som draft, sedan UPDATE → booked.
      const jeResult = db
        .prepare(
          `INSERT INTO journal_entries (
            company_id, fiscal_year_id, verification_number, verification_series,
            journal_date, description, status, source_type
          ) VALUES (?, ?, ?, 'C', ?, ?, 'draft', 'auto_salary')`,
        )
        .run(
          companyId,
          input.fiscal_year_id,
          verificationNumber,
          input.payment_date,
          description,
        )
      const journalEntryId = Number(jeResult.lastInsertRowid)

      const insertJel = db.prepare(
        `INSERT INTO journal_entry_lines (
          journal_entry_id, line_number, account_number,
          debit_ore, credit_ore, description
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      nonZeroLines.forEach((line, idx) => {
        insertJel.run(
          journalEntryId,
          idx + 1,
          line.account_number,
          line.debit_ore,
          line.credit_ore,
          line.description,
        )
      })

      db.prepare(
        "UPDATE journal_entries SET status = 'booked' WHERE id = ?",
      ).run(journalEntryId)

      return {
        journal_entry_id: journalEntryId,
        verification_number: verificationNumber,
      }
    })()

    safeRebuildSearchIndex(db)

    return {
      success: true,
      data: {
        journal_entry_id: result.journal_entry_id,
        verification_number: result.verification_number,
        employer_contribution_ore: employerContributionOre,
        net_payment_ore: netPaymentOre,
        contribution_category: contributionCategory,
      },
    }
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'code' in err) {
      const e = err as { code: ErrorCode; error: string; field?: string }
      log.error(`[payroll-service] bookSalaryPayment: ${e.error}`)
      return { success: false, error: e.error, code: e.code, field: e.field }
    }
    const message = err instanceof Error ? err.message : 'Okänt fel'
    log.error(`[payroll-service] bookSalaryPayment: ${message}`)
    return {
      success: false,
      error: message,
      code: 'UNEXPECTED_ERROR' as const,
    }
  }
}

export interface SalaryPaymentRow {
  journal_entry_id: number
  verification_number: number
  journal_date: string
  description: string
  /** Extraherat ur description-mönstret "Lön <namn> (<period>)". */
  employee_name: string
  /** Extraherat ur description-mönstret. */
  period_label: string
  /** Bruttolön — debet på raden med description som börjar med "Bruttolön". */
  gross_ore: number
  /** Netto till bank — kredit på raden med description som börjar med "Nettolön". */
  net_payment_ore: number
  /** Arbetsgivaravgifter — debet på raden med description "Arb.giv.avg <namn>"
   * (inte "Arb.giv.avg att betala"). 0 om pensionär utan arb.giv.avg. */
  employer_contribution_ore: number
}

const PAYROLL_DESCRIPTION_REGEX = /^Lön (.+) \((.+)\)$/

/**
 * Listar alla löne-bokningar i ett räkenskapsår (source_type='auto_salary').
 *
 * Brutto/netto/arb.giv.avg extraheras från line-descriptions som payroll-
 * service själv satte vid bokföring (`Bruttolön <namn>`, `Nettolön <namn>`,
 * `Arb.giv.avg <namn>`). Detta är medvetet line-description-baserat
 * snarare än konto-baserat eftersom konton är konfigurerbara per bolag.
 *
 * Sorterar på journal_date DESC, sedan verification_number DESC.
 */
export function listSalaryPayments(
  db: Database.Database,
  fiscalYearId: number,
): IpcResult<SalaryPaymentRow[]> {
  try {
    const entries = db
      .prepare(
        `SELECT id, verification_number, journal_date, description
         FROM journal_entries
         WHERE fiscal_year_id = ?
           AND source_type = 'auto_salary'
           AND status = 'booked'
         ORDER BY journal_date DESC, verification_number DESC`,
      )
      .all(fiscalYearId) as {
      id: number
      verification_number: number
      journal_date: string
      description: string
    }[]

    if (entries.length === 0) return { success: true, data: [] }

    // Hämta alla rader för dessa verifikat i en enda query (Map-mönstret).
    const ids = entries.map((e) => e.id)
    const placeholders = ids.map(() => '?').join(', ')
    const lines = db
      .prepare(
        `SELECT journal_entry_id, account_number, debit_ore, credit_ore, description
         FROM journal_entry_lines
         WHERE journal_entry_id IN (${placeholders})`,
      )
      .all(...ids) as {
      journal_entry_id: number
      account_number: string
      debit_ore: number
      credit_ore: number
      description: string | null
    }[]

    const linesByEntry = new Map<number, typeof lines>()
    for (const line of lines) {
      const arr = linesByEntry.get(line.journal_entry_id) ?? []
      arr.push(line)
      linesByEntry.set(line.journal_entry_id, arr)
    }

    const rows: SalaryPaymentRow[] = entries.map((e) => {
      const elines = linesByEntry.get(e.id) ?? []
      // Extrahera namn + period
      const match = PAYROLL_DESCRIPTION_REGEX.exec(e.description)
      const employee_name = match?.[1]?.trim() ?? '(okänd)'
      const period_label = match?.[2]?.trim() ?? ''

      const grossLine = elines.find((l) =>
        (l.description ?? '').startsWith('Bruttolön'),
      )
      const netLine = elines.find((l) =>
        (l.description ?? '').startsWith('Nettolön'),
      )
      const contribExpenseLine = elines.find(
        (l) =>
          (l.description ?? '').startsWith('Arb.giv.avg ') &&
          !(l.description ?? '').includes('att betala'),
      )

      return {
        journal_entry_id: e.id,
        verification_number: e.verification_number,
        journal_date: e.journal_date,
        description: e.description,
        employee_name,
        period_label,
        gross_ore: grossLine?.debit_ore ?? 0,
        net_payment_ore: netLine?.credit_ore ?? 0,
        employer_contribution_ore: contribExpenseLine?.debit_ore ?? 0,
      }
    })

    return { success: true, data: rows }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Okänt fel'
    log.error(`[payroll-service] listSalaryPayments: ${message}`)
    return {
      success: false,
      error: message,
      code: 'UNEXPECTED_ERROR' as const,
    }
  }
}
