/**
 * Sprint VS-158 — INK2/K10-deadline-notifier.
 *
 * Mirror av VS-142/VS-153 men för Skatteverkets INK2 (aktiebolag) och
 * K10 (fåmansbolag). Bägge lämnas tillsammans → en toggle, en deadline.
 *
 * Triggas vid app.whenReady() (efter att DB är öppnad). Itererar bolag
 * som har `notify_income_tax_deadline=1`, beräknar deadline för senaste
 * stängda räkenskapsår (= senaste FY vars end_date ≤ idag), eskalerar
 * 30/14/7 dagar.
 *
 * **Viktig skillnad från VAT/AGI:** eskaleringströsklar är 30/14/7 dagar,
 * inte 7/3/1. Årsdeklaration har längre framförhållning. Egen
 * `shouldNotifyIncomeTax`-funktion eftersom VS-142:s `shouldNotify`
 * hardkodar [7,3,1].
 *
 * Idempotens: settings-key `income_tax_notif_<companyId>_<isoDate>_<level>`.
 */

import type Database from 'better-sqlite3'
import type { BrowserWindow } from 'electron'
import log from 'electron-log/main'
import { computeIncomeTaxDeadlineWithDays } from '../../shared/income-tax-deadline'
import { listCompanies } from './company-service'
import { loadSettings, saveSettings } from '../utils/settings'
import { todayLocalFromNow } from '../utils/now'

export type IncomeTaxNotifyLevel = 30 | 14 | 7

const LEVELS: IncomeTaxNotifyLevel[] = [30, 14, 7]

export interface ShouldNotifyInput {
  daysUntil: number
  lastNotifiedLevel: IncomeTaxNotifyLevel | null
}

export interface ShouldNotifyResult {
  trigger: boolean
  level: IncomeTaxNotifyLevel | null
}

/**
 * Eskaleringslogik 30/14/7 dagar. Mirror av VS-142:s shouldNotify men
 * med andra tröskel-värden.
 *
 *   - daysUntil > 30        → ingen trigger
 *   - daysUntil i [15..30]  → level 30 (om ej redan triggat)
 *   - daysUntil i [8..14]   → level 14 (om mer akut än lastLevel)
 *   - daysUntil <= 7        → level 7 (inkl. negativt = passerat)
 */
export function shouldNotifyIncomeTax(
  input: ShouldNotifyInput,
): ShouldNotifyResult {
  const { daysUntil, lastNotifiedLevel } = input
  let qualifiesFor: IncomeTaxNotifyLevel | null = null
  if (daysUntil <= 7) qualifiesFor = 7
  else if (daysUntil <= 14) qualifiesFor = 14
  else if (daysUntil <= 30) qualifiesFor = 30

  if (qualifiesFor === null) return { trigger: false, level: null }

  const lastRank = lastNotifiedLevel === null ? 99 : lastNotifiedLevel
  if (qualifiesFor < lastRank) {
    return { trigger: true, level: qualifiesFor }
  }
  return { trigger: false, level: null }
}

export function incomeTaxNotifKey(
  companyId: number,
  deadlineIso: string,
  level: IncomeTaxNotifyLevel,
): string {
  return `income_tax_notif_${companyId}_${deadlineIso}_${level}`
}

export function findLastNotifiedIncomeTaxLevel(
  settings: Record<string, unknown>,
  companyId: number,
  deadlineIso: string,
): IncomeTaxNotifyLevel | null {
  let last: IncomeTaxNotifyLevel | null = null
  for (const lvl of LEVELS) {
    if (settings[incomeTaxNotifKey(companyId, deadlineIso, lvl)] === '1') {
      if (last === null || lvl < last) last = lvl
    }
  }
  return last
}

export interface IncomeTaxNotificationPayload {
  companyId: number
  companyName: string
  deadlineIso: string
  daysUntil: number
  level: IncomeTaxNotifyLevel
  periodLabel: string
}

export function buildIncomeTaxNotificationContent(
  p: IncomeTaxNotificationPayload,
): { title: string; body: string } {
  const dayWord = p.daysUntil === 1 ? 'dag' : 'dagar'
  let title: string
  if (p.daysUntil <= 0) {
    title = `Inkomstdeklaration har passerat — ${p.companyName}`
  } else {
    title = `Inkomstdeklaration om ${p.daysUntil} ${dayWord} — ${p.companyName}`
  }
  const body = `${p.periodLabel}: INK2/K10 ska in senast ${p.deadlineIso}.`
  return { title, body }
}

interface RunOptions {
  getWindow?: () => BrowserWindow | null
}

/**
 * Huvud-entry. För varje bolag: hitta senaste FY vars end_date ≤ idag,
 * beräkna deadline (digital default), notifiera om aktuell nivå inte
 * redan triggats.
 */
export function runIncomeTaxDeadlineCheck(
  db: Database.Database,
  opts: RunOptions = {},
): void {
  const todayIso = todayLocalFromNow()
  const settings = loadSettings()
  let settingsDirty = false

  const companies = listCompanies(db)
  for (const company of companies) {
    if (company.notify_income_tax_deadline !== 1) continue
    try {
      // Senaste FY vars slutdatum redan passerat (= det FY som ska
      // deklareras).
      const fyRow = db
        .prepare(
          `SELECT end_date FROM fiscal_years
           WHERE company_id = ? AND end_date <= ?
           ORDER BY end_date DESC LIMIT 1`,
        )
        .get(company.id, todayIso) as { end_date: string } | undefined
      if (!fyRow) continue

      const dl = computeIncomeTaxDeadlineWithDays(
        fyRow.end_date,
        todayIso,
        'digital',
      )

      const lastLevel = findLastNotifiedIncomeTaxLevel(
        settings,
        company.id,
        dl.dueDate,
      )
      const decision = shouldNotifyIncomeTax({
        daysUntil: dl.daysUntil,
        lastNotifiedLevel: lastLevel,
      })
      if (!decision.trigger || decision.level === null) continue

      const payload: IncomeTaxNotificationPayload = {
        companyId: company.id,
        companyName: company.name,
        deadlineIso: dl.dueDate,
        daysUntil: dl.daysUntil,
        level: decision.level,
        periodLabel: dl.periodLabel,
      }
      const { title, body } = buildIncomeTaxNotificationContent(payload)

      const win = opts.getWindow?.() ?? null
      if (win && !win.isDestroyed()) {
        win.webContents.send('notification:show', {
          title,
          body,
          action: 'navigate-income-tax',
          companyId: company.id,
        })
      }

      settings[incomeTaxNotifKey(company.id, dl.dueDate, decision.level)] = '1'
      settingsDirty = true
    } catch (err) {
      log.error(
        `[income-tax-deadline-notifier] Fel för bolag ${company.id} (${company.name}):`,
        err,
      )
    }
  }

  if (settingsDirty) {
    try {
      saveSettings(settings)
    } catch (err) {
      log.error(
        '[income-tax-deadline-notifier] Kunde inte spara settings:',
        err,
      )
    }
  }
}
