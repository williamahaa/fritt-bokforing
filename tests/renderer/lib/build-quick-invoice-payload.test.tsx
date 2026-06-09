import { describe, it, expect } from 'vitest'
import { buildQuickInvoicePayload } from '../../../src/renderer/lib/build-quick-invoice-payload'

describe('buildQuickInvoicePayload', () => {
  const base = {
    fiscal_year_id: 1,
    counterparty_id: 42,
    invoice_date: '2026-04-22',
    description: 'Konsulttimmar mars',
    unit_price_ore: 100000,
    vat_code_id: 1,
  }

  it('bygger single-line payload', () => {
    const result = buildQuickInvoicePayload(base)
    expect(result.lines).toHaveLength(1)
  })

  it('default quantity = 1 (matcher konsultfakturering)', () => {
    const result = buildQuickInvoicePayload(base)
    expect(result.lines[0].quantity).toBe(1)
  })

  it('fraktionell quantity tillåts (M130: invoice quantity = REAL)', () => {
    const result = buildQuickInvoicePayload({ ...base, quantity: 1.5 })
    expect(result.lines[0].quantity).toBe(1.5)
  })

  it('default payment_terms = 30 → due_date', () => {
    const result = buildQuickInvoicePayload(base)
    expect(result.payment_terms).toBe(30)
    expect(result.due_date).toBe('2026-05-22')
  })

  it('custom payment_terms', () => {
    const result = buildQuickInvoicePayload({ ...base, payment_terms: 10 })
    expect(result.payment_terms).toBe(10)
    expect(result.due_date).toBe('2026-05-02')
  })

  it('product_id null på linjen (freeform-rad)', () => {
    const result = buildQuickInvoicePayload(base)
    expect(result.lines[0].product_id).toBeNull()
  })

  it('account_number default null (server resolverar)', () => {
    const result = buildQuickInvoicePayload(base)
    expect(result.lines[0].account_number).toBeNull()
  })

  it('account_number propageras när satt (counterparty.default_revenue_account)', () => {
    const result = buildQuickInvoicePayload({ ...base, account_number: '3010' })
    expect(result.lines[0].account_number).toBe('3010')
  })

  it('notes default null', () => {
    const result = buildQuickInvoicePayload(base)
    expect(result.notes).toBeNull()
  })
})
