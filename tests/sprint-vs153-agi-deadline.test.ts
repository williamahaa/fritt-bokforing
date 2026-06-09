/**
 * Sprint VS-153 — agi-deadline-utility (enhetstester).
 *
 * AGI = Skatteverkets arbetsgivardeklaration. Deadline = 12:e i månaden
 * efter löneutbetalning, helg-bumpad till nästa vardag.
 */
import { describe, it, expect } from 'vitest'
import {
  computeAgiDeadline,
  computeNextAgiDeadline,
} from '../src/shared/agi-deadline'

describe('VS-153 computeAgiDeadline — enkel månad+år-input', () => {
  it('lön april 2026 → deadline 12 maj 2026 (tisdag, ingen bump)', () => {
    expect(computeAgiDeadline(2026, 4)).toBe('2026-05-12')
  })

  it('lön december 2026 → deadline 12 jan 2027 (årsskifte)', () => {
    expect(computeAgiDeadline(2026, 12)).toBe('2027-01-12')
  })

  it('lön augusti 2026 → 12 sep är lördag → bumpas till mån 14 sep', () => {
    // 2026-09-12 = lör. Helg-bump → mån 14 sep.
    expect(computeAgiDeadline(2026, 8)).toBe('2026-09-14')
  })

  it('lön mars 2026 → 12 april är söndag → bumpas till mån 13 april', () => {
    expect(computeAgiDeadline(2026, 3)).toBe('2026-04-13')
  })

  it('lön november 2026 → 12 december är lördag → mån 14 dec', () => {
    expect(computeAgiDeadline(2026, 11)).toBe('2026-12-14')
  })
})

describe('VS-153 computeNextAgiDeadline — relativt asOf', () => {
  it('asOf 2026-04-15 → nästa deadline = mars-lön (12/4 sön → 13/4)', () => {
    // 13 april < 15 april → mars-deadline har redan passerat. Nästa
    // är april-lön (deadline 12 maj 2026).
    const r = computeNextAgiDeadline('2026-04-15')
    expect(r.dueDate).toBe('2026-05-12')
    expect(r.periodLabel).toBe('april 2026')
    expect(r.daysUntil).toBe(27)
  })

  it('asOf 2026-04-13 (deadline-dagen) ger den deadline, inte nästa', () => {
    const r = computeNextAgiDeadline('2026-04-13')
    expect(r.dueDate).toBe('2026-04-13')
    expect(r.periodLabel).toBe('mars 2026')
    expect(r.daysUntil).toBe(0)
  })

  it('asOf 2026-04-12 (lördagen FÖRE bumpad mån) ger fortfarande mars-deadline', () => {
    // 12 april = sön, deadline bumpad till 13 april (mån). asOf=12/4 →
    // ännu inte passerat → mars-perioden är fortfarande aktuell.
    const r = computeNextAgiDeadline('2026-04-12')
    expect(r.dueDate).toBe('2026-04-13')
    expect(r.periodLabel).toBe('mars 2026')
    expect(r.daysUntil).toBe(1)
  })

  it('asOf 2026-12-30 → januari 2027-deadline (eller tidigare ej passerat)', () => {
    // November-deadline = 14 dec 2026 (passerat). December-deadline
    // = 12 jan 2027. Det är nästa.
    const r = computeNextAgiDeadline('2026-12-30')
    expect(r.dueDate).toBe('2027-01-12')
    expect(r.periodLabel).toBe('december 2026')
    expect(r.daysUntil).toBe(13)
  })

  it('returnerar alltid en framtida deadline (säkerhetsnät)', () => {
    const r = computeNextAgiDeadline('2026-01-01')
    expect(r.daysUntil).toBeGreaterThanOrEqual(0)
  })
})
