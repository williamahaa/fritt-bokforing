/**
 * VS-242 — bank-accounts BAS-konstanter.
 *
 * Locks in BAS 2014-värdena för bank/likvida konton. Drift i dessa
 * påverkar payment-bookings, fees, och bank-reconciliation.
 */
import { describe, it, expect } from 'vitest'
import {
  BANK_KASSA,
  BANK_PLUSGIRO,
  BANK_FORETAGSKONTO,
  BANK_ACCOUNTS,
} from '../../src/shared/bank-accounts'

describe('bank-account constants', () => {
  it('BANK_KASSA = 1910', () => {
    expect(BANK_KASSA).toBe('1910')
  })

  it('BANK_PLUSGIRO = 1920', () => {
    expect(BANK_PLUSGIRO).toBe('1920')
  })

  it('BANK_FORETAGSKONTO = 1930', () => {
    expect(BANK_FORETAGSKONTO).toBe('1930')
  })

  it('BANK_ACCOUNTS innehåller alla tre bank-konton', () => {
    expect(BANK_ACCOUNTS).toEqual(['1910', '1920', '1930'])
  })

  it('BANK_ACCOUNTS är read-only (as const)', () => {
    // TypeScript-nivå: as const garanterar readonly tuple-typen.
    // Runtime-nivå: vi förväntar inget runtime-strict, bara type-strict.
    expect(BANK_ACCOUNTS.length).toBe(3)
  })

  it('alla bank-konton är i klass 19 (likvida medel)', () => {
    for (const acct of BANK_ACCOUNTS) {
      expect(acct).toMatch(/^19/)
    }
  })
})
