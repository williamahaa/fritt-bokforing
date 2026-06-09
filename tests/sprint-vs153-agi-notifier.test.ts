/**
 * Sprint VS-153 — agi-deadline-notifier (enhetstester).
 *
 * Verifierar AGI-prefixerade keys och content-builder. shouldNotify-
 * eskaleringen är delad med VS-142 och har egna tester där.
 */
import { describe, it, expect } from 'vitest'
import {
  agiNotifKey,
  findLastNotifiedAgiLevel,
  buildAgiNotificationContent,
} from '../src/main/services/agi-deadline-notifier'

describe('VS-153 agiNotifKey + findLastNotifiedAgiLevel', () => {
  it('agiNotifKey har stabilt format med agi_-prefix', () => {
    expect(agiNotifKey(42, '2026-05-12', 7)).toBe('agi_notif_42_2026-05-12_7')
  })

  it('isolerar AGI-keys från VAT-keys', () => {
    const settings = {
      'vat_notif_1_2026-05-26_1': '1',
      'agi_notif_1_2026-05-12_7': '1',
    }
    // Endast AGI-keyn räknas i AGI-finder.
    expect(findLastNotifiedAgiLevel(settings, 1, '2026-05-12')).toBe(7)
    // VAT-deadline-datum med AGI-finder → null.
    expect(findLastNotifiedAgiLevel(settings, 1, '2026-05-26')).toBeNull()
  })

  it('returnerar mest akut nivå när flera markerade', () => {
    const settings = {
      'agi_notif_1_2026-05-12_7': '1',
      'agi_notif_1_2026-05-12_3': '1',
    }
    expect(findLastNotifiedAgiLevel(settings, 1, '2026-05-12')).toBe(3)
  })

  it('returnerar null när inget markerat', () => {
    expect(findLastNotifiedAgiLevel({}, 1, '2026-05-12')).toBeNull()
  })
})

describe('VS-153 buildAgiNotificationContent', () => {
  it('singularis "dag" vid 1 dag', () => {
    const c = buildAgiNotificationContent({
      companyId: 1,
      companyName: 'Acme AB',
      deadlineIso: '2026-05-12',
      daysUntil: 1,
      level: 1,
      periodLabel: 'april 2026',
    })
    expect(c.title).toContain('1 dag —')
    expect(c.title).not.toContain('1 dagar')
    expect(c.title).toContain('AGI')
    expect(c.title).toContain('Acme AB')
    expect(c.body).toContain('april 2026')
    expect(c.body).toContain('2026-05-12')
  })

  it('plural "dagar" vid 7 dagar', () => {
    const c = buildAgiNotificationContent({
      companyId: 1,
      companyName: 'Acme AB',
      deadlineIso: '2026-05-12',
      daysUntil: 7,
      level: 7,
      periodLabel: 'april 2026',
    })
    expect(c.title).toContain('7 dagar')
  })

  it('passerad deadline har egen titel', () => {
    const c = buildAgiNotificationContent({
      companyId: 1,
      companyName: 'Acme AB',
      deadlineIso: '2026-05-12',
      daysUntil: -3,
      level: 1,
      periodLabel: 'april 2026',
    })
    expect(c.title).toContain('passerat')
    expect(c.title).toContain('AGI')
  })
})
