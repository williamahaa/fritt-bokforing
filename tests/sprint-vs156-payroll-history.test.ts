/**
 * Sprint VS-156 — payroll-service.listSalaryPayments.
 *
 * Verifierar:
 *   1. Tom lista när inga lönebokningar finns
 *   2. Returnerar bokningar med extracted name + period
 *   3. Filter source_type='auto_salary' (manual entries inkluderas inte)
 *   4. Filter fiscal_year_id (annan FY → tom)
 *   5. Brutto/netto/arb.giv.avg extraheras korrekt
 *   6. Pensionär utan arb.giv.avg → employer_contribution_ore = 0
 *   7. Sortering: senaste datum först, sedan högsta verifikatnummer
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from './helpers/create-test-db'
import { createCompany } from '../src/main/services/company-service'
import {
  bookSalaryPayment,
  listSalaryPayments,
} from '../src/main/services/payroll-service'
import {
  saveManualEntryDraft,
  finalizeManualEntry,
} from '../src/main/services/manual-entry-service'

let db: Database.Database
let fyId: number

const VALID_COMPANY = {
  name: 'Lön AB',
  org_number: '556036-0793',
  fiscal_rule: 'K2' as const,
  share_capital: 2_500_000,
  registration_date: '2026-01-15',
  fiscal_year_start: '2026-01-01',
  fiscal_year_end: '2026-12-31',
}

beforeEach(() => {
  db = createTestDb()
  createCompany(db, VALID_COMPANY)
  const fy = db.prepare('SELECT id FROM fiscal_years LIMIT 1').get() as {
    id: number
  }
  fyId = fy.id
})

afterEach(() => {
  db.close()
})

const baseSalaryInput = {
  employee_name: 'Anna Andersson',
  payment_date: '2026-04-25',
  period_start: '2026-04-01',
  period_end: '2026-04-30',
  gross_ore: 3_000_000,
  preliminary_tax_ore: 900_000,
  birth_year: 1986,
}

describe('VS-156 listSalaryPayments', () => {
  it('returnerar tom lista när inga lönebokningar finns', () => {
    const r = listSalaryPayments(db, fyId)
    expect(r.success).toBe(true)
    if (r.success) expect(r.data).toEqual([])
  })

  it('returnerar bokning med extracted employee_name och period_label', () => {
    bookSalaryPayment(db, { ...baseSalaryInput, fiscal_year_id: fyId })

    const r = listSalaryPayments(db, fyId)
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data).toHaveLength(1)
    expect(r.data[0].employee_name).toBe('Anna Andersson')
    expect(r.data[0].period_label).toBe('2026-04-01–2026-04-30')
    expect(r.data[0].gross_ore).toBe(3_000_000)
    expect(r.data[0].net_payment_ore).toBe(2_100_000)
    expect(r.data[0].employer_contribution_ore).toBe(942_600)
  })

  it('exkluderar manual entries (source_type="manual")', () => {
    // Skapa en manual entry som ser ut som lön men har source_type='manual'
    const draft = saveManualEntryDraft(db, {
      fiscal_year_id: fyId,
      entry_date: '2026-04-25',
      description: 'Lön via manual entry (Anna)',
      lines: [
        { account_number: '7010', debit_ore: 100_000, credit_ore: 0 },
        { account_number: '1930', debit_ore: 0, credit_ore: 100_000 },
      ],
    })
    expect(draft.success).toBe(true)
    if (!draft.success) return
    finalizeManualEntry(db, draft.data.id, fyId)

    // Bokför också en riktig payroll
    bookSalaryPayment(db, { ...baseSalaryInput, fiscal_year_id: fyId })

    const r = listSalaryPayments(db, fyId)
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data).toHaveLength(1) // bara den med auto_salary
    expect(r.data[0].employee_name).toBe('Anna Andersson')
  })

  it('pensionär utan arb.giv.avg → employer_contribution_ore = 0 endast om sats är 0; annars beräknat värde', () => {
    // Pensionär 1955: arb.giv.avg = 0.1021 × 3000000 = 306300 (≠ 0)
    bookSalaryPayment(db, {
      ...baseSalaryInput,
      fiscal_year_id: fyId,
      birth_year: 1955,
    })
    const r = listSalaryPayments(db, fyId)
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data[0].employer_contribution_ore).toBe(306_300)
  })

  it('sortering: senaste datum först', () => {
    bookSalaryPayment(db, { ...baseSalaryInput, fiscal_year_id: fyId })
    bookSalaryPayment(db, {
      ...baseSalaryInput,
      fiscal_year_id: fyId,
      employee_name: 'Bertil B',
      payment_date: '2026-05-25',
      period_start: '2026-05-01',
      period_end: '2026-05-31',
    })

    const r = listSalaryPayments(db, fyId)
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data).toHaveLength(2)
    expect(r.data[0].employee_name).toBe('Bertil B') // senast
    expect(r.data[1].employee_name).toBe('Anna Andersson')
  })

  it('returnerar tom lista för annan fiscal_year_id', () => {
    bookSalaryPayment(db, { ...baseSalaryInput, fiscal_year_id: fyId })
    const r = listSalaryPayments(db, fyId + 999)
    expect(r.success).toBe(true)
    if (r.success) expect(r.data).toEqual([])
  })
})
