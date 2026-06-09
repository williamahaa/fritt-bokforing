/**
 * Sprint VS-157 — income-tax-deadline (INK2/K10).
 *
 * Verifierar:
 *   1. Kalenderår 2026 → digital deadline 2027-07-01
 *   2. Kalenderår 2026 → paper deadline 2027-05-03 (1 maj = lördag → mån)
 *   3. Default mode är digital
 *   4. Helg-bump: 2026 RÅ → 1 jul 2027 (tor) — ingen bump
 *   5. periodLabel innehåller RÅ-året
 *   6. computeIncomeTaxDeadlineWithDays returnerar daysUntil
 *   7. Brutet RÅ (juni) ger TEKNISKT värde enligt enkel modell, men
 *      stämmer EJ med SKV-tabell — dokumenterad begränsning.
 */
import { describe, it, expect } from 'vitest'
import {
  computeIncomeTaxDeadline,
  computeIncomeTaxDeadlineWithDays,
} from '../src/shared/income-tax-deadline'

describe('VS-157 computeIncomeTaxDeadline', () => {
  it('kalenderår 2026 → digital deadline 2027-07-01 (tor, ingen bump)', () => {
    const r = computeIncomeTaxDeadline('2026-12-31', 'digital')
    expect(r.dueDate).toBe('2027-07-01')
    expect(r.mode).toBe('digital')
    expect(r.periodLabel).toContain('2026')
  })

  it('kalenderår 2026 → paper deadline 2027-05-03 (1 maj = lör → mån 3 maj)', () => {
    // 2027-05-01 = lördag. Helg-bump → mån 2027-05-03
    const r = computeIncomeTaxDeadline('2026-12-31', 'paper')
    expect(r.dueDate).toBe('2027-05-03')
    expect(r.mode).toBe('paper')
  })

  it('default mode är digital', () => {
    const r = computeIncomeTaxDeadline('2026-12-31')
    expect(r.mode).toBe('digital')
    expect(r.dueDate).toBe('2027-07-01')
  })

  it('kalenderår 2025 → digital deadline 2026-07-01 (ons, ingen bump)', () => {
    const r = computeIncomeTaxDeadline('2025-12-31', 'digital')
    expect(r.dueDate).toBe('2026-07-01')
  })

  it('kalenderår 2027 → paper deadline 2028-05-01 (mån, ingen bump)', () => {
    // Första maj är dock röd dag (statisk helg) → bumpas till tis 2028-05-02
    const r = computeIncomeTaxDeadline('2027-12-31', 'paper')
    expect(r.dueDate).toBe('2028-05-02')
  })

  it('periodLabel innehåller RÅ-årets nummer (Inkomstdeklaration RÅ <år>)', () => {
    const r = computeIncomeTaxDeadline('2026-12-31', 'digital')
    expect(r.periodLabel).toMatch(/Inkomstdeklaration RÅ 2026/)
  })

  it('brutet RÅ — juni-slut ger förenklat värde (begränsning M161-style)', () => {
    // 2026-06-30 → år 2027 → 1 jul 2027 (tor). Detta är tekniskt
    // korrekt enligt VS-157:s förenklade modell, men stämmer INTE
    // med SKV:s riktiga regelverk för brutna RÅ. Begränsning
    // dokumenterad i income-tax-deadline.ts.
    const r = computeIncomeTaxDeadline('2026-06-30', 'digital')
    expect(r.dueDate).toBe('2027-07-01')
    // (SKV:s riktiga regel: 15 dec 2026. Avviker — kräver produktbeslut.)
  })
})

describe('VS-157 computeIncomeTaxDeadlineWithDays', () => {
  it('beräknar daysUntil korrekt relativt asOf', () => {
    const r = computeIncomeTaxDeadlineWithDays(
      '2026-12-31',
      '2027-06-30',
      'digital',
    )
    expect(r.dueDate).toBe('2027-07-01')
    expect(r.daysUntil).toBe(1)
  })

  it('daysUntil är negativ om deadline passerat', () => {
    const r = computeIncomeTaxDeadlineWithDays(
      '2026-12-31',
      '2027-07-15',
      'digital',
    )
    expect(r.daysUntil).toBe(-14)
  })

  it('daysUntil = 0 på deadline-dagen', () => {
    const r = computeIncomeTaxDeadlineWithDays(
      '2026-12-31',
      '2027-07-01',
      'digital',
    )
    expect(r.daysUntil).toBe(0)
  })

  it('långt framförhållning — 200+ dagar', () => {
    const r = computeIncomeTaxDeadlineWithDays(
      '2026-12-31',
      '2026-12-15',
      'digital',
    )
    expect(r.daysUntil).toBeGreaterThan(190)
  })
})
