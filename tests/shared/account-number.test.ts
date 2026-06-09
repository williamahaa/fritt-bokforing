/**
 * VS-241 — account-number numerisk komparator.
 *
 * F4/M98-skydd: lexikografisk jämförelse bryter för 5-siffriga
 * underkonton. Detta test låser numerisk semantik.
 */
import { describe, it, expect } from 'vitest'
import { compareAccountNumbers } from '../../src/shared/account-number'

describe('compareAccountNumbers', () => {
  it('numerisk ordning för 4-siffriga konton', () => {
    expect(compareAccountNumbers('1930', '2440')).toBeLessThan(0)
    expect(compareAccountNumbers('2440', '1930')).toBeGreaterThan(0)
    expect(compareAccountNumbers('1930', '1930')).toBe(0)
  })

  it('5-siffriga underkonton sorteras numeriskt (F4-regression)', () => {
    // Lexikografiskt: "8999" > "30000" (felaktigt)
    // Numeriskt: 8999 < 30000 (korrekt)
    expect(compareAccountNumbers('8999', '30000')).toBeLessThan(0)
    expect(compareAccountNumbers('30000', '8999')).toBeGreaterThan(0)
  })

  it('underkonton till samma huvudkonto ordnas korrekt', () => {
    expect(compareAccountNumbers('30000', '39999')).toBeLessThan(0)
    expect(compareAccountNumbers('19305', '19306')).toBeLessThan(0)
  })

  it('mixed 4- och 5-siffriga konton', () => {
    expect(compareAccountNumbers('1930', '19305')).toBeLessThan(0)
    expect(compareAccountNumbers('19305', '1930')).toBeGreaterThan(0)
  })

  it('returnerar diff (inte bara -1/0/1) för stabilitet', () => {
    expect(compareAccountNumbers('1930', '2440')).toBe(-510)
    expect(compareAccountNumbers('2440', '1930')).toBe(510)
  })
})
