/**
 * Sprint VS-153 — AGI-deadline-notifier.
 *
 * Mirror av VS-142/`vat-deadline-notifier.ts` fast för Skatteverkets
 * arbetsgivardeklaration (AGI). Triggas vid app.whenReady() (efter
 * att DB är öppnad). Itererar bolag som har `has_employees=1` OCH
 * `notify_agi_deadline=1`, beräknar nästa AGI-deadline (VS-153 + helg-
 * bump från VS-115b/129), och dispatchar OS-notifikation om deadline
 * ligger inom 7/3/1 dagar och den nivån inte redan triggats för
 * aktuell deadline.
 *
 * Idempotens: settings-key `agi_notif_<companyId>_<isoDate>_<level>`.
 *
 * Kommer DRY:as mot vat-deadline-notifier i framtida refactor till
 * en generisk `deadline-notifier`-helper (se ROADMAP-VS-153 §B).
 * Tills dess: medveten kontrollerad duplication för isolerad körväg.
 */

import type Database from 'better-sqlite3'
import type { BrowserWindow } from 'electron'
import log from 'electron-log/main'
import { computeNextAgiDeadline } from '../../shared/agi-deadline'
import { listCompanies } from './company-service'
import { loadSettings, saveSettings } from '../utils/settings'
import { todayLocalFromNow } from '../utils/now'
import { shouldNotify, type VatNotifyLevel } from './vat-deadline-notifier'

export type AgiNotifyLevel = VatNotifyLevel

const LEVELS: AgiNotifyLevel[] = [7, 3, 1]

/**
 * Bygger settings-keyn för en specifik bolag/deadline/nivå (AGI-prefix).
 */
export function agiNotifKey(
  companyId: number,
  deadlineIso: string,
  level: AgiNotifyLevel,
): string {
  return `agi_notif_${companyId}_${deadlineIso}_${level}`
}

/**
 * Returnerar mest akuta nivån som markerats som notifierad för
 * given bolag/deadline (1 mest akut, 7 minst, null om ingen).
 */
export function findLastNotifiedAgiLevel(
  settings: Record<string, unknown>,
  companyId: number,
  deadlineIso: string,
): AgiNotifyLevel | null {
  let last: AgiNotifyLevel | null = null
  for (const lvl of LEVELS) {
    if (settings[agiNotifKey(companyId, deadlineIso, lvl)] === '1') {
      if (last === null || lvl < last) last = lvl
    }
  }
  return last
}

export interface AgiNotificationPayload {
  companyId: number
  companyName: string
  deadlineIso: string
  daysUntil: number
  level: AgiNotifyLevel
  periodLabel: string
}

export function buildAgiNotificationContent(p: AgiNotificationPayload): {
  title: string
  body: string
} {
  const dayWord = p.daysUntil === 1 ? 'dag' : 'dagar'
  let title: string
  if (p.daysUntil <= 0) {
    title = `AGI-deadline har passerat — ${p.companyName}`
  } else {
    title = `AGI-deadline om ${p.daysUntil} ${dayWord} — ${p.companyName}`
  }
  const body = `Lön ${p.periodLabel}: arbetsgivardeklaration ska in senast ${p.deadlineIso}.`
  return { title, body }
}

interface RunOptions {
  getWindow?: () => BrowserWindow | null
}

/**
 * Huvud-entry. Itererar bolag med has_employees=1 OCH
 * notify_agi_deadline=1, beräknar nästa AGI-deadline, dispatchar
 * notifikation om aktuell nivå inte redan triggats.
 *
 * Best-effort: ett fel per bolag loggas men hindrar inte andra bolag.
 */
export function runAgiDeadlineCheck(
  db: Database.Database,
  opts: RunOptions = {},
): void {
  const todayIso = todayLocalFromNow()
  const settings = loadSettings()
  let settingsDirty = false

  const companies = listCompanies(db)
  for (const company of companies) {
    if (company.has_employees !== 1) continue
    if (company.notify_agi_deadline !== 1) continue
    try {
      const dl = computeNextAgiDeadline(todayIso)

      const lastLevel = findLastNotifiedAgiLevel(
        settings,
        company.id,
        dl.dueDate,
      )
      const decision = shouldNotify({
        daysUntil: dl.daysUntil,
        lastNotifiedLevel: lastLevel,
      })
      if (!decision.trigger || decision.level === null) continue

      const payload: AgiNotificationPayload = {
        companyId: company.id,
        companyName: company.name,
        deadlineIso: dl.dueDate,
        daysUntil: dl.daysUntil,
        level: decision.level,
        periodLabel: dl.periodLabel,
      }
      const { title, body } = buildAgiNotificationContent(payload)

      const win = opts.getWindow?.() ?? null
      if (win && !win.isDestroyed()) {
        win.webContents.send('notification:show', {
          title,
          body,
          action: 'navigate-agi',
          companyId: company.id,
        })
      }

      settings[agiNotifKey(company.id, dl.dueDate, decision.level)] = '1'
      settingsDirty = true
    } catch (err) {
      log.error(
        `[agi-deadline-notifier] Fel för bolag ${company.id} (${company.name}):`,
        err,
      )
    }
  }

  if (settingsDirty) {
    try {
      saveSettings(settings)
    } catch (err) {
      log.error('[agi-deadline-notifier] Kunde inte spara settings:', err)
    }
  }
}
