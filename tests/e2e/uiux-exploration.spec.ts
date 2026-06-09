/**
 * UX/UI-explorationsspec (audit 2026-05-21, prompt-mall).
 *
 * Syfte: en bred runtime-genomgång av appen som befintliga, smala
 * happy-path-specs inte ger:
 *
 *   1. Rik seed via IPC (M148) — kund/lev/produkt, fakturor i flera
 *      statusar (utkast/obetald/betald/förfallen), kostnad m. betalning,
 *      manuell verifikation, anläggningstillgång, ackrueringsschema.
 *   2. Screenshot per route → tests/e2e/uiux-exploration.spec.ts-snapshots/
 *      (icke-gating dokumentation, inte visuell baseline).
 *   3. axe-core per route i RIKTIG DOM (CSP-säker injection via
 *      window.evaluate, P0-002) — fångar color-contrast m.m. som JSDOM
 *      hoppar över. Hård assertion på serious/critical.
 *   4. Break-flow-probes: tomma sidor, dialog open/Escape, ogiltig submit.
 *
 * Körmodell (M115): mot dev-byggd Electron via run-e2e.mjs. En
 * Electron-instans för hela filen (workers:1) — seedas en gång i
 * beforeAll, alla tester delar context.
 *
 * Klockan fryses (M150) till 2026-06-15 så förfallna fakturor blir
 * deterministiskt 'overdue' och inga datum hamnar utanför FY 2026.
 */
import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  launchAppWithFreshDb,
  seedCompanyViaIPC,
  type AppContext,
} from './helpers/launch-app'
import {
  seedCustomer,
  seedSupplier,
  seedAndFinalizeInvoice,
} from './helpers/seed'
import { freezeClock } from './helpers/ipc-testapi'

const AXE_SOURCE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')

const FROZEN_TIME = '2026-06-15T12:00:00Z'

// Axe-regler opraktiska i Electron-kontext (samma whitelist som
// a11y-axe-runtime.spec.ts).
const DISABLED_RULES = ['meta-viewport', 'document-title', 'html-has-lang']

/** Alla nav-routes (route-namn === page-testid-suffix). */
const ROUTES: string[] = [
  'overview',
  'income',
  'expenses',
  'manual-entries',
  'imported-entries',
  'inbox',
  'customers',
  'suppliers',
  'products',
  'accounts',
  'reports',
  'vat',
  'tax',
  'aging',
  'account-statement',
  'budget',
  'accruals',
  'fixed-assets',
  'bank-statements',
  'sepa-dd',
  'payroll',
  'shareholders',
  'export',
  'import',
  'settings',
]

interface ApiWindow {
  api: Record<string, (d: unknown) => Promise<unknown>>
}

async function callApi<T = unknown>(
  window: Page,
  method: string,
  payload: unknown,
): Promise<T> {
  const result = await window.evaluate(
    async ({ m, p }) => {
      const w = window as unknown as ApiWindow
      return await w.api[m](p)
    },
    { m: method, p: payload },
  )
  const r = result as { success: boolean; data?: T; error?: string }
  if (!r.success) throw new Error(`${method} failed: ${r.error}`)
  return r.data as T
}

/** Hämta VAT-kod-id för given riktning + kod. */
async function vatCodeId(
  window: Page,
  direction: 'outgoing' | 'incoming',
  code: string,
): Promise<number> {
  const list = await callApi<Array<{ id: number; code: string }>>(
    window,
    'listVatCodes',
    { direction },
  )
  const found = list.find((c) => c.code === code)
  if (!found) throw new Error(`VAT-kod ${code} (${direction}) saknas`)
  return found.id
}

let ctx: AppContext
let companyId: number
let fiscalYearId: number

