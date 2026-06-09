/**
 * A11y runtime axe-gate (Fas 2c).
 *
 * Kör axe-core mot ett antal kärnvyer i den faktiska Electron-renderern.
 * JSDOM-baserade unit-tests hoppar `color-contrast`-regeln eftersom CSS-
 * variabler inte resolvar i jsdom. Här kör vi mot riktig DOM, vilket
 * också täcker `aria-prohibited-attr`, `region`, `landmark-one-main`,
 * `frame-title`, m.m.
 *
 * Audit-referens: docs/uiux-audit/a11y.md — "Recommended a11y test additions"
 * #1 (E2E color-contrast) och #3 (page-level axe smoke tests).
 *
 * Strategi: seedar ett bolag via IPC, navigerar till varje route via
 * hash-router, injicerar axe-core och samlar violations. Stoppar inte
 * vid första fel — rapporterar alla.
 */
import { test, expect } from '@playwright/test'
import { launchAppWithFreshDb, seedCompanyViaIPC } from './helpers/launch-app'
import { readFileSync } from 'node:fs'

const AXE_SOURCE = readFileSync(
  require.resolve('axe-core/axe.min.js'),
  'utf8',
)

// Vyer som körs. Lämna sidor med tunga datakrav (Reports, Aging) för
// dedikerade tester med seeding.
const ROUTES: Array<{ hash: string; testId: string }> = [
  { hash: '#/', testId: 'page-overview' },
  { hash: '#/income', testId: 'page-income' },
  { hash: '#/expenses', testId: 'page-expenses' },
  { hash: '#/manual-entries', testId: 'page-manual-entries' },
  { hash: '#/customers', testId: 'page-customers' },
  { hash: '#/suppliers', testId: 'page-suppliers' },
  { hash: '#/products', testId: 'page-products' },
  { hash: '#/accounts', testId: 'page-accounts' },
  { hash: '#/settings', testId: 'page-settings' },
  { hash: '#/bank-statements', testId: 'page-bank-statements' },
  { hash: '#/accruals', testId: 'page-accruals' },
  { hash: '#/fixed-assets', testId: 'page-fixed-assets' },
  { hash: '#/inbox', testId: 'page-inbox' },
]

// Axe-regler som är opraktiska i Electron-kontext eller redan täckta annorstans.
// Lämna minimal whitelist; documentera varje undantag.
const DISABLED_RULES = [
  // 'meta-viewport' — Electron-fönstret har inte viewport-meta
  'meta-viewport',
  // 'document-title' — sätts dynamiskt via React useEffect; axe körs innan
  'document-title',
  // 'html-has-lang' — index.html sätter lang men axe ser dynamisk root
  'html-has-lang',
]

test.describe('Runtime a11y — axe-core på alla huvudvyer', () => {
  test('alla routes är fria från serious/critical axe-violations', async () => {
    const { window, cleanup } = await launchAppWithFreshDb()
    try {
      await seedCompanyViaIPC(window)
      await window.reload()
      await expect(window.getByTestId('app-ready')).toBeVisible({
        timeout: 15_000,
      })

      const allViolations: Array<{
        route: string
        violations: unknown[]
      }> = []

      for (const route of ROUTES) {
        // Navigate via hash-router
        await window.evaluate((hash) => {
          ;(globalThis as { location: Location }).location.hash = hash
        }, route.hash)
        // Wait for the target page to mount
        await expect(window.getByTestId(route.testId)).toBeVisible({
          timeout: 10_000,
        })

        // Inject axe and run.
        // OBS (P0-002): `addScriptTag({content})` skapar ett inline
        // <script> som blockeras av CSP `script-src 'self'`. `evaluate`
        // körs via CDP Runtime.evaluate och är INTE underställd page-CSP —
        // samma teknik som @axe-core/playwright. Ingen CSP-relax behövs.
        await window.evaluate(AXE_SOURCE)
        const result = await window.evaluate(async (disabled) => {
          // @ts-expect-error — axe is injected via addScriptTag
          const axeResult = await window.axe.run(document, {
            rules: Object.fromEntries(
              disabled.map((id) => [id, { enabled: false }]),
            ),
            resultTypes: ['violations'],
          })
          return axeResult.violations
        }, DISABLED_RULES)

        const serious = (result as Array<{ impact?: string }>).filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        )
        if (serious.length > 0) {
          allViolations.push({ route: route.hash, violations: serious })
        }
      }

      if (allViolations.length > 0) {
        const msg = allViolations
          .map((entry) => {
            const lines = (entry.violations as Array<{
              id: string
              impact: string
              description: string
              nodes: Array<{ target: string[]; failureSummary?: string }>
            }>).map(
              (v) =>
                `  [${v.impact}] ${v.id}: ${v.description}\n` +
                v.nodes
                  .slice(0, 6)
                  .map(
                    (n) =>
                      `    ${n.target.join(' > ')}\n      ${(n.failureSummary ?? '').replace(/\n/g, ' | ')}`,
                  )
                  .join('\n'),
            )
            return `${entry.route}\n${lines.join('\n')}`
          })
          .join('\n\n')
        throw new Error(`Axe violations:\n${msg}`)
      }
    } finally {
      await cleanup()
    }
  })
})
