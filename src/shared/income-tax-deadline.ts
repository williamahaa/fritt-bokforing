/**
 * Inkomstdeklarations-deadline-utility (Sprint VS-157).
 *
 * Beräknar deadline för INK2 (aktiebolagets inkomstdeklaration) och K10
 * (bilaga för fåmansbolag). K10 lämnas tillsammans med INK2 → samma
 * deadline.
 *
 * **Förenklad modell — se begränsning nedan.**
 *
 * Default per ROADMAP-VS-153:
 *   - 'digital' (default): 1 juli året efter fiscal_year_end's år
 *   - 'paper':              1 maj  året efter fiscal_year_end's år
 *
 * Helger/röda dagar: bumpas till nästa vardag (samma helg-bump som
 * VS-115b/VS-129).
 *
 * **Begränsning — brutet räkenskapsår.** Skatteverket har en mer
 * komplicerad tabell beroende på exakt månad RÅ slutar:
 *
 *   | RÅ slutar     | INK2 digital deadline |
 *   |---------------|-----------------------|
 *   | jan–apr       | 1 nov samma år         |
 *   | maj–jun       | 15 dec samma år        |
 *   | jul–aug       | 1 mar år+1             |
 *   | sep–dec       | 1 jul år+1             |
 *
 * Denna utility implementerar **bara** "sep–dec → 1 jul år+1"-regeln
 * (som täcker det vanligaste fallet — kalenderår). Brutna räkenskapsår
 * som slutar jan–aug ger deadline-värden som inte stämmer med SKV-
 * reglerna. Detta dokumenteras explicit och utvidgning kräver
 * produktbeslut (verifiering av exakta SKV-månadsgränser).
 *
 * Konsumeras av VS-158 push-notif INK2/K10.
 */

import { bumpToNextWorkday } from './vat-deadline'

function pad2(n: number): string {
  return n.toString().padStart(2, '0')
}

function isoDate(year: number, month1Indexed: number, day: number): string {
  return `${year}-${pad2(month1Indexed)}-${pad2(day)}`
}

function daysBetween(fromIso: string, toIso: string): number {
  const f = new Date(`${fromIso}T00:00:00Z`).getTime()
  const t = new Date(`${toIso}T00:00:00Z`).getTime()
  return Math.round((t - f) / (24 * 60 * 60 * 1000))
}

export type IncomeTaxFilingMode = 'digital' | 'paper'

export interface IncomeTaxDeadlineResult {
  /** Deadline-datum (ISO yyyy-mm-dd, helg-bumpad). */
  dueDate: string
  /** Mode som användes (echo). */
  mode: IncomeTaxFilingMode
  /** Kort etikett: "Inkomstdeklaration RÅ 2026". */
  periodLabel: string
}

export interface IncomeTaxDeadlineWithDays extends IncomeTaxDeadlineResult {
  /** Antal hela dagar kvar relativt asOf. Negativ om passerat. */
  daysUntil: number
}

/**
 * Beräknar INK2/K10-deadline från räkenskapsårets slutdatum.
 *
 * @param fiscalYearEnd ISO yyyy-mm-dd för RÅ-slut.
 * @param mode  'digital' (default, 1 juli år+1) eller 'paper' (1 maj år+1).
 */
export function computeIncomeTaxDeadline(
  fiscalYearEnd: string,
  mode: IncomeTaxFilingMode = 'digital',
): IncomeTaxDeadlineResult {
  const fyEnd = new Date(`${fiscalYearEnd}T00:00:00Z`)
  const fyEndYear = fyEnd.getUTCFullYear()
  const filingMonth = mode === 'digital' ? 7 : 5
  const formal = isoDate(fyEndYear + 1, filingMonth, 1)
  return {
    dueDate: bumpToNextWorkday(formal),
    mode,
    periodLabel: `Inkomstdeklaration RÅ ${fyEndYear}`,
  }
}

/**
 * Som `computeIncomeTaxDeadline` men inkluderar `daysUntil` relativt
 * asOf. För notifier-bruk (VS-158).
 */
export function computeIncomeTaxDeadlineWithDays(
  fiscalYearEnd: string,
  asOf: string,
  mode: IncomeTaxFilingMode = 'digital',
): IncomeTaxDeadlineWithDays {
  const base = computeIncomeTaxDeadline(fiscalYearEnd, mode)
  return {
    ...base,
    daysUntil: daysBetween(asOf, base.dueDate),
  }
}