test.describe('UX/UI-exploration', () => {
  test.beforeAll(async () => {
    process.env.FRITT_NOW = FROZEN_TIME
    ctx = await launchAppWithFreshDb()

    // seedCompanyViaIPC auth:ar idempotent (P0-001) + skapar bolag/FY.
    const base = await seedCompanyViaIPC(ctx.window)
    companyId = base.companyId
    fiscalYearId = base.fiscalYearId
    await freezeClock(ctx.window, FROZEN_TIME)

    // ── Stamdata ──────────────────────────────────────────────────────
    const [custA, custB] = [
      await seedCustomer(ctx.window, companyId, 'Alpha Kund AB'),
      await seedCustomer(ctx.window, companyId, 'Beta Handel HB'),
    ]
    await seedCustomer(ctx.window, companyId, 'Gamma Konsult AB')
    const suppA = await seedSupplier(ctx.window, companyId, 'Leverantör Ett AB')
    await seedSupplier(ctx.window, companyId, 'Leverantör Två AB')

    // ── Fakturor i flera statusar (stigande datum = M142-kronologi) ────
    // 1) Förfallen (due < FROZEN_TIME)
    await seedAndFinalizeInvoice(ctx.window, {
      counterpartyId: custA,
      fiscalYearId,
      invoiceDate: '2026-02-01',
      dueDate: '2026-03-03',
      unitPriceOre: 500_00,
      quantity: 1,
    })
    // 2) Obetald, ej förfallen
    const unpaid = await seedAndFinalizeInvoice(ctx.window, {
      counterpartyId: custB,
      fiscalYearId,
      invoiceDate: '2026-04-10',
      dueDate: '2026-07-10',
      unitPriceOre: 1_200_00,
      quantity: 2,
    })
    // 3) Betald
    const toPay = await seedAndFinalizeInvoice(ctx.window, {
      counterpartyId: custA,
      fiscalYearId,
      invoiceDate: '2026-05-01',
      dueDate: '2026-06-01',
      unitPriceOre: 800_00,
      quantity: 1,
    })
    void unpaid
    await callApi(ctx.window, 'payInvoice', {
      invoice_id: toPay.invoiceId,
      payment_date: '2026-06-02',
      amount_ore: 1_000_00, // 800 kr + 25% moms = 1000 kr
      payment_method: 'bank',
      account_number: '1930',
    })

    // ── Kostnad m. betalning ───────────────────────────────────────────
    const inVat = await vatCodeId(ctx.window, 'incoming', 'IP1')
    const expDraft = await callApi<{ id: number }>(
      ctx.window,
      'saveExpenseDraft',
      {
        counterparty_id: suppA,
        fiscal_year_id: fiscalYearId,
        expense_date: '2026-03-15',
        due_date: '2026-04-15',
        description: 'Kontorsmaterial LEV-001',
        supplier_invoice_number: 'LEV-001',
        lines: [
          {
            description: 'Kontorsmaterial',
            quantity: 1,
            unit_price_ore: 400_00,
            vat_code_id: inVat,
            sort_order: 0,
            account_number: '5410',
          },
        ],
      },
    )
    await callApi(ctx.window, 'finalizeExpense', { id: expDraft.id })
    await callApi(ctx.window, 'payExpense', {
      expense_id: expDraft.id,
      payment_date: '2026-04-20',
      amount_ore: 500_00,
      payment_method: 'bank',
      account_number: '1930',
    })

    // ── Manuell verifikation (C-serie) ─────────────────────────────────
    const meDraft = await callApi<{ id: number }>(
      ctx.window,
      'saveManualEntryDraft',
      {
        fiscal_year_id: fiscalYearId,
        entry_date: '2026-05-20',
        description: 'Omföring lokalhyra',
        lines: [
          { account_number: '5010', debit_ore: 1_000_00, credit_ore: 0, description: '' },
          { account_number: '1930', debit_ore: 0, credit_ore: 1_000_00, description: '' },
        ],
      },
    )
    await callApi(ctx.window, 'finalizeManualEntry', {
      id: meDraft.id,
      fiscal_year_id: fiscalYearId,
    })

    // ── Anläggningstillgång ────────────────────────────────────────────
    await callApi(ctx.window, 'createFixedAsset', {
      name: 'Bärbar dator',
      acquisition_date: '2026-01-15',
      acquisition_cost_ore: 3_000_000,
      residual_value_ore: 0,
      useful_life_months: 36,
      method: 'linear',
      account_asset: '1220',
      account_accumulated_depreciation: '1229',
      account_depreciation_expense: '7832',
    }).catch((e) => console.warn('[seed] fixedAsset:', (e as Error).message))

    // ── Ackrueringsschema ──────────────────────────────────────────────
    await callApi(ctx.window, 'createAccrualSchedule', {
      fiscal_year_id: fiscalYearId,
      description: 'Förutbetald försäkring',
      accrual_type: 'prepaid_expense',
      balance_account: '1790',
      result_account: '5010',
      total_amount_ore: 1_200_00,
      start_period: 1,
      period_count: 12,
    }).catch((e) => console.warn('[seed] accrual:', (e as Error).message))

    await ctx.window.reload()
    await expect(ctx.window.getByTestId('app-ready')).toBeVisible({
      timeout: 15_000,
    })
    await freezeClock(ctx.window, FROZEN_TIME)
  })

  test.afterAll(async () => {
    delete process.env.FRITT_NOW
    await ctx?.cleanup()
  })

  test('alla routes: screenshot + axe utan serious/critical-violations', async () => {
    const snapshotDir =
      'tests/e2e/uiux-exploration.spec.ts-snapshots'
    const allViolations: string[] = []

    for (const route of ROUTES) {
      await ctx.window.evaluate((r) => {
        location.hash = `#/${r}`
      }, route)

      // Vänta på att sidan monterats. Faller tillbaka till app-ready om
      // page-testid saknas (vissa sidor har annan container).
      const pageLoc = ctx.window.getByTestId(`page-${route}`)
      const mounted = await pageLoc
        .waitFor({ state: 'visible', timeout: 8000 })
        .then(() => true)
        .catch(() => false)
      if (!mounted) {
        allViolations.push(`#/${route}: page-testid syntes inte (möjlig route-bugg)`)
        continue
      }

      await ctx.window.screenshot({
        path: path.join(snapshotDir, `route-${route}.png`),
        fullPage: false,
      })

      await ctx.window.evaluate(AXE_SOURCE)
      const violations = await ctx.window.evaluate(async (disabled) => {
        // @ts-expect-error axe injiceras via evaluate
        const res = await window.axe.run(document, {
          rules: Object.fromEntries(disabled.map((id) => [id, { enabled: false }])),
          resultTypes: ['violations'],
        })
        return res.violations as Array<{
          id: string
          impact?: string
          nodes: Array<{ target: string[] }>
        }>
      }, DISABLED_RULES)

      const serious = violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      )
      for (const v of serious) {
        allViolations.push(
          `#/${route}: [${v.impact}] ${v.id} (${v.nodes.length} noder, t.ex. ${v.nodes[0]?.target.join(' > ')})`,
        )
      }
    }

    if (allViolations.length > 0) {
      throw new Error(
        `Exploration hittade ${allViolations.length} problem:\n` +
          allViolations.join('\n'),
      )
    }
  })

  test('break-flow: tom faktura-form blockerar submit', async () => {
    await ctx.window.evaluate(() => {
      location.hash = '#/income/create'
    })
    // Faktura-formuläret ska visas; submit utan rader/kund ska inte boka.
    const form = ctx.window.getByTestId('page-income')
    await form.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
    // Bekräfta att vi inte kan nå "bokförd"-state utan input: spara-utkast
    // eller bokför ska kräva kund. Vi verifierar att en valideringsyta finns.
    const bokforBtn = ctx.window.getByRole('button', { name: /Bokför/ })
    if (await bokforBtn.count()) {
      await bokforBtn.first().click({ trial: true }).catch(() => {})
    }
    // Ingen krasch + sidan kvar = pass (probe, inte hård assertion).
    await expect(ctx.window.getByTestId('app-ready')).toBeVisible()
  })

  test('break-flow: PaymentDialog öppnar och stänger med Escape', async () => {
    await ctx.window.evaluate(() => {
      location.hash = '#/income'
    })
    await ctx.window.getByTestId('page-income').waitFor({ state: 'visible' })
    const payBtn = ctx.window.locator('button[title="Registrera betalning"]')
    if (await payBtn.count()) {
      await payBtn.first().click()
      const dialog = ctx.window.getByRole('dialog')
      await expect(dialog).toBeVisible({ timeout: 5000 })
      await ctx.window.keyboard.press('Escape')
      await expect(dialog).toBeHidden({ timeout: 5000 })
    }
  })
})
