/**
 * VS-237 — period-mapping unit-test.
 *
 * mapDateRangeToPeriod är en pure-funktion som mappar en date-range
 * till en exakt fiscal-period. Returnerar null vid spann över flera
 * perioder eller utanför alla perioder. Locks in lexikografisk ISO-
 * 8601-jämförelse (YYYY-MM-DD).
 */
import { describe, it, expect } from 'vitest'
import {
  mapDateRangeToPeriod,
  type PeriodLike,
} from '../../../src/renderer/lib/period-mapping'

const PERIODS: PeriodLike[] = [
  {
    id: 1,
    period_number: 1,
    start_date: '2026-01-01',
    end_date: '2026-01-31',
  },
  {
    id: 2,
    period_number: 2,
    start_date: '2026-02-01',
    end_date: '2026-02-28',
  },
  {
    id: 3,
    period_number: 3,
    start_date: '2026-03-01',
    end_date: '2026-03-31',
  },
]

describe('mapDateRangeToPeriod', () => {
  it('exakt match inom en period', () => {
    expect(mapDateRangeToPeriod('2026-01-01', '2026-01-31', PERIODS)).toEqual({
      periodId: 1,
      periodNumber: 1,
    })
  })

  it('partiell range inom en period', () => {
    expect(mapDateRangeToPeriod('2026-02-10', '2026-02-20', PERIODS)).toEqual({
      periodId: 2,
      periodNumber: 2,
    })
  })

  it('returnerar null vid spann över flera perioder', () => {
    expect(mapDateRangeToPeriod('2026-01-15', '2026-02-15', PERIODS)).toBeNull()
  })

  it('returnerar null vid range som börjar före alla perioder', () => {
    expect(mapDateRangeToPeriod('2025-12-15', '2026-01-15', PERIODS)).toBeNull()
  })

  it('returnerar null vid range som slutar efter alla perioder', () => {
    expect(mapDateRangeToPeriod('2026-03-15', '2026-04-15', PERIODS)).toBeNull()
  })

  it('returnerar null vid tom periods-array', () => {
    expect(mapDateRangeToPeriod('2026-01-01', '2026-01-31', [])).toBeNull()
  })

  it('returnerar null vid tom from-sträng', () => {
    expect(mapDateRangeToPeriod('', '2026-01-31', PERIODS)).toBeNull()
  })

  it('returnerar null vid tom to-sträng', () => {
    expect(mapDateRangeToPeriod('2026-01-01', '', PERIODS)).toBeNull()
  })

  it('boundary: from = period.start_date, to = period.end_date', () => {
    expect(mapDateRangeToPeriod('2026-03-01', '2026-03-31', PERIODS)).toEqual({
      periodId: 3,
      periodNumber: 3,
    })
  })

  it('boundary: from < period.start_date med 1 dag → null', () => {
    expect(mapDateRangeToPeriod('2026-01-31', '2026-02-01', PERIODS)).toBeNull()
  })

  it('single-day range → period match', () => {
    expect(mapDateRangeToPeriod('2026-02-15', '2026-02-15', PERIODS)).toEqual({
      periodId: 2,
      periodNumber: 2,
    })
  })

  it('lexikografisk ISO-8601-jämförelse fungerar för månadsskiften', () => {
    // '2026-01-31' < '2026-02-01' < '2026-02-28' lexikografiskt korrekt
    expect(mapDateRangeToPeriod('2026-02-28', '2026-02-28', PERIODS)).toEqual({
      periodId: 2,
      periodNumber: 2,
    })
  })
})
