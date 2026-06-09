/**
 * Sprint VS-155 — payroll-rates (svenska arbetsgivaravgifter).
 *
 * Verifierar:
 *   1. Standardsats för normal-anställd
 *   2. Reducerad sats (reducedYoung-flagga)
 *   3. Pensionärsats (66+ år)
 *   4. Pensionär överskuggar reducedYoung-flaggan
 *   5. Heltalsaritmetik via basis-points (ingen float-drift)
 *   6. Edge cases: 0 öre, exakt 66 år, 65 år, 67 år
 *   7. Validering: negativa belopp, fraktionella öre
 */
import { describe, it, expect } from 'vitest'
import {
  getEmployerContributionRate,
  getEmployerContributionOre,
  getContributionCategory,
  PAYROLL_RATES,
} from '../src/shared/payroll-rates'

describe('VS-155 getEmployerContributionRate', () => {
  it('standard 31.42% för 40-åring 2026', () => {
    expect(
      getEmployerContributionRate({ birthYear: 1986, year: 2026 }),
    ).toBeCloseTo(0.3142, 4)
  })

  it('standard 31.42% när reducedYoung=false explicit', () => {
    expect(
      getEmployerContributionRate({
        birthYear: 2005,
        year: 2026,
        reducedYoung: false,
      }),
    ).toBeCloseTo(0.3142, 4)
  })

  it('reducerad 19.73% när reducedYoung=true för ung anställd', () => {
    expect(
      getEmployerContributionRate({
        birthYear: 2005,
        year: 2026,
        reducedYoung: true,
      }),
    ).toBeCloseTo(0.1973, 4)
  })

  it('pensionärsats 10.21% för 66+ år (66 år exakt)', () => {
    // Född 1960, avgiftsår 2026 → 66 år
    expect(
      getEmployerContributionRate({ birthYear: 1960, year: 2026 }),
    ).toBeCloseTo(0.1021, 4)
  })

  it('pensionärsats 10.21% för 80-åring', () => {
    expect(
      getEmployerContributionRate({ birthYear: 1946, year: 2026 }),
    ).toBeCloseTo(0.1021, 4)
  })

  it('standard 31.42% för 65-åring (precis under tröskel)', () => {
    expect(
      getEmployerContributionRate({ birthYear: 1961, year: 2026 }),
    ).toBeCloseTo(0.3142, 4)
  })

  it('pensionär överskuggar reducedYoung-flaggan', () => {
    // Logisk omöjlighet i praktiken men testar prioritetsordningen
    expect(
      getEmployerContributionRate({
        birthYear: 1955,
        year: 2026,
        reducedYoung: true,
      }),
    ).toBeCloseTo(0.1021, 4)
  })
})

describe('VS-155 getEmployerContributionOre — heltalsaritmetik', () => {
  it('30 000 kr brutto × 31.42% = 9 426 kr (942 600 öre)', () => {
    // 3000000 öre × 0.3142 = 942600 öre exakt
    expect(
      getEmployerContributionOre(3_000_000, { birthYear: 1986, year: 2026 }),
    ).toBe(942_600)
  })

  it('1 öre × 31.42% avrundas till 0 öre', () => {
    expect(getEmployerContributionOre(1, { birthYear: 1986, year: 2026 })).toBe(
      0,
    )
  })

  it('0 öre brutto → 0 öre arb.giv.avg', () => {
    expect(getEmployerContributionOre(0, { birthYear: 1986, year: 2026 })).toBe(
      0,
    )
  })

  it('reducerad 19.73% för 22-åring 2026', () => {
    // 2500000 öre (25 000 kr) × 0.1973 = 493250 öre
    const result = getEmployerContributionOre(2_500_000, {
      birthYear: 2004,
      year: 2026,
      reducedYoung: true,
    })
    expect(result).toBe(493_250)
  })

  it('pensionärsats 10.21% på 20 000 kr', () => {
    // 2000000 öre × 0.1021 = 204200 öre
    expect(
      getEmployerContributionOre(2_000_000, { birthYear: 1955, year: 2026 }),
    ).toBe(204_200)
  })

  it('avrundar korrekt vid bråk-öre via Math.round', () => {
    // 1234567 × 3142 / 10000 = 387900.9514 → 387901
    expect(
      getEmployerContributionOre(1_234_567, { birthYear: 1986, year: 2026 }),
    ).toBe(387_901)
  })

  it('kastar fel vid fraktionella öre', () => {
    expect(() =>
      getEmployerContributionOre(100.5, { birthYear: 1986, year: 2026 }),
    ).toThrow(/heltal/)
  })

  it('kastar fel vid negativa belopp', () => {
    expect(() =>
      getEmployerContributionOre(-100, { birthYear: 1986, year: 2026 }),
    ).toThrow(/negativt/)
  })
})

describe('VS-155 getContributionCategory', () => {
  it('returnerar "standard" för normal-anställd', () => {
    expect(getContributionCategory({ birthYear: 1986, year: 2026 })).toBe(
      'standard',
    )
  })

  it('returnerar "reduced_young" när flaggan är satt', () => {
    expect(
      getContributionCategory({
        birthYear: 2005,
        year: 2026,
        reducedYoung: true,
      }),
    ).toBe('reduced_young')
  })

  it('returnerar "pensioner" för 66+ år', () => {
    expect(getContributionCategory({ birthYear: 1955, year: 2026 })).toBe(
      'pensioner',
    )
  })
})

describe('VS-155 PAYROLL_RATES konstanter', () => {
  it('exponerar de tre satserna', () => {
    expect(PAYROLL_RATES.STANDARD_RATE).toBeCloseTo(0.3142, 4)
    expect(PAYROLL_RATES.REDUCED_YOUNG_RATE).toBeCloseTo(0.1973, 4)
    expect(PAYROLL_RATES.PENSIONER_RATE).toBeCloseTo(0.1021, 4)
  })
})
