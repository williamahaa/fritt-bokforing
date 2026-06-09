import { describe, it, expect } from 'vitest'
import {
  netFromInclVatOre,
  buildQuickExpensePayload,
} from '../../../src/renderer/lib/build-quick-expense-payload'

describe('netFromInclVatOre — M131-anda heltalsaritmetik', () => {
  it('25% moms: 12500 inkl → 10000 netto', () => {
    expect(netFromInclVatOre(12500, 25)).toBe(10000)
  })

  it('12% moms: 11200 inkl → 10000 netto', () => {
    expect(netFromInclVatOre(11200, 12)).toBe(10000)
  })

  it('6% moms: 10600 inkl → 10000 netto', () => {
    expect(netFromInclVatOre(10600, 6)).toBe(10000)
  })

  it('0% moms: total = netto', () => {
    expect(netFromInclVatOre(10000, 0)).toBe(10000)
    expect(netFromInclVatOre(0, 0)).toBe(0)
  })

  it('avrundar till heltal ören (banker hanteras av öresutjämning M99)', () => {
    // 100 inkl 25% = 80,00 netto exakt
    expect(netFromInclVatOre(100, 25)).toBe(80)
    // 99 inkl 25% = 79,2 → 79
    expect(netFromInclVatOre(99, 25)).toBe(79)
  })

  it('kastar fel vid negativt belopp', () => {
    expect(() => netFromInclVatOre(-1, 25)).toThrow()
  })
})

describe('buildQuickExpensePayload', () => {
  const base = {
    fiscal_year_id: 1,
    expense_date: '2026-04-22',
    amount_incl_vat_ore: 12500,
    vat_rate_percent: 25,
    counterparty_id: 42,
    description: 'Office Supplies',
    account_number: '6110',
    vat_code_id: 3,
  }

  it('bygger single-line payload med quantity=1 (M130)', () => {
    const result = buildQuickExpensePayload(base)
    expect(result.lines).toHaveLength(1)
    expect(result.lines[0].quantity).toBe(1)
  })

  it('unit_price_ore = netto från total inkl moms', () => {
    const result = buildQuickExpensePayload(base)
    expect(result.lines[0].unit_price_ore).toBe(10000)
  })

  it('default payment_terms = 30 dagar → due_date', () => {
    const result = buildQuickExpensePayload(base)
    expect(result.payment_terms).toBe(30)
    expect(result.due_date).toBe('2026-05-22')
  })

  it('custom payment_terms speglas i due_date', () => {
    const result = buildQuickExpensePayload({ ...base, payment_terms: 14 })
    expect(result.payment_terms).toBe(14)
    expect(result.due_date).toBe('2026-05-06')
  })

  it('supplier_invoice_number defaultar till null', () => {
    const result = buildQuickExpensePayload(base)
    expect(result.supplier_invoice_number).toBeNull()
  })

  it('supplier_invoice_number propageras när satt', () => {
    const result = buildQuickExpensePayload({
      ...base,
      supplier_invoice_number: 'F-12345',
    })
    expect(result.supplier_invoice_number).toBe('F-12345')
  })

  it('description speglas på både header och line', () => {
    const result = buildQuickExpensePayload(base)
    expect(result.description).toBe('Office Supplies')
    expect(result.lines[0].description).toBe('Office Supplies')
  })

  it('account_number och vat_code_id propageras till linjen', () => {
    const result = buildQuickExpensePayload(base)
    expect(result.lines[0].account_number).toBe('6110')
    expect(result.lines[0].vat_code_id).toBe(3)
  })

  it('notes default tom-sträng (server förväntar string, ej null)', () => {
    const result = buildQuickExpensePayload(base)
    expect(result.notes).toBe('')
  })
})
