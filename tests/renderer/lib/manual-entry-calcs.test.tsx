/**
 * VS-237 — manual-entry-calcs unit-test.
 *
 * Helpers används i ManualEntryForm för D/K-totaler och balanserings-
 * label. Pure-funktioner — testbara utan render. Locks in beteende
 * inkl. svensk decimal-format (komma → punkt) via parseSwedishAmount.
 */
import { describe, it, expect } from 'vitest'
import {
  calculateManualEntryTotals,
  formatDiffLabel,
} from '../../../src/renderer/lib/manual-entry-calcs'
import type { ManualEntryLineForm } from '../../../src/renderer/lib/form-schemas/manual-entry'

function line(
  partial: Partial<ManualEntryLineForm> = {},
): ManualEntryLineForm {
  return {
    key: 'k1',
    accountNumber: '',
    debitKr: '',
    creditKr: '',
    description: '',
    ...partial,
  }
}

describe('calculateManualEntryTotals', () => {
  it('empty lines → all zero', () => {
    const r = calculateManualEntryTotals([])
    expect(r).toEqual({ totalDebit: 0, totalCredit: 0, diff: 0 })
  })

  it('single line debit-only', () => {
    const r = calculateManualEntryTotals([line({ debitKr: '100' })])
    expect(r.totalDebit).toBe(10000) // ören
    expect(r.totalCredit).toBe(0)
    expect(r.diff).toBe(10000)
  })

  it('balanced D=K → diff 0', () => {
    const r = calculateManualEntryTotals([
      line({ debitKr: '100', creditKr: '0' }),
      line({ debitKr: '0', creditKr: '100' }),
    ])
    expect(r.totalDebit).toBe(10000)
    expect(r.totalCredit).toBe(10000)
    expect(r.diff).toBe(0)
  })

  it('parses svensk decimal-komma', () => {
    const r = calculateManualEntryTotals([
      line({ debitKr: '12,50', creditKr: '12,50' }),
    ])
    expect(r.totalDebit).toBe(1250)
    expect(r.totalCredit).toBe(1250)
    expect(r.diff).toBe(0)
  })

  it('strippar tusentalsavgränsare (whitespace)', () => {
    const r = calculateManualEntryTotals([
      line({ debitKr: '1 234,56' }),
    ])
    expect(r.totalDebit).toBe(123456)
  })

  it('positive diff = debet > kredit', () => {
    const r = calculateManualEntryTotals([
      line({ debitKr: '100', creditKr: '50' }),
    ])
    expect(r.diff).toBe(5000)
  })

  it('negative diff = kredit > debet', () => {
    const r = calculateManualEntryTotals([
      line({ debitKr: '50', creditKr: '100' }),
    ])
    expect(r.diff).toBe(-5000)
  })

  it('hanterar tom sträng som 0', () => {
    const r = calculateManualEntryTotals([line({ debitKr: '', creditKr: '' })])
    expect(r.totalDebit).toBe(0)
    expect(r.totalCredit).toBe(0)
  })

  it('hanterar oparsbar sträng som 0 (parseSwedishAmount NaN-fallback)', () => {
    const r = calculateManualEntryTotals([line({ debitKr: 'abc' })])
    expect(r.totalDebit).toBe(0)
  })
})

describe('formatDiffLabel', () => {
  it('diff 0 → balanced, tom text', () => {
    const r = formatDiffLabel(0)
    expect(r).toEqual({ text: '', balanced: true })
  })

  it('positiv diff → "debet > kredit", inte balanserad', () => {
    const r = formatDiffLabel(100)
    expect(r).toEqual({ text: 'debet > kredit', balanced: false })
  })

  it('negativ diff → "kredit > debet", inte balanserad', () => {
    const r = formatDiffLabel(-100)
    expect(r).toEqual({ text: 'kredit > debet', balanced: false })
  })

  it('mycket små diffar (1 öre) räknas som obalanserade', () => {
    expect(formatDiffLabel(1).balanced).toBe(false)
    expect(formatDiffLabel(-1).balanced).toBe(false)
  })
})
