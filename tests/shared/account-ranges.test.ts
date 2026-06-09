/**
 * VS-241 — account-ranges klass-helpers.
 *
 * BAS-kontoplanens klass 1-2 = balans, 3-8 = resultat. Locks in
 * isBalanceSheetAccount + isIncomeStatementAccount för 4- OCH 5-siffriga
 * konton (M98-kompatibel — använder första siffra, ej lexikografisk
 * jämförelse).
 */
import { describe, it, expect } from 'vitest'
import {
  BALANCE_SHEET_CLASS_MIN,
  BALANCE_SHEET_CLASS_MAX,
  INCOME_STATEMENT_CLASS_MIN,
  INCOME_STATEMENT_CLASS_MAX,
  isBalanceSheetAccount,
  isIncomeStatementAccount,
  BALANCE_SHEET_SQL_RANGE,
} from '../../src/shared/account-ranges'

describe('class constants', () => {
  it('balansräkning: 1000-2999', () => {
    expect(BALANCE_SHEET_CLASS_MIN).toBe(1000)
    expect(BALANCE_SHEET_CLASS_MAX).toBe(2999)
  })

  it('resultaträkning: 3000-8999', () => {
    expect(INCOME_STATEMENT_CLASS_MIN).toBe(3000)
    expect(INCOME_STATEMENT_CLASS_MAX).toBe(8999)
  })
})

describe('isBalanceSheetAccount', () => {
  it('klass 1 (tillgångar) → true', () => {
    expect(isBalanceSheetAccount('1000')).toBe(true)
    expect(isBalanceSheetAccount('1930')).toBe(true)
    expect(isBalanceSheetAccount('1999')).toBe(true)
  })

  it('klass 2 (skulder + eget kapital) → true', () => {
    expect(isBalanceSheetAccount('2000')).toBe(true)
    expect(isBalanceSheetAccount('2440')).toBe(true)
    expect(isBalanceSheetAccount('2999')).toBe(true)
  })

  it('klass 3 (intäkter) → false', () => {
    expect(isBalanceSheetAccount('3000')).toBe(false)
    expect(isBalanceSheetAccount('3740')).toBe(false)
  })

  it('klass 4-8 (kostnader/finansiella/extraordinära) → false', () => {
    expect(isBalanceSheetAccount('4000')).toBe(false)
    expect(isBalanceSheetAccount('5000')).toBe(false)
    expect(isBalanceSheetAccount('6570')).toBe(false)
    expect(isBalanceSheetAccount('7010')).toBe(false)
    expect(isBalanceSheetAccount('8999')).toBe(false)
  })

  it('5-siffriga underkonton — robust mot lexikografisk drift', () => {
    expect(isBalanceSheetAccount('19305')).toBe(true)
    expect(isBalanceSheetAccount('29999')).toBe(true)
    expect(isBalanceSheetAccount('39999')).toBe(false)
  })
})

describe('isIncomeStatementAccount', () => {
  it('klass 3 (intäkter) → true', () => {
    expect(isIncomeStatementAccount('3000')).toBe(true)
    expect(isIncomeStatementAccount('3740')).toBe(true)
    expect(isIncomeStatementAccount('3999')).toBe(true)
  })

  it('klass 4-8 → true', () => {
    expect(isIncomeStatementAccount('4000')).toBe(true)
    expect(isIncomeStatementAccount('6570')).toBe(true)
    expect(isIncomeStatementAccount('7010')).toBe(true)
    expect(isIncomeStatementAccount('8999')).toBe(true)
  })

  it('klass 1-2 → false', () => {
    expect(isIncomeStatementAccount('1930')).toBe(false)
    expect(isIncomeStatementAccount('2440')).toBe(false)
  })

  it('klass 9 (om existerar — utanför normalt BAS) → false', () => {
    expect(isIncomeStatementAccount('9000')).toBe(false)
  })

  it('klass 0 (utanför BAS) → false', () => {
    expect(isIncomeStatementAccount('0000')).toBe(false)
  })

  it('5-siffriga underkonton', () => {
    expect(isIncomeStatementAccount('30000')).toBe(true)
    expect(isIncomeStatementAccount('89999')).toBe(true)
    expect(isIncomeStatementAccount('19305')).toBe(false)
  })
})

describe('BALANCE_SHEET_SQL_RANGE', () => {
  it('innehåller numerisk CAST + range BETWEEN 1000 AND 2999', () => {
    expect(BALANCE_SHEET_SQL_RANGE).toContain('CAST(')
    expect(BALANCE_SHEET_SQL_RANGE).toContain('AS INTEGER')
    expect(BALANCE_SHEET_SQL_RANGE).toContain('BETWEEN 1000 AND 2999')
  })

  it('använder SUBSTR med padding (M98-pattern)', () => {
    expect(BALANCE_SHEET_SQL_RANGE).toContain("|| '0000'")
    expect(BALANCE_SHEET_SQL_RANGE).toContain('SUBSTR(')
  })
})
