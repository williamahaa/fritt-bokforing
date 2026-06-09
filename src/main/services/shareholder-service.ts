/**
 * Sprint VS-159 — Aktieägar-register CRUD.
 *
 * Lagrar fåmansbolagets ägarstruktur som underlag för K10-bilagan
 * (VS-160 PDF-utkast). Per-bolag-scope per M158 — alla queries
 * filtreras på `company_id`.
 *
 * `share_promille` 1000 = 100%. Service validerar att summan av alla
 * ägares promille inte överstiger 1000 vid create/update. Tillåter
 * delvis-fyllt register (summa < 1000 är OK — t.ex. mid-i-skapelse-
 * fas) men inte över-tilldelning.
 *
 * Inte-supportat i v1:
 *   - Datum för ägar-byten (vi lagrar bara aktuellt ögonblick)
 *   - A/B-aktier-skillnader
 *   - Pant/säkerhet
 *
 * Dessa kräver utvidgad datamodell — produktbeslut för senare.
 */

import type Database from 'better-sqlite3'
import log from 'electron-log'
import type {
  Shareholder,
  CreateShareholderInput,
  UpdateShareholderInput,
  IpcResult,
  ErrorCode,
} from '../../shared/types'
import { buildUpdate } from '../utils/build-update'

const ALLOWED_SHAREHOLDER_COLUMNS = new Set([
  'name',
  'personal_number',
  'share_promille',
  'acquisition_cost_ore',
])

export function listShareholders(
  db: Database.Database,
  companyId: number,
): IpcResult<Shareholder[]> {
  try {
    const rows = db
      .prepare(
        `SELECT * FROM shareholders
         WHERE company_id = ?
         ORDER BY share_promille DESC, name ASC`,
      )
      .all(companyId) as Shareholder[]
    return { success: true, data: rows }
  } catch (err) {
    return mapError(err, 'listShareholders')
  }
}

export function getShareholder(
  db: Database.Database,
  id: number,
): IpcResult<Shareholder | null> {
  try {
    const row = db
      .prepare('SELECT * FROM shareholders WHERE id = ?')
      .get(id) as Shareholder | undefined
    return { success: true, data: row ?? null }
  } catch (err) {
    return mapError(err, 'getShareholder')
  }
}

export function createShareholder(
  db: Database.Database,
  input: CreateShareholderInput,
): IpcResult<{ id: number }> {
  try {
    const validation = validateCreateInput(input)
    if (validation) return validation

    const txn = db.transaction((): IpcResult<{ id: number }> => {
      const overflow = checkPromilleOverflow<{ id: number }>(
        db,
        input.company_id,
        input.share_promille,
      )
      if (overflow) return overflow

      const result = db
        .prepare(
          `INSERT INTO shareholders (
            company_id, name, personal_number,
            share_promille, acquisition_cost_ore
          ) VALUES (?, ?, ?, ?, ?)`,
        )
        .run(
          input.company_id,
          input.name.trim(),
          input.personal_number?.trim() || null,
          input.share_promille,
          input.acquisition_cost_ore ?? 0,
        )
      return {
        success: true,
        data: { id: Number(result.lastInsertRowid) },
      }
    })
    return txn()
  } catch (err) {
    return mapError(err, 'createShareholder')
  }
}

export function updateShareholder(
  db: Database.Database,
  input: UpdateShareholderInput,
): IpcResult<void> {
  try {
    if (!Number.isInteger(input.id) || input.id <= 0) {
      return validationError('Ogiltigt id.', 'id')
    }
    const validation = validateUpdateInput(input)
    if (validation) return validation

    const txn = db.transaction((): IpcResult<void> => {
      const existing = db
        .prepare('SELECT * FROM shareholders WHERE id = ?')
        .get(input.id) as Shareholder | undefined
      if (!existing) {
        return {
          success: false,
          error: 'Aktieägare hittades inte.',
          code: 'NOT_FOUND',
        }
      }

      if (
        input.share_promille !== undefined &&
        input.share_promille !== existing.share_promille
      ) {
        const overflow = checkPromilleOverflow<void>(
          db,
          existing.company_id,
          input.share_promille,
          existing.id,
        )
        if (overflow) return overflow
      }

      const data: Record<string, unknown> = {}
      if (input.name !== undefined) data.name = input.name.trim()
      if (input.personal_number !== undefined)
        data.personal_number = input.personal_number?.trim() || null
      if (input.share_promille !== undefined)
        data.share_promille = input.share_promille
      if (input.acquisition_cost_ore !== undefined)
        data.acquisition_cost_ore = input.acquisition_cost_ore

      const built = buildUpdate(db, 'shareholders', data, {
        allowedColumns: ALLOWED_SHAREHOLDER_COLUMNS,
        touchUpdatedAt: true,
      })
      if (built) built.run('id = ?', [input.id])

      return { success: true, data: undefined }
    })
    return txn()
  } catch (err) {
    return mapError(err, 'updateShareholder')
  }
}

