/**
 * Sprint VS-158 — income-tax-deadline-notifier (enhetstester).
 *
 * Verifierar:
 *   1. shouldNotifyIncomeTax-eskalering 30/14/7
 *   2. Idempotens — samma nivå triggar inte två gånger
 *   3. incomeTaxNotifKey har income_tax_-prefix (isolerat från VAT/AGI)
 *   4. findLastNotifiedIncomeTaxLevel hanterar mest akut nivå
 *   5. buildIncomeTaxNotificationContent — sv-SE-text
 */
import { describe, it, expect } from 'vitest'
import {
  shouldNotifyIncomeTax,
  incomeTaxNotifKey,
  findLastNotifiedIncomeTaxLevel,
  buildIncomeTaxNotificationContent,
} from '../src/main/services/income-tax-deadline-notifier'

describe('VS-158 shouldNotifyIncomeTax — 30/14/7-eskalering', () => {
  it('inget när daysUntil > 30', () => {
    expect(
      shouldNotifyIncomeTax({ daysUntil: 60, lastNotifiedLevel: null }),
    ).toEqual({ trigger: false, level: null })
    expect(
      shouldNotifyIncomeTax({ daysUntil: 31, lastNotifiedLevel: null }),
    ).toEqual({ trigger: false, level: null })
  })

  it('triggar level 30 vid daysUntil === 30 utan tidigare', () => {
    expect(
      shouldNotifyIncomeTax({ daysUntil: 30, lastNotifiedLevel: null }),
    ).toEqual({ trigger: true, level: 30 })
  })

  it('triggar level 30 i [15..30] om inget tidigare', () => {
    for (const d of [15, 20, 25, 30]) {
      expect(
        shouldNotifyIncomeTax({ daysUntil: d, lastNotifiedLevel: null }),
      ).toEqual({ trigger: true, level: 30 })
    }
  })

  it('triggar inte level 30 igen om redan triggat', () => {
    expect(
      shouldNotifyIncomeTax({ daysUntil: 20, lastNotifiedLevel: 30 }),
    ).toEqual({ trigger: false, level: null })
  })

  it('triggar level 14 vid daysUntil === 14', () => {
    expect(
      shouldNotifyIncomeTax({ daysUntil: 14, lastNotifiedLevel: 30 }),
    ).toEqual({ trigger: true, level: 14 })
  })

  it('triggar level 14 även när inget tidigare (sent-start hopp)', () => {
    expect(
      shouldNotifyIncomeTax({ daysUntil: 10, lastNotifiedLevel: null }),
    ).toEqual({ trigger: true, level: 14 })
  })

  it('triggar level 7 vid passerad deadline (negativt)', () => {
    expect(
      shouldNotifyIncomeTax({ daysUntil: -3, lastNotifiedLevel: 14 }),
    ).toEqual({ trigger: true, level: 7 })
  })

  it('hela kedjan 30 → 14 → 7 triggas i ordning', () => {
    let last: 30 | 14 | 7 | null = null
    const triggered: number[] = []
    for (let d = 30; d >= 0; d--) {
      const r = shouldNotifyIncomeTax({ daysUntil: d, lastNotifiedLevel: last })
      if (r.trigger && r.level !== null) {
        triggered.push(r.level)
        last = r.level
      }
    }
    expect(triggered).toEqual([30, 14, 7])
  })
})

describe('VS-158 incomeTaxNotifKey + findLastNotifiedIncomeTaxLevel', () => {
  it('incomeTaxNotifKey har stabilt format med income_tax_-prefix', () => {
    expect(incomeTaxNotifKey(42, '2027-07-01', 30)).toBe(
      'income_tax_notif_42_2027-07-01_30',
    )
  })

  it('isolerar från VAT/AGI-keys', () => {
    const settings = {
      'vat_notif_1_2027-07-01_7': '1',
      'agi_notif_1_2027-07-01_7': '1',
      'income_tax_notif_1_2027-07-01_30': '1',
    }
    expect(findLastNotifiedIncomeTaxLevel(settings, 1, '2027-07-01')).toBe(30)
  })

  it('returnerar mest akut nivå när flera markerade (7 < 14 < 30)', () => {
    const settings = {
      'income_tax_notif_1_2027-07-01_30': '1',
      'income_tax_notif_1_2027-07-01_14': '1',
    }
    expect(findLastNotifiedIncomeTaxLevel(settings, 1, '2027-07-01')).toBe(14)
  })

  it('null när ingen är markerad', () => {
    expect(findLastNotifiedIncomeTaxLevel({}, 1, '2027-07-01')).toBeNull()
  })
})

describe('VS-158 buildIncomeTaxNotificationContent', () => {
  it('singularis "dag" vid 1 dag', () => {
    const c = buildIncomeTaxNotificationContent({
      companyId: 1,
      companyName: 'Acme AB',
      deadlineIso: '2027-07-01',
      daysUntil: 1,
      level: 7,
      periodLabel: 'Inkomstdeklaration RÅ 2026',
    })
    expect(c.title).toContain('1 dag —')
    expect(c.title).not.toContain('1 dagar')
    expect(c.title).toContain('Acme AB')
    expect(c.body).toContain('INK2/K10')
    expect(c.body).toContain('2027-07-01')
  })

  it('plural "dagar" vid 30 dagar', () => {
    const c = buildIncomeTaxNotificationContent({
      companyId: 1,
      companyName: 'Acme AB',
      deadlineIso: '2027-07-01',
      daysUntil: 30,
      level: 30,
      periodLabel: 'Inkomstdeklaration RÅ 2026',
    })
    expect(c.title).toContain('30 dagar')
  })

  it('passerad deadline har egen titel', () => {
    const c = buildIncomeTaxNotificationContent({
      companyId: 1,
      companyName: 'Acme AB',
      deadlineIso: '2027-07-01',
      daysUntil: -7,
      level: 7,
      periodLabel: 'Inkomstdeklaration RÅ 2026',
    })
    expect(c.title).toContain('passerat')
  })
})
