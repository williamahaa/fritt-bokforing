/**
 * E2E auth-helper (P0-001, audit 2026-05-21).
 *
 * Sedan DB-after-unlock-flytten (ADR 004 §7) öppnas databasen först efter
 * att en användare autentiserats. Alla IPC-anrop som rör DB (createCompany,
 * seed, etc.) failar därför med UNEXPECTED_ERROR om de körs före login.
 *
 * `ensureTestUserLoggedIn` är **idempotent**: den skapar + loggar in en
 * testanvändare bara om ingen redan är inloggad. Det gör att den kan kallas
 * från `seedCompanyViaIPC` utan att störa specs som redan autentiserat via
 * sitt eget `__authTestApi.createAndLoginUser`-anrop (t.ex.
 * visual-regression, e13-multi-user-auth).
 *
 * Guardas av FRITT_TEST=1 (samma som __authTestApi).
 */
import type { Page } from '@playwright/test'

const TEST_PASSWORD = 'e2e-test-password-1234'

/**
 * Säkerställ att en testanvändare är inloggad. No-op om en session redan
 * är upplåst. Reloadar fönstret efter login så renderer plockar upp sessionen.
 */
export async function ensureTestUserLoggedIn(
  window: Page,
  displayName = 'E2E Test User',
): Promise<void> {
  const alreadyAuthed = await window.evaluate(async () => {
    const w = window as unknown as {
      auth?: { status: () => Promise<unknown> }
    }
    if (!w.auth) return false
    try {
      const s = (await w.auth.status()) as {
        locked: boolean
        userId: string | null
      }
      return !s.locked && !!s.userId
    } catch {
      return false
    }
  })
  if (alreadyAuthed) return

  await window.evaluate(async (name) => {
    await (
      window as unknown as {
        __authTestApi: {
          createAndLoginUser: (d: {
            displayName: string
            password: string
          }) => Promise<unknown>
        }
      }
    ).__authTestApi.createAndLoginUser({
      displayName: name,
      password: 'e2e-test-password-1234',
    })
  }, displayName)
  // Reload så app:en plockar upp den nu inloggade sessionen.
  await window.reload()
}

export { TEST_PASSWORD }