export function deleteShareholder(
  db: Database.Database,
  id: number,
): IpcResult<void> {
  try {
    if (!Number.isInteger(id) || id <= 0) {
      return validationError('Ogiltigt id.', 'id')
    }
    const result = db.prepare('DELETE FROM shareholders WHERE id = ?').run(id)
    if (result.changes === 0) {
      return {
        success: false,
        error: 'Aktieägare hittades inte.',
        code: 'NOT_FOUND',
      }
    }
    return { success: true, data: undefined }
  } catch (err) {
    return mapError(err, 'deleteShareholder')
  }
}

/**
 * Returnerar summan av share_promille för ett bolag (0–1000).
 * Konsumeras av VS-160 K10-PDF + UI-validering.
 */
export function sumShareholderPromille(
  db: Database.Database,
  companyId: number,
): IpcResult<{ totalPromille: number; count: number }> {
  try {
    const row = db
      .prepare(
        `SELECT COALESCE(SUM(share_promille), 0) AS total,
                COUNT(*) AS count
         FROM shareholders
         WHERE company_id = ?`,
      )
      .get(companyId) as { total: number; count: number }
    return {
      success: true,
      data: { totalPromille: row.total, count: row.count },
    }
  } catch (err) {
    return mapError(err, 'sumShareholderPromille')
  }
}

// ── Privat ────────────────────────────────────────────────────────

function validateCreateInput(
  input: CreateShareholderInput,
): IpcResult<{ id: number }> | null {
  if (!input.name || input.name.trim() === '') {
    return validationError('Namn krävs.', 'name')
  }
  if (
    !Number.isInteger(input.share_promille) ||
    input.share_promille < 0 ||
    input.share_promille > 1000
  ) {
    return validationError(
      'share_promille måste vara heltal mellan 0 och 1000.',
      'share_promille',
    )
  }
  if (
    input.acquisition_cost_ore !== undefined &&
    (!Number.isInteger(input.acquisition_cost_ore) ||
      input.acquisition_cost_ore < 0)
  ) {
    return validationError(
      'acquisition_cost_ore måste vara icke-negativt heltal.',
      'acquisition_cost_ore',
    )
  }
  if (!Number.isInteger(input.company_id) || input.company_id <= 0) {
    return validationError('Ogiltigt company_id.', 'company_id')
  }
  return null
}

function validateUpdateInput(
  input: UpdateShareholderInput,
): IpcResult<void> | null {
  if (input.name !== undefined && input.name.trim() === '') {
    return validationError('Namn får inte vara tomt.', 'name')
  }
  if (input.share_promille !== undefined) {
    if (
      !Number.isInteger(input.share_promille) ||
      input.share_promille < 0 ||
      input.share_promille > 1000
    ) {
      return validationError(
        'share_promille måste vara heltal mellan 0 och 1000.',
        'share_promille',
      )
    }
  }
  if (input.acquisition_cost_ore !== undefined) {
    if (
      !Number.isInteger(input.acquisition_cost_ore) ||
      input.acquisition_cost_ore < 0
    ) {
      return validationError(
        'acquisition_cost_ore måste vara icke-negativt heltal.',
        'acquisition_cost_ore',
      )
    }
  }
  return null
}

/**
 * Returnerar IpcResult-fel om summan av promille (exkl. ev. excludeId)
 * + tillagd promille överstiger 1000. Annars null.
 */
function checkPromilleOverflow<T>(
  db: Database.Database,
  companyId: number,
  addedPromille: number,
  excludeId?: number,
): IpcResult<T> | null {
  const where = excludeId !== undefined ? 'AND id != ?' : ''
  const args: (number | undefined)[] = [companyId]
  if (excludeId !== undefined) args.push(excludeId)
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(share_promille), 0) AS total
       FROM shareholders WHERE company_id = ? ${where}`,
    )
    .get(...(args as number[])) as { total: number }
  if (row.total + addedPromille > 1000) {
    return {
      success: false,
      error: `Summan av andelar skulle överstiga 100% (${row.total + addedPromille}‰ > 1000‰).`,
      code: 'VALIDATION_ERROR',
      field: 'share_promille',
    }
  }
  return null
}

function validationError<T>(message: string, field?: string): IpcResult<T> {
  return {
    success: false,
    error: message,
    code: 'VALIDATION_ERROR',
    field,
  }
}

function mapError<T>(err: unknown, fn: string): IpcResult<T> {
  if (err && typeof err === 'object' && 'code' in err) {
    const e = err as { code: ErrorCode; error: string; field?: string }
    log.error(`[shareholder-service] ${fn}: ${e.error}`)
    return { success: false, error: e.error, code: e.code, field: e.field }
  }
  const message = err instanceof Error ? err.message : 'Okänt fel'
  log.error(`[shareholder-service] ${fn}: ${message}`)
  return { success: false, error: message, code: 'UNEXPECTED_ERROR' }
}
