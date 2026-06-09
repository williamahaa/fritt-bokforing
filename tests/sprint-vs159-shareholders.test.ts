/**
 * Sprint VS-159 — shareholder-service.
 *
 * Verifierar:
 *   1. Tabellen skapas av migration 065
 *   2. CRUD: create, list, get, update, delete
 *   3. Cross-bolag-skydd via company_id-filter
 *   4. Validering: namn, share_promille [0..1000], acquisition_cost_ore >= 0
 *   5. Promille-overflow: summa kan inte överstiga 1000
 *   6. Update-overflow: ändring exkluderar egen rad
 *   7. sumShareholderPromille
 *   8. Sortering: störst andel först
 *   9. Delete missing → NOT_FOUND
 *  10. Update missing → NOT_FOUND
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type Database from 'better-sqlite3'
import { createTestDb } from './helpers/create-test-db'
import { createCompany } from '../src/main/services/company-service'
import {
  listShareholders,
  getShareholder,
  createShareholder,
  updateShareholder,
  deleteShareholder,
  sumShareholderPromille,
} from '../src/main/services/shareholder-service'

let db: Database.Database
let companyAId: number
let companyBId: number

const COMPANY_A = {
  name: 'Acme AB',
  org_number: '556036-0793',
  fiscal_rule: 'K2' as const,
  share_capital: 2_500_000,
  registration_date: '2026-01-15',
  fiscal_year_start: '2026-01-01',
  fiscal_year_end: '2026-12-31',
}

const COMPANY_B = {
  name: 'Bertil AB',
  org_number: '556677-8899',
  fiscal_rule: 'K2' as const,
  share_capital: 2_500_000,
  registration_date: '2026-01-15',
  fiscal_year_start: '2026-01-01',
  fiscal_year_end: '2026-12-31',
}

beforeEach(() => {
  db = createTestDb()
  const a = createCompany(db, COMPANY_A)
  const b = createCompany(db, COMPANY_B)
  expect(a.success).toBe(true)
  expect(b.success).toBe(true)
  if (!a.success || !b.success) throw new Error('seed failed')
  companyAId = a.data.id
  companyBId = b.data.id
})

afterEach(() => {
  db.close()
})

describe('VS-159 migration 065 — shareholders-tabell', () => {
  it('shareholders-tabell finns med rätt kolumner', () => {
    const cols = (
      db.pragma('table_info(shareholders)') as { name: string }[]
    ).map((c) => c.name)
    expect(cols).toContain('id')
    expect(cols).toContain('company_id')
    expect(cols).toContain('name')
    expect(cols).toContain('personal_number')
    expect(cols).toContain('share_promille')
    expect(cols).toContain('acquisition_cost_ore')
  })
})

describe('VS-159 createShareholder + listShareholders', () => {
  it('skapar och listar', () => {
    const r = createShareholder(db, {
      company_id: companyAId,
      name: 'Anna A',
      share_promille: 600,
      acquisition_cost_ore: 1_000_000,
    })
    expect(r.success).toBe(true)

    const list = listShareholders(db, companyAId)
    expect(list.success).toBe(true)
    if (!list.success) return
    expect(list.data).toHaveLength(1)
    expect(list.data[0].name).toBe('Anna A')
    expect(list.data[0].share_promille).toBe(600)
    expect(list.data[0].acquisition_cost_ore).toBe(1_000_000)
  })

  it('cross-bolag-isolering: shareholder från bolag A syns inte i bolag B', () => {
    createShareholder(db, {
      company_id: companyAId,
      name: 'Anna',
      share_promille: 1000,
    })
    const listB = listShareholders(db, companyBId)
    expect(listB.success).toBe(true)
    if (listB.success) expect(listB.data).toEqual([])
  })

  it('sorterar störst andel först, sedan namn', () => {
    createShareholder(db, {
      company_id: companyAId,
      name: 'Carl',
      share_promille: 100,
    })
    createShareholder(db, {
      company_id: companyAId,
      name: 'Anna',
      share_promille: 700,
    })
    createShareholder(db, {
      company_id: companyAId,
      name: 'Bertil',
      share_promille: 200,
    })
    const list = listShareholders(db, companyAId)
    expect(list.success).toBe(true)
    if (!list.success) return
    expect(list.data.map((s) => s.name)).toEqual(['Anna', 'Bertil', 'Carl'])
  })
})

describe('VS-159 validering', () => {
  it('avvisar tomt namn', () => {
    const r = createShareholder(db, {
      company_id: companyAId,
      name: '   ',
      share_promille: 500,
    })
    expect(r.success).toBe(false)
    if (!r.success) {
      expect(r.code).toBe('VALIDATION_ERROR')
      expect(r.field).toBe('name')
    }
  })

  it('avvisar share_promille < 0', () => {
    const r = createShareholder(db, {
      company_id: companyAId,
      name: 'X',
      share_promille: -1,
    })
    expect(r.success).toBe(false)
  })

  it('avvisar share_promille > 1000', () => {
    const r = createShareholder(db, {
      company_id: companyAId,
      name: 'X',
      share_promille: 1001,
    })
    expect(r.success).toBe(false)
  })

  it('avvisar negativ acquisition_cost_ore', () => {
    const r = createShareholder(db, {
      company_id: companyAId,
      name: 'X',
      share_promille: 100,
      acquisition_cost_ore: -1,
    })
    expect(r.success).toBe(false)
  })
})

describe('VS-159 promille-overflow', () => {
  it('blockerar create som skulle överstiga 1000 totalt', () => {
    createShareholder(db, {
      company_id: companyAId,
      name: 'Anna',
      share_promille: 700,
    })
    const r = createShareholder(db, {
      company_id: companyAId,
      name: 'Bertil',
      share_promille: 400,
    })
    expect(r.success).toBe(false)
    if (!r.success) {
      expect(r.code).toBe('VALIDATION_ERROR')
      expect(r.field).toBe('share_promille')
    }
  })

  it('tillåter exakt 1000 totalt', () => {
    createShareholder(db, {
      company_id: companyAId,
      name: 'Anna',
      share_promille: 700,
    })
    const r = createShareholder(db, {
      company_id: companyAId,
      name: 'Bertil',
      share_promille: 300,
    })
    expect(r.success).toBe(true)
  })

  it('cross-bolag: bolag B kan ha 1000 oavsett bolag A', () => {
    createShareholder(db, {
      company_id: companyAId,
      name: 'A',
      share_promille: 1000,
    })
    const r = createShareholder(db, {
      company_id: companyBId,
      name: 'B',
      share_promille: 1000,
    })
    expect(r.success).toBe(true)
  })
})

describe('VS-159 update', () => {
  it('uppdaterar namn och promille', () => {
    const c = createShareholder(db, {
      company_id: companyAId,
      name: 'Anna',
      share_promille: 500,
    })
    expect(c.success).toBe(true)
    if (!c.success) return

    const r = updateShareholder(db, {
      id: c.data.id,
      name: 'Anna B',
      share_promille: 600,
    })
    expect(r.success).toBe(true)

    const got = getShareholder(db, c.data.id)
    expect(got.success).toBe(true)
    if (got.success && got.data) {
      expect(got.data.name).toBe('Anna B')
      expect(got.data.share_promille).toBe(600)
    }
  })

  it('update-overflow exkluderar egen rad', () => {
    const a = createShareholder(db, {
      company_id: companyAId,
      name: 'A',
      share_promille: 700,
    })
    expect(a.success).toBe(true)
    if (!a.success) return
    const b = createShareholder(db, {
      company_id: companyAId,
      name: 'B',
      share_promille: 300,
    })
    expect(b.success).toBe(true)

    // Ändra A från 700 → 600 är OK (totalt 900, går inte över 1000)
    const ok = updateShareholder(db, { id: a.data.id, share_promille: 600 })
    expect(ok.success).toBe(true)

    // Ändra A till 800 är inte OK (totalt skulle bli 1100)
    const bad = updateShareholder(db, { id: a.data.id, share_promille: 800 })
    expect(bad.success).toBe(false)
  })

  it('update på okänt id → NOT_FOUND', () => {
    const r = updateShareholder(db, { id: 99999, name: 'X' })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.code).toBe('NOT_FOUND')
  })
})

describe('VS-159 delete', () => {
  it('raderar och listan blir tom', () => {
    const c = createShareholder(db, {
      company_id: companyAId,
      name: 'X',
      share_promille: 500,
    })
    expect(c.success).toBe(true)
    if (!c.success) return

    const r = deleteShareholder(db, c.data.id)
    expect(r.success).toBe(true)

    const list = listShareholders(db, companyAId)
    expect(list.success).toBe(true)
    if (list.success) expect(list.data).toEqual([])
  })

  it('delete på okänt id → NOT_FOUND', () => {
    const r = deleteShareholder(db, 99999)
    expect(r.success).toBe(false)
    if (!r.success) expect(r.code).toBe('NOT_FOUND')
  })
})

describe('VS-159 sumShareholderPromille', () => {
  it('returnerar 0 + 0 när tomt', () => {
    const r = sumShareholderPromille(db, companyAId)
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.totalPromille).toBe(0)
      expect(r.data.count).toBe(0)
    }
  })

  it('summerar korrekt över flera ägare', () => {
    createShareholder(db, {
      company_id: companyAId,
      name: 'A',
      share_promille: 500,
    })
    createShareholder(db, {
      company_id: companyAId,
      name: 'B',
      share_promille: 300,
    })
    const r = sumShareholderPromille(db, companyAId)
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.totalPromille).toBe(800)
      expect(r.data.count).toBe(2)
    }
  })
})
