/**
 * VS-240 — extract-receipt-fields unit-test.
 *
 * OCR-helpers för kvitto-fält (amount, date, supplier_hint, org_number).
 * Testar happy path för svenska format + threshold-confidence-gating.
 */
import { describe, it, expect } from 'vitest'
import {
  extractAmountKr,
  extractDate,
  extractSupplierHint,
  extractReceiptFields,
} from '../../../../src/renderer/lib/ocr/extract-receipt-fields'

describe('extractAmountKr', () => {
  it('returnerar confidence 0 för tom text', () => {
    expect(extractAmountKr('')).toEqual({ confidence: 0 })
    expect(extractAmountKr('   ')).toEqual({ confidence: 0 })
  })

  it('parser svensk decimal-komma med Total-keyword (100% confidence)', () => {
    const r = extractAmountKr('Total: 123,50 kr')
    expect(r.value).toBe(123.5)
    expect(r.confidence).toBe(100)
  })

  it('parser tusentalsavgränsare med Summa-keyword', () => {
    const r = extractAmountKr('Summa: 1 234,50 kr')
    expect(r.value).toBe(1234.5)
    expect(r.confidence).toBe(100)
  })

  it('parser amerikansk punkt-decimal', () => {
    const r = extractAmountKr('Att betala: 99.95 kr')
    expect(r.value).toBe(99.95)
    expect(r.confidence).toBe(100)
  })

  it('80% confidence vid currency utan keyword', () => {
    const r = extractAmountKr('99,50 kr')
    expect(r.value).toBe(99.5)
    expect(r.confidence).toBe(80)
  })

  it('väljer största när flera kandidater (totalsumma typiskt störst)', () => {
    const text = 'Vara A 50,00 kr\nVara B 75,00 kr\nTotal: 125,00 kr'
    const r = extractAmountKr(text)
    expect(r.value).toBe(125)
  })

  it('skippar rena heltal utan keyword/currency (org-nr-skydd)', () => {
    expect(extractAmountKr('5560360793')).toEqual({ confidence: 0 })
  })

  it('skippar belopp över 10M kr (osannolik kvittosumma)', () => {
    expect(extractAmountKr('Total: 50 000 000 kr')).toEqual({ confidence: 0 })
  })

  it(':-suffix (gammal svensk-stil)', () => {
    const r = extractAmountKr('99:- ')
    expect(r.value).toBe(99)
  })
})

describe('extractDate', () => {
  it('returnerar confidence 0 för tom text', () => {
    expect(extractDate('')).toEqual({ confidence: 0 })
  })

  it('ISO-format med Datum-keyword', () => {
    const r = extractDate('Datum: 2026-05-03')
    expect(r).toEqual({ value: '2026-05-03', confidence: 100 })
  })

  it('slash-format dd/mm/yyyy', () => {
    const r = extractDate('Datum: 03/05/2026')
    expect(r.value).toBe('2026-05-03')
  })

  it('punkt-format dd.mm.yyyy', () => {
    const r = extractDate('Datum: 03.05.2026')
    expect(r.value).toBe('2026-05-03')
  })

  it('svenskt månadsnamn (lång form)', () => {
    const r = extractDate('Datum: 3 maj 2026')
    expect(r.value).toBe('2026-05-03')
  })

  it('svenskt månadsnamn (kort form med punkt)', () => {
    const r = extractDate('Datum: 3 okt. 2026')
    expect(r.value).toBe('2026-10-03')
  })

  it('80% confidence utan Datum-keyword', () => {
    const r = extractDate('Köp 2026-05-03 i kassan')
    expect(r.value).toBe('2026-05-03')
    expect(r.confidence).toBe(80)
  })

  it('avvisar omöjliga datum (32 maj)', () => {
    expect(extractDate('Datum: 2026-05-32')).toEqual({ confidence: 0 })
  })

  it('avvisar år utanför 1900-2100', () => {
    expect(extractDate('Datum: 1899-05-03')).toEqual({ confidence: 0 })
  })

  it('hanterar 2-siffrigt år som 20xx', () => {
    const r = extractDate('Datum: 03/05/26')
    expect(r.value).toBe('2026-05-03')
  })

  it('keyworded match föredras före tidigare i texten', () => {
    const text = 'Generated 2025-01-01\nDatum: 2026-05-03'
    const r = extractDate(text)
    expect(r.value).toBe('2026-05-03')
  })
})

describe('extractSupplierHint', () => {
  it('returnerar confidence 0 för tom text', () => {
    expect(extractSupplierHint('')).toEqual({ confidence: 0 })
  })

  it('första non-empty rad är leverantörsnamn', () => {
    const r = extractSupplierHint('Volvo Cars AB\nGöteborg\nVara A 50 kr')
    expect(r).toEqual({ value: 'Volvo Cars AB', confidence: 80 })
  })

  it('skippar rader med bara siffror/skiljetecken', () => {
    const r = extractSupplierHint('123-456\nVolvo Cars AB')
    expect(r.value).toBe('Volvo Cars AB')
  })

  it('skippar amount-keyword-rader', () => {
    const r = extractSupplierHint('Total: 99 kr\nVolvo Cars AB')
    expect(r.value).toBe('Volvo Cars AB')
  })

  it('skippar gatuadress (gatan/vägen/torget som hela ord + siffra)', () => {
    // Word-boundary regex kräver att adress-suffix är ett standalone ord
    const r = extractSupplierHint('Norra gatan 5\nVolvo Cars AB')
    expect(r.value).toBe('Volvo Cars AB')
  })

  it('skippar org-nr-format', () => {
    const r = extractSupplierHint('556036-0793\nVolvo Cars AB')
    expect(r.value).toBe('Volvo Cars AB')
  })

  it('trunkerar långa rader till 60 chars', () => {
    const long = 'A'.repeat(80)
    const r = extractSupplierHint(long)
    expect(r.value?.length).toBe(60)
  })

  it('skippar för korta rader (<3 chars)', () => {
    expect(extractSupplierHint('AB\nVo\nVolvo')).toEqual({
      value: 'Volvo',
      confidence: 80,
    })
  })
})

describe('extractReceiptFields (composed)', () => {
  const RECEIPT = `Volvo Cars AB
Org-nr: 556036-0793
Storgatan 5, Göteborg

Datum: 2026-05-03

Vara A 50,00 kr
Vara B 75,00 kr
Total: 125,00 kr`

  it('extraherar alla fält vid hög OCR-confidence', () => {
    const r = extractReceiptFields(RECEIPT, 95)
    expect(r.amount_kr).toBe(125)
    expect(r.date).toBe('2026-05-03')
    expect(r.supplier_hint).toBe('Volvo Cars AB')
    expect(r.org_number).toBe('556036-0793')
    expect(r.confidence).toBe(95)
  })

  it('threshold-gate: low ocrConfidence dropper alla fält', () => {
    const r = extractReceiptFields(RECEIPT, 50)
    expect(r.amount_kr).toBeUndefined()
    expect(r.date).toBeUndefined()
    expect(r.supplier_hint).toBeUndefined()
    expect(r.org_number).toBeUndefined()
    expect(r.confidence).toBe(50)
  })

  it('per-fält gating: keyworded amount passar 70-threshold även vid 70 ocr', () => {
    const r = extractReceiptFields(RECEIPT, 70)
    expect(r.amount_kr).toBe(125) // 100 ∧ 70 = 70 ≥ 70
    expect(r.confidence).toBe(70)
  })

  it('tom text → bara confidence-fält', () => {
    const r = extractReceiptFields('', 95)
    expect(r).toEqual({ confidence: 95 })
  })
})
