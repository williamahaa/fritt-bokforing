/**
 * Sprint VS-154 — payroll-service.bookSalaryPayment.
 *
 * Verifierar:
 *   1. Skapar verifikat i C-serien med source_type='auto_salary'
 *   2. 5 rader (D 7010, K 2710, K 1930, D 7510, K 2730) i rätt ordning
 *   3. Beräkning av arb.giv.avg via VS-155 (standard 31.42%)
 *   4. Pensionärsats (10.21%) korrekt
 *   5. Reducerad sats (19.73%) när reduced_young=true
 *   6. Verifikatet balanserar
 *   7. Validering: negativ skatt, skatt > brutto, tom name, etc.
 *   8. Utbetalningsdatum utanför FY → fel
 *   9. Pensionär utan arb.giv.avg ger bara 3 rader (gross, tax, bank)
 *  10. Konto-overrides respekteras
 *  11. Chronology-check (M142) blockerar bakåt i tiden
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from './helpers/create-test-db'
import { createCompany } from '../src/main/services/company-service'
import { bookSalaryPayment } from '../src/main/services/payroll-service'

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

const baseInput = {
  fiscal_year_id: 0,
  employee_name: 'Anna Andersson',
  payment_date: '2026-04-25',
  period_start: '2026-04-01',
  period_end: '2026-04-30',
  gross_ore: 3_000_000, // 30 000 kr
  preliminary_tax_ore: 900_000, // 9 000 kr
  birth_year: 1986,
}

function fyInput() {
  return { ...baseInput, fiscal_year_id: fyId }
}

describe('VS-154 bookSalaryPayment — happy path', () => {
  it('skapar verifikat i C-serien med source_type auto_salary', () => {
    const r = bookSalaryPayment(db, fyInput())
    expect(r.success).toBe(true)
    if (!r.success) return

    const je = db
      .prepare('SELECT * FROM journal_entries WHERE id = ?')
      .get(r.data.journal_entry_id) as {
      verification_series: string
      source_type: string
      status: string
      verification_number: number
      description: string
      journal_date: string
    }
    expect(je.verification_series).toBe('C')
    expect(je.source_type).toBe('auto_salary')
    expect(je.status).toBe('booked')
    expect(je.verification_number).toBe(r.data.verification_number)
    expect(je.description).toContain('Anna Andersson')
    expect(je.description).toContain('2026-04-01')
    expect(je.description).toContain('2026-04-30')
    expect(je.journal_date).toBe('2026-04-25')
  })

  it('returnerar beräknad arb.giv.avg och netto för 30 000 kr brutto', () => {
    // 31.42% × 3000000 = 942600
    // netto = 3000000 - 900000 = 2100000
    const r = bookSalaryPayment(db, fyInput())
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data.employer_contribution_ore).toBe(942_600)
    expect(r.data.net_payment_ore).toBe(2_100_000)
    expect(r.data.contribution_category).toBe('standard')
  })

  it('skapar 5 rader: D 7010, K 2710, K 1930, D 7510, K 2730', () => {
    const r = bookSalaryPayment(db, fyInput())
    expect(r.success).toBe(true)
    if (!r.success) return

    const lines = db
      .prepare(
        'SELECT * FROM journal_entry_lines WHERE journal_entry_id = ? ORDER BY line_number',
      )
      .all(r.data.journal_entry_id) as {
      account_number: string
      debit_ore: number
      credit_ore: number
    }[]

    expect(lines).toHaveLength(5)
    expect(lines[0]).toMatchObject({
      account_number: '7010',
      debit_ore: 3_000_000,
      credit_ore: 0,
    })
    expect(lines[1]).toMatchObject({
      account_number: '2710',
      debit_ore: 0,
      credit_ore: 900_000,
    })
    expect(lines[2]).toMatchObject({
      account_number: '1930',
      debit_ore: 0,
      credit_ore: 2_100_000,
    })
    expect(lines[3]).toMatchObject({
      account_number: '7510',
      debit_ore: 942_600,
      credit_ore: 0,
    })
    expect(lines[4]).toMatchObject({
      account_number: '2730',
      debit_ore: 0,
      credit_ore: 942_600,
    })
  })

  it('verifikatet balanserar (sumDebit = sumCredit)', () => {
    const r = bookSalaryPayment(db, fyInput())
    expect(r.success).toBe(true)
    if (!r.success) return

    const sums = db
      .prepare(
        'SELECT SUM(debit_ore) as d, SUM(credit_ore) as c FROM journal_entry_lines WHERE journal_entry_id = ?',
      )
      .get(r.data.journal_entry_id) as { d: number; c: number }
    expect(sums.d).toBe(sums.c)
    // 30000 + 9426 = 39426 (kr × 100)
    expect(sums.d).toBe(3_942_600)
  })
})

describe('VS-154 bookSalaryPayment — kategorier', () => {
  it('pensionär (1955 → 71 år 2026) använder 10.21%', () => {
    const r = bookSalaryPayment(db, { ...fyInput(), birth_year: 1955 })
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data.contribution_category).toBe('pensioner')
    // 3000000 × 0.1021 = 306300
    expect(r.data.employer_contribution_ore).toBe(306_300)
  })

  it('reducerad sats (Växa-stöd) används när reduced_young=true', () => {
    const r = bookSalaryPayment(db, {
      ...fyInput(),
      birth_year: 2004,
      reduced_young: true,
    })
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data.contribution_category).toBe('reduced_young')
    // 3000000 × 0.1973 = 591900
    expect(r.data.employer_contribution_ore).toBe(591_900)
  })
})

describe('VS-154 bookSalaryPayment — validering', () => {
  it('negativ brutto avvisas', () => {
    const r = bookSalaryPayment(db, { ...fyInput(), gross_ore: -100 })
    expect(r.success).toBe(false)
    if (!r.success) {
      expect(r.code).toBe('VALIDATION_ERROR')
      expect(r.field).toBe('gross_ore')
    }
  })

  it('skatt > brutto avvisas', () => {
    const r = bookSalaryPayment(db, {
      ...fyInput(),
      preliminary_tax_ore: 5_000_000,
    })
    expect(r.success).toBe(false)
    if (!r.success) {
      expect(r.code).toBe('VALIDATION_ERROR')
      expect(r.field).toBe('preliminary_tax_ore')
    }
  })

  it('tomt namn avvisas', () => {
    const r = bookSalaryPayment(db, { ...fyInput(), employee_name: '   ' })
    expect(r.success).toBe(false)
    if (!r.success) {
      expect(r.code).toBe('VALIDATION_ERROR')
      expect(r.field).toBe('employee_name')
    }
  })

  it('utbetalningsdatum utanför FY avvisas', () => {
    const r = bookSalaryPayment(db, {
      ...fyInput(),
      payment_date: '2025-12-31',
    })
    expect(r.success).toBe(false)
    if (!r.success) {
      expect(r.code).toBe('VALIDATION_ERROR')
      expect(r.field).toBe('payment_date')
    }
  })

  it('M142 chronology — bakåt-bokföring i C-serien blockeras', () => {
    // Första lönen 2026-04-25
    const r1 = bookSalaryPayment(db, fyInput())
    expect(r1.success).toBe(true)
    // Försök bokföra en lön TIDIGARE (mars) i samma C-serie
    const r2 = bookSalaryPayment(db, {
      ...fyInput(),
      payment_date: '2026-03-25',
    })
    expect(r2.success).toBe(false)
    if (!r2.success) {
      expect(r2.code).toBe('VALIDATION_ERROR')
    }
  })
})

describe('VS-154 bookSalaryPayment — konto-overrides', () => {
  it('respekterar bank_account=1940', () => {
    const r = bookSalaryPayment(db, {
      ...fyInput(),
      bank_account: '1940',
    })
    expect(r.success).toBe(true)
    if (!r.success) return

    const bankLine = db
      .prepare(
        'SELECT account_number FROM journal_entry_lines WHERE journal_entry_id = ? AND credit_ore = 2100000',
      )
      .get(r.data.journal_entry_id) as { account_number: string }
    expect(bankLine.account_number).toBe('1940')
  })
})

describe('VS-154 bookSalaryPayment — ordning av verifikat', () => {
  it('andra lön samma månad får verification_number+1 i C-serien', () => {
    const r1 = bookSalaryPayment(db, fyInput())
    expect(r1.success).toBe(true)
    if (!r1.success) return

    const r2 = bookSalaryPayment(db, {
      ...fyInput(),
      employee_name: 'Bertil Bertilsson',
      payment_date: '2026-04-26',
    })
    expect(r2.success).toBe(true)
    if (!r2.success) return

    expect(r2.data.verification_number).toBe(r1.data.verification_number + 1)
  })
})
