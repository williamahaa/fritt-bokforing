/**
 * VS-242 — vat-accounts BAS-konstanter.
 *
 * Locks in BAS 2014-värdena för moms-konton. Drift påverkar
 * VAT-rapport, faktura-bokföring, och kostnads-bokföring.
 */
import { describe, it, expect } from 'vitest'
import {
  VAT_OUT_25_ACCOUNT,
  VAT_OUT_12_ACCOUNT,
  VAT_OUT_6_ACCOUNT,
  VAT_IN_ACCOUNT,
  VAT_OUTGOING_ACCOUNTS,
  ALL_VAT_ACCOUNTS,
} from '../../src/shared/vat-accounts'

describe('vat-account constants', () => {
  it('utgående moms 25% = 2610', () => {
    expect(VAT_OUT_25_ACCOUNT).toBe('2610')
  })

  it('utgående moms 12% = 2620', () => {
    expect(VAT_OUT_12_ACCOUNT).toBe('2620')
  })

  it('utgående moms 6% = 2630', () => {
    expect(VAT_OUT_6_ACCOUNT).toBe('2630')
  })

  it('ingående moms = 2640', () => {
    expect(VAT_IN_ACCOUNT).toBe('2640')
  })

  it('VAT_OUTGOING_ACCOUNTS innehåller alla 3 utgående konton', () => {
    expect(VAT_OUTGOING_ACCOUNTS).toEqual(['2610', '2620', '2630'])
  })

  it('ALL_VAT_ACCOUNTS innehåller alla 4 moms-konton', () => {
    expect(ALL_VAT_ACCOUNTS).toEqual(['2610', '2620', '2630', '2640'])
  })

  it('alla moms-konton är i klass 26', () => {
    for (const acct of ALL_VAT_ACCOUNTS) {
      expect(acct).toMatch(/^26/)
    }
  })

  it('VAT_IN_ACCOUNT inte i VAT_OUTGOING_ACCOUNTS', () => {
    expect(VAT_OUTGOING_ACCOUNTS).not.toContain(VAT_IN_ACCOUNT)
  })
})
