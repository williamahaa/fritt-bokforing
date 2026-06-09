import { describe, it, expect } from 'vitest'
import {
  ACCRUAL_TYPES,
  TYPE_LABELS,
  TYPE_BADGE,
  kronorToOre,
} from '../../../../src/renderer/components/accruals/accrual-constants'

describe('ACCRUAL_TYPES', () => {
  it('innehåller fyra K2-godkända typer', () => {
    expect(ACCRUAL_TYPES.map((t) => t.value)).toEqual([
      'prepaid_expense',
      'accrued_expense',
      'prepaid_income',
      'accrued_income',
    ])
  })

  it('alla labels är icke-tomma svenska strängar', () => {
    for (const t of ACCRUAL_TYPES) {
      expect(t.label.length).toBeGreaterThan(0)
      // Innehåller minst ett svenskt ord (validering: inte engelska "expense" etc.)
      expect(t.label).toMatch(/[åäö]|kostnad|intäkt/i)
    }
  })
})

describe('TYPE_LABELS — derived map', () => {
  it('mappar varje value till sitt label', () => {
    expect(TYPE_LABELS.prepaid_expense).toBe('Förutbetald kostnad')
    expect(TYPE_LABELS.accrued_income).toBe('Upplupen intäkt')
  })

  it('är konsistent med ACCRUAL_TYPES', () => {
    for (const t of ACCRUAL_TYPES) {
      expect(TYPE_LABELS[t.value]).toBe(t.label)
    }
  })
})

describe('TYPE_BADGE — H+G-9 token-baserad färgmappning', () => {
  it('alla fyra typer har en badge-mappning', () => {
    for (const t of ACCRUAL_TYPES) {
      expect(TYPE_BADGE[t.value]).toBeDefined()
      expect(TYPE_BADGE[t.value].bg).toMatch(/^bg-(info|warning|brand|mint)-/)
      expect(TYPE_BADGE[t.value].text).toMatch(
        /^text-(info|warning|brand|mint)-/,
      )
    }
  })

  it('inga raw färger (red/green/blue) — token-coverage-skydd', () => {
    for (const v of Object.values(TYPE_BADGE)) {
      expect(v.bg).not.toMatch(/red|green|blue|amber|emerald/)
      expect(v.text).not.toMatch(/red|green|blue|amber|emerald/)
    }
  })
})

describe('kronorToOre — F-TT-006-skydd', () => {
  it('hanterar svensk komma-notation', () => {
    expect(kronorToOre('99,50')).toBe(9950)
  })

  it('hanterar punkt', () => {
    expect(kronorToOre('99.50')).toBe(9950)
  })

  it('hanterar mellanslag som tusentalsavgränsare', () => {
    expect(kronorToOre('1 234,56')).toBe(123456)
  })

  it('returnerar 0 vid ogiltig input', () => {
    expect(kronorToOre('abc')).toBe(0)
    expect(kronorToOre('')).toBe(0)
  })

  it('avrundar till heltal ören', () => {
    expect(kronorToOre('0.005')).toBe(1) // banker's: round(0.5) = 1
    expect(kronorToOre('0.004')).toBe(0)
  })
})
