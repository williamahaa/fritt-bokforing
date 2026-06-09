/**
 * Sprint VS-155 — Svenska arbetsgivaravgifter (socialavgifter).
 *
 * Pure-funktioner för 2025/2026 års satser. Konsumeras av
 * VS-154 lön-bokföringsmall.
 *
 * Default-satser (per ROADMAP-VS-153):
 *
 *   - 31.42%  Standardsats — anställda födda 1960 eller senare
 *   - 19.73%  Reducerad sats — under 26 år vid första anställning
 *             (Växa-stöd / liknande riktade nedsättningar)
 *   - 10.21%  Pensionärer 66+ — endast ålderspensionsavgift
 *              (åldersgräns infördes 2023 → personer födda 1939+
 *              som fyllt 66 omfattas, dvs. 66+ år vid avgiftsåret)
 *
 * **Begränsningar:** Detta är en *förenklad* modell. Det finns flera
 * varianter (Växa-stöd har tidsbegränsning, regional nedsättning för
 * stödområde A, sjömansavtal m.m.). För komplexa fall ska revisor
 * verifiera. Satser uppdateras årligen via PR (skv.se → Skatter och
 * arbetsgivaravgifter → Belopp och procent).
 *
 * Strukturen är öppnad för framtida settings-tabell (om vi vill låta
 * användaren lagra egna satser per bolag/år) — men v1 är hårdkodade
 * konstanter för 2025/2026.
 */

export type ContributionCategory = 'standard' | 'reduced_young' | 'pensioner'

export interface ContributionRateInput {
  /** Födelseår (4-siffrigt, t.ex. 1985). */
  birthYear: number
  /** Avgiftsåret (året då lönen utbetalas, t.ex. 2026). */
  year: number
  /**
   * Optionell flagga: true om personen omfattas av reducerad sats för
   * unga (Växa-stöd / första anställning, etc.). Default false.
   * Reducerad sats kräver explicit val — gissas inte från ålder ensam.
   */
  reducedYoung?: boolean
}

interface RateRow {
  /** Decimal-sats, t.ex. 0.3142 = 31.42%. */
  rate: number
  /** Basis-points × 10000 (heltalsrepresentation av rate, 31.42% → 3142). */
  rateBp10k: number
  category: ContributionCategory
}

const STANDARD_RATE = 0.3142
const REDUCED_YOUNG_RATE = 0.1973
const PENSIONER_RATE = 0.1021

/**
 * Returnerar arbetsgivaravgiftens decimal-sats för en anställd.
 *
 * Beslutsordning (i fallande prioritet):
 *   1. Pensionär (66+ år vid avgiftsåret) → PENSIONER_RATE
 *   2. reducedYoung=true → REDUCED_YOUNG_RATE
 *   3. Övriga → STANDARD_RATE
 */
export function getEmployerContributionRate(
  input: ContributionRateInput,
): number {
  return resolveRateRow(input).rate
}

/**
 * Beräknar arbetsgivaravgiften i ören baserat på bruttolönen i ören.
 *
 * Heltalsaritmetik: rate uttrycks som basis-points × 10000 (31.42% →
 * 3142) och multipliceras med grossOre, sedan delas med 10000 och
 * avrundas. Detta undviker float-drift som annars uppstår vid
 * `grossOre * 0.3142`.
 */
export function getEmployerContributionOre(
  grossOre: number,
  input: ContributionRateInput,
): number {
  if (!Number.isInteger(grossOre)) {
    throw new Error('grossOre måste vara heltal (öre)')
  }
  if (grossOre < 0) {
    throw new Error('grossOre får inte vara negativt')
  }
  const row = resolveRateRow(input)
  return Math.round((grossOre * row.rateBp10k) / 10000)
}

/**
 * Returnerar kategorin (för UI-visning, audit, eller logga).
 */
export function getContributionCategory(
  input: ContributionRateInput,
): ContributionCategory {
  return resolveRateRow(input).category
}

function resolveRateRow(input: ContributionRateInput): RateRow {
  const age = input.year - input.birthYear
  if (age >= 66) {
    return {
      rate: PENSIONER_RATE,
      rateBp10k: Math.round(PENSIONER_RATE * 10000),
      category: 'pensioner',
    }
  }
  if (input.reducedYoung === true) {
    return {
      rate: REDUCED_YOUNG_RATE,
      rateBp10k: Math.round(REDUCED_YOUNG_RATE * 10000),
      category: 'reduced_young',
    }
  }
  return {
    rate: STANDARD_RATE,
    rateBp10k: Math.round(STANDARD_RATE * 10000),
    category: 'standard',
  }
}

/**
 * Konstanter exporterade för test- och UI-bruk.
 */
export const PAYROLL_RATES = {
  STANDARD_RATE,
  REDUCED_YOUNG_RATE,
  PENSIONER_RATE,
} as const
