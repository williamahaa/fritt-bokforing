/**
 * VS-238 — extract-org-number unit-test.
 *
 * Locks in svensk org-nr-extraction från OCR-text + Luhn-validering.
 * Testar både happy path (Volvo: 5560360793, 0% kontrollsiffra-issue),
 * regex-edge-cases (utan bindestreck, omgivande siffror), och
 * normalize-helpern.
 */
import { describe, it, expect } from 'vitest'
import {
  extractOrgNumber,
  isValidSwedishOrgNumber,
  normalizeOrgNumber,
} from '../../../../src/renderer/lib/ocr/extract-org-number'

// Volvo Cars AB: 556036-0793 — välkänt giltigt org-nr.
const VOLVO = '5560360793'
const VOLVO_FORMATTED = '556036-0793'

// Modifiera sista siffran för att bryta Luhn-summan (3 → 4).
const VOLVO_INVALID = '5560360794'

describe('isValidSwedishOrgNumber', () => {
  it('accepts valid Volvo org-nr (Luhn check)', () => {
    expect(isValidSwedishOrgNumber(VOLVO)).toBe(true)
  })

  it('rejects invalid checksum', () => {
    expect(isValidSwedishOrgNumber(VOLVO_INVALID)).toBe(false)
  })

  it('rejects shorter strings', () => {
    expect(isValidSwedishOrgNumber('123456789')).toBe(false)
  })

  it('rejects longer strings', () => {
    expect(isValidSwedishOrgNumber('12345678901')).toBe(false)
  })

  it('rejects non-digit strings', () => {
    expect(isValidSwedishOrgNumber('556036-079A')).toBe(false)
    expect(isValidSwedishOrgNumber('abc1234567')).toBe(false)
  })

  it('rejects empty string', () => {
    expect(isValidSwedishOrgNumber('')).toBe(false)
  })
})

describe('extractOrgNumber', () => {
  it('extracts org-nr with hyphen from text', () => {
    const r = extractOrgNumber(`Leverantör: Volvo (${VOLVO_FORMATTED})`)
    expect(r).toEqual({ value: VOLVO_FORMATTED, confidence: 100 })
  })

  it('extracts org-nr without hyphen and normalizes', () => {
    const r = extractOrgNumber(`Org-nr: ${VOLVO}`)
    expect(r).toEqual({ value: VOLVO_FORMATTED, confidence: 100 })
  })

  it('skips invalid Luhn candidates and finds next valid', () => {
    const text = `Foo ${VOLVO_INVALID} bar ${VOLVO_FORMATTED} baz`
    const r = extractOrgNumber(text)
    expect(r).toEqual({ value: VOLVO_FORMATTED, confidence: 100 })
  })

  it('returns confidence 0 if no candidate matches Luhn', () => {
    expect(extractOrgNumber(`Org: ${VOLVO_INVALID}`)).toEqual({ confidence: 0 })
  })

  it('returns confidence 0 for empty text', () => {
    expect(extractOrgNumber('')).toEqual({ confidence: 0 })
    expect(extractOrgNumber('   ')).toEqual({ confidence: 0 })
  })

  it('returns confidence 0 for text without any 10-digit sequence', () => {
    expect(extractOrgNumber('hello world')).toEqual({ confidence: 0 })
  })

  it('does not match 11+ digit sequences (negative lookbehind/ahead)', () => {
    // 11-digit-sekvens (e.g. felaktigt OCR) ska INTE plocka 10 av dem
    expect(extractOrgNumber(`12${VOLVO}`)).toEqual({ confidence: 0 })
    expect(extractOrgNumber(`${VOLVO}45`)).toEqual({ confidence: 0 })
  })

  it('handles multiple candidates and returns first valid', () => {
    // Två giltiga: tidigare i texten vinner
    const text = `${VOLVO_FORMATTED} och senare ${VOLVO_FORMATTED}`
    const r = extractOrgNumber(text)
    expect(r.value).toBe(VOLVO_FORMATTED)
    expect(r.confidence).toBe(100)
  })

  it('regex state resets between calls (lastIndex bug skydd)', () => {
    // Anropa två gånger — andra anropet ska inte missa pga lastIndex
    extractOrgNumber(`Foo ${VOLVO_FORMATTED}`)
    const r2 = extractOrgNumber(`Bar ${VOLVO_FORMATTED}`)
    expect(r2).toEqual({ value: VOLVO_FORMATTED, confidence: 100 })
  })
})

describe('normalizeOrgNumber', () => {
  it('formats 10-digit string with hyphen', () => {
    expect(normalizeOrgNumber(VOLVO)).toBe(VOLVO_FORMATTED)
  })

  it('preserves already-formatted input', () => {
    expect(normalizeOrgNumber(VOLVO_FORMATTED)).toBe(VOLVO_FORMATTED)
  })

  it('strips non-digit characters', () => {
    expect(normalizeOrgNumber('556 036-0793')).toBe(VOLVO_FORMATTED)
    expect(normalizeOrgNumber('556.036.0793')).toBe(VOLVO_FORMATTED)
  })

  it('does NOT validate Luhn — returns format even for invalid checksum', () => {
    // Konsumenten kan välja att Luhn-validera separat
    expect(normalizeOrgNumber(VOLVO_INVALID)).toBe('556036-0794')
  })

  it('returns null for too few digits', () => {
    expect(normalizeOrgNumber('123456789')).toBeNull()
  })

  it('returns null for too many digits', () => {
    expect(normalizeOrgNumber('12345678901')).toBeNull()
  })

  it('returns null for null/undefined/empty', () => {
    expect(normalizeOrgNumber(null)).toBeNull()
    expect(normalizeOrgNumber(undefined)).toBeNull()
    expect(normalizeOrgNumber('')).toBeNull()
  })
})
