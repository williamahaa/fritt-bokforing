/**
 * AGI-deadline-utility (Sprint VS-153).
 *
 * Beräknar deadline för Skatteverkets arbetsgivardeklaration (AGI).
 * Regel: AGI ska lämnas in senast den 12:e i månaden EFTER
 * löneutbetalningsmånaden. Om 12:e infaller på helg/röd dag bumpas
 * deadline till nästa vardag (samma helg-bump-logik som VS-115b/129
 * för moms).
 *
 * Exempel:
 *   - Lön utbetald 2026-04-25 → deadline 2026-05-12.
 *   - Lön utbetald 2026-08-15 → deadline 2026-09-14 (12:e är lördag).
 *   - Lön utbetald 2026-12-20 → deadline 2027-01-12.
 *
 * Notifier (`agi-deadline-notifier.ts`) använder `computeNextAgiDeadline`
 * för att hitta NÄSTA kommande deadline relativt en asOf-dag —
 * eskalering 7/3/1 dagar innan, idempotens via settings-keys.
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

const SV_MONTHS = [
  'januari',
  'februari',
  'mars',
  'april',
  'maj',
  'juni',
  'juli',
  'augusti',
  'september',
  'oktober',
  'november',
  'december',
]

function monthName(idx0: number): string {
  return SV_MONTHS[((idx0 % 12) + 12) % 12]
}

function addMonths(
  year: number,
  month1Indexed: number,
  delta: number,
): { year: number; month: number } {
  const idx = month1Indexed - 1 + delta
  const yDelta = Math.floor(idx / 12)
  const m = ((idx % 12) + 12) % 12
  return { year: year + yDelta, month: m + 1 }
}

/**
 * AGI-deadline för en specifik löneutbetalningsmånad.
 *
 * @param salaryYear  Året löneutbetalningen skedde.
 * @param salaryMonth1Indexed  Månaden (1-12) löneutbetalningen skedde.
 * @returns ISO yyyy-mm-dd för deadline (helg-bumpad).
 */
export function computeAgiDeadline(
  salaryYear: number,
  salaryMonth1Indexed: number,
): string {
  const next = addMonths(salaryYear, salaryMonth1Indexed, 1)
  return bumpToNextWorkday(isoDate(next.year, next.month, 12))
}

export interface AgiDeadlineResult {
  /** Den löneutbetalningsmånad som AGI:n avser, t.ex. "april 2026". */
  periodLabel: string
  /** Deadline-datum (ISO yyyy-mm-dd, helg-bumpad). */
  dueDate: string
  /** Antal hela dagar kvar. Negativ om deadline passerats. */
  daysUntil: number
}

/**
 * Hittar NÄSTA kommande AGI-deadline relativt asOf.
 *
 * Modell: vi söker den löneutbetalningsmånad vars deadline (12:e i
 * efterföljande månad, helg-bumpad) ligger ≥ asOf, men där föregående
 * löneutbetalningsmånads deadline redan passerat. Linjär search bakåt
 * tills vi hittar den närmaste icke-passerade deadline.
 */
export function computeNextAgiDeadline(asOfIso: string): AgiDeadlineResult {
  const asOf = new Date(`${asOfIso}T00:00:00Z`)
  const asOfYear = asOf.getUTCFullYear()
  const asOfMonth1 = asOf.getUTCMonth() + 1

  // Börja på asOf:s månad. Om dess deadline (= 12:e månaden efter)
  // redan passerat, gå framåt. Annars: gå bakåt så långt vi kan utan
  // att hamna på passerad deadline.
  let salaryYear = asOfYear
  let salaryMonth = asOfMonth1
  for (let i = 0; i < 24; i++) {
    const due = computeAgiDeadline(salaryYear, salaryMonth)
    const days = daysBetween(asOfIso, due)
    if (days >= 0) {
      // Detta är en kommande deadline. Kolla om föregående månad också är
      // kommande — i så fall är den ännu närmare och rätt svar.
      const prev = addMonths(salaryYear, salaryMonth, -1)
      const prevDue = computeAgiDeadline(prev.year, prev.month)
      if (daysBetween(asOfIso, prevDue) >= 0) {
        salaryYear = prev.year
        salaryMonth = prev.month
        continue
      }
      return {
        periodLabel: `${monthName(salaryMonth - 1)} ${salaryYear}`,
        dueDate: due,
        daysUntil: days,
      }
    }
    // Deadline passerad — bumpa framåt.
    const next = addMonths(salaryYear, salaryMonth, 1)
    salaryYear = next.year
    salaryMonth = next.month
  }
  // Safety — bör aldrig nås, returnera i alla fall en framtida deadline.
  const next = addMonths(asOfYear, asOfMonth1, 1)
  const due = computeAgiDeadline(next.year, next.month)
  return {
    periodLabel: `${monthName(next.month - 1)} ${next.year}`,
    dueDate: due,
    daysUntil: daysBetween(asOfIso, due),
  }
}
