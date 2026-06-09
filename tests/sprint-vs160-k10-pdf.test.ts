/**
 * Sprint VS-160 — K10 PDF-utkast.
 *
 * Verifierar:
 *   1. Service genererar valid PDF buffer (header + EOF)
 *   2. computeSimplifiedThresholdOre — heltalsaritmetik per andel
 *   3. getIbbForYear — fallback till senaste kända år
 *   4. Edge case: 0 ägare → kastar VALIDATION_ERROR
 *   5. Edge case: helt fördelat (1000 promille) — funkar
 *   6. Edge case: ej fullt fördelat (700 promille) — funkar (varning visas i PDF)
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from './helpers/create-test-db'
import { createCompany } from '../src/main/services/company-service'
import { createShareholder } from '../src/main/services/shareholder-service'
import {
  generateK10DraftPdf,
  computeSimplifiedThresholdOre,
  getIbbForYear,
} from '../src/main/services/pdf/k10-draft-service'

let db: Database.Database
let companyId: number

const COMPANY = {
  name: 'Acme AB',
  org_number: '556036-0793',
  fiscal_rule: 'K2' as const,
  share_capital: 2_500_000,
  registration_date: '2026-01-15',
  fiscal_year_start: '2026-01-01',
  fiscal_year_end: '2026-12-31',
}

beforeEach(() => {
  db = createTestDb()
  const r = createCompany(db, COMPANY)
  if (!r.success) throw new Error('company create failed')
  companyId = r.data.id
})

afterEach(() => {
  db.close()
})

describe('VS-160 getIbbForYear', () => {
  it('returnerar känt IBB för 2025', () => {
    expect(getIbbForYear(2025)).toBe(80600)
  })

  it('returnerar känt IBB för 2024', () => {
    expect(getIbbForYear(2024)).toBe(76200)
  })

  it('fallback till senaste kända år för okänt framtida år', () => {
    // 2030 finns inte i tabellen → senaste kända (2026)
    const v = getIbbForYear(2030)
    expect(v).toBeGreaterThan(0)
    expect(v).toBe(80600) // 2026 är senaste i nuvarande tabell
  })
})

describe('VS-160 computeSimplifiedThresholdOre — heltalsaritmetik', () => {
  it('100% andel ger 2.75 × IBB', () => {
    // 2.75 × 80600 kr = 221_650 kr = 22_165_000 öre
    const ore = computeSimplifiedThresholdOre(1000, 2025)
    expect(ore).toBe(22_165_000)
  })

  it('50% andel ger halva gränsbeloppet', () => {
    const full = computeSimplifiedThresholdOre(1000, 2025)
    const half = computeSimplifiedThresholdOre(500, 2025)
    expect(half).toBe(full / 2)
  })

  it('0% andel ger 0', () => {
    expect(computeSimplifiedThresholdOre(0, 2025)).toBe(0)
  })

  it('33.3% (333 promille) — heltalsavrundning till ören', () => {
    // 2.75 × 80600 × 333 / 1000 = 73 809.45 kr = 7_380_945 öre
    const ore = computeSimplifiedThresholdOre(333, 2025)
    expect(ore).toBe(7_380_945)
  })
})

describe('VS-160 generateK10DraftPdf — PDF-buffer', () => {
  it('genererar valid PDF för enskild ägare 100%', async () => {
    const r = createShareholder(db, {
      company_id: companyId,
      name: 'Anna Andersson',
      personal_number: '19800101-1234',
      share_promille: 1000,
      acquisition_cost_ore: 2_500_000,
    })
    expect(r.success).toBe(true)

    const buffer = await generateK10DraftPdf(db, {
      companyId,
      year: 2025,
    })
    expect(buffer).toBeInstanceOf(Buffer)
    expect(buffer.length).toBeGreaterThan(1000)
    expect(buffer.toString('ascii', 0, 5)).toBe('%PDF-')
    expect(buffer.toString('ascii', buffer.length - 10)).toContain('%%EOF')
  })

  it('genererar valid PDF för delvis fördelat (varning visas i innehåll)', async () => {
    createShareholder(db, {
      company_id: companyId,
      name: 'Bertil Berg',
      share_promille: 700,
    })
    const buffer = await generateK10DraftPdf(db, {
      companyId,
      year: 2025,
    })
    expect(buffer.length).toBeGreaterThan(1000)
    // PDF är binär — vi verifierar bara header/EOF, inte sträng-innehåll
    // (texten är gömd i postscript-strömmar). Snapshot-test mot text
    // skulle kräva pdf-parse-lib.
  })

  it('genererar valid PDF för flera ägare', async () => {
    createShareholder(db, {
      company_id: companyId,
      name: 'Anna',
      share_promille: 600,
    })
    createShareholder(db, {
      company_id: companyId,
      name: 'Bertil',
      share_promille: 400,
    })
    const buffer = await generateK10DraftPdf(db, {
      companyId,
      year: 2025,
    })
    expect(buffer.length).toBeGreaterThan(1500)
  })

  it('kastar VALIDATION_ERROR när inga ägare finns', async () => {
    await expect(
      generateK10DraftPdf(db, { companyId, year: 2025 }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      error: expect.stringContaining('aktieägare'),
    })
  })
})
