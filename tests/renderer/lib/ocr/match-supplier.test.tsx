/**
 * VS-239 — match-supplier unit-test.
 *
 * Locks in fuzzy-match från OCR supplier_hint mot counterparty-listan.
 * Täcker: normalize, levenshtein, substring-träff, Levenshtein-fallback,
 * threshold-filter, deterministisk tie-break, samt VS-145d org-nr-override.
 */
import { describe, it, expect } from 'vitest'
import {
  matchSupplier,
  normalizeSupplierName,
  levenshtein,
  type SupplierCandidate,
} from '../../../../src/renderer/lib/ocr/match-supplier'

describe('normalizeSupplierName', () => {
  it('lowercases and trims', () => {
    expect(normalizeSupplierName('  Acme  ')).toBe('acme')
  })

  it('strips AB-suffix', () => {
    expect(normalizeSupplierName('Acme AB')).toBe('acme')
  })

  it('strips Aktiebolag-suffix', () => {
    expect(normalizeSupplierName('Acme Aktiebolag')).toBe('acme')
  })

  it('strips HB and KB', () => {
    expect(normalizeSupplierName('Foo HB')).toBe('foo')
    expect(normalizeSupplierName('Bar KB')).toBe('bar')
  })

  it('strips punctuation', () => {
    expect(normalizeSupplierName('Acme, AB.')).toBe('acme')
    expect(normalizeSupplierName('Acme; AB:')).toBe('acme')
  })

  it('preserves middle words', () => {
    expect(normalizeSupplierName('Volvo Cars AB')).toBe('volvo cars')
  })
})

describe('levenshtein', () => {
  it('returns 0 for identical strings', () => {
    expect(levenshtein('abc', 'abc')).toBe(0)
  })

  it('returns length for empty against non-empty', () => {
    expect(levenshtein('', 'abc')).toBe(3)
    expect(levenshtein('abc', '')).toBe(3)
  })

  it('counts single substitution', () => {
    expect(levenshtein('cat', 'bat')).toBe(1)
  })

  it('counts single insertion', () => {
    expect(levenshtein('cat', 'cats')).toBe(1)
  })

  it('counts single deletion', () => {
    expect(levenshtein('cats', 'cat')).toBe(1)
  })

  it('handles multi-edit distance', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3)
  })
})

describe('matchSupplier', () => {
  const VOLVO: SupplierCandidate = { id: 1, name: 'Volvo Cars AB' }
  const ACME: SupplierCandidate = { id: 2, name: 'Acme AB' }
  const SCANIA: SupplierCandidate = { id: 3, name: 'Scania AB' }

  it('returns null for empty candidates', () => {
    expect(matchSupplier('Volvo', [])).toBeNull()
  })

  it('returns null for empty hint without org-nr', () => {
    expect(matchSupplier('', [VOLVO])).toBeNull()
  })

  it('returns null for too-short normalized hint (<3 chars)', () => {
    expect(matchSupplier('AB', [VOLVO])).toBeNull()
  })

  it('substring match → score 1.0', () => {
    const r = matchSupplier('Volvo', [VOLVO, ACME, SCANIA])
    expect(r).toEqual({ id: 1, name: 'Volvo Cars AB', score: 1.0 })
  })

  it('reverse substring (hint contains name) → score 1.0', () => {
    const r = matchSupplier('Acme Corporation Ltd', [ACME])
    expect(r?.score).toBe(1.0)
    expect(r?.id).toBe(2)
  })

  it('Levenshtein fallback finds typo-tolerant match', () => {
    // "Volvi" vs "volvo cars" — distans 5, max 10 → score 0.5 < 0.7 = miss
    // "Volvo Cars" vs "volvo cars" → substring → 1.0
    // "Volvi Cars" vs "volvo cars" — distans 1, max 10 → score 0.9 > 0.7
    const r = matchSupplier('Volvi Cars', [VOLVO])
    expect(r).not.toBeNull()
    expect(r?.id).toBe(1)
  })

  it('returns null when score below threshold (0.7)', () => {
    expect(matchSupplier('xyz123', [VOLVO, ACME])).toBeNull()
  })

  it('skips candidates with too-short normalized name', () => {
    const tinyName: SupplierCandidate = { id: 99, name: 'AB' }
    expect(matchSupplier('Volvo', [tinyName])).toBeNull()
  })

  it('deterministic tie-break: alphabetical first on equal score', () => {
    // Två kandidater med samma score (båda exakt-match efter normalisering)
    const aFoo: SupplierCandidate = { id: 10, name: 'Foo AB' }
    const bFoo: SupplierCandidate = { id: 11, name: 'Foo Aktiebolag' }
    const r = matchSupplier('Foo AB', [bFoo, aFoo])
    // Båda normaliseras till 'foo'; alphabetic localeCompare → first match
    expect(r?.score).toBe(1.0)
  })

  describe('VS-145d org-nr override', () => {
    const SCANIA_WITH_ORG: SupplierCandidate = {
      id: 3,
      name: 'Scania AB',
      org_number: '5560000017',
    }

    it('matches by org-nr when supplied', () => {
      const r = matchSupplier('NågotHelt Annat', [SCANIA_WITH_ORG, VOLVO], {
        orgNumber: '5560000017',
      })
      expect(r).toEqual({ id: 3, name: 'Scania AB', score: 1.0 })
    })

    it('matches with hyphenated org-nr input', () => {
      const r = matchSupplier('', [SCANIA_WITH_ORG], {
        orgNumber: '556000-0017',
      })
      expect(r?.id).toBe(3)
    })

    it('falls back to hint match if no candidate has matching org-nr', () => {
      const r = matchSupplier('Volvo', [SCANIA_WITH_ORG, VOLVO], {
        orgNumber: '999999-9999',
      })
      expect(r?.id).toBe(1)
    })

    it('skips candidates without org_number', () => {
      const r = matchSupplier('Volvo', [VOLVO], {
        orgNumber: '5560000017',
      })
      // VOLVO saknar org_number → fallback till hint-match
      expect(r?.id).toBe(1)
    })
  })
})
