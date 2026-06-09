#!/usr/bin/env node
/**
 * Callout-primitive — kontraktest (VS-227, self-test VS-228).
 *
 * Säkerställer att inga nya inline warning/danger/success/info-banners
 * läggs till efter VS-225 Callout-migrationen. Återinförsel av
 * `bg-{warning,danger,success,info}-100` på en `<div>` med text-color
 * från samma palette utanför Callout-primitiven flaggas.
 *
 * Scope: src/renderer/**\/*.tsx (komponenter och sidor).
 *
 * Escape hatch: `// Callout-primitive exempt` på upp till 6 rader ovanför
 * element-starten ignoreras. Avsedd för:
 *   - Containers med embedded action-buttons (CreateFiscalYearDialog
 *     skip-warning) där Callout-strukturen inte passar
 *   - Page-level success-summaries (ImportDonePhase) som agerar som
 *     hero-card snarare än alert
 *   - Page-wide top-strips (ReadOnlyBanner) som inte är in-flow cards
 *   - Kompakta status-badges (SessionTimeoutBadge) som är pill-skala
 *   - Interaktiva soft-warning-knappar (PageManualEntries Korrigera)
 *
 * Self-test: --self-test validerar detektor-logiken mot in-memory-fixtures.
 */
import { execSync } from 'node:child_process'

const SCOPE = 'src/renderer/'
const TONES = ['warning', 'danger', 'success', 'info']
const EXEMPT_MARKER = 'Callout-primitive exempt'
const ALLOWED_PRIMITIVE_FILES = new Set([
  'src/renderer/components/ui/Callout.tsx',
  'src/renderer/components/ui/Pill.tsx',
  'src/renderer/components/ui/EmptyState.tsx',
])
const LOOKBACK_LINES = 6

function isExempt(lineno, allLines) {
  for (let offset = 1; offset <= LOOKBACK_LINES; offset++) {
    const line = allLines[lineno - offset] ?? ''
    if (line.includes(EXEMPT_MARKER)) return true
  }
  return false
}

/**
 * Kärn-detektor: bestäm om en grep-träff ska flaggas som violation.
 *
 * @param {{ path: string; lineno: number; content: string; tone: string; fileLines: string[] }} args
 * @returns {{ violation: true; reason: string } | { violation: false }}
 */
export function classify({ path, lineno, content, tone, fileLines }) {
  // Krav 1: matchande text-{tone}-{600,700} på samma rad
  const textPattern = new RegExp(`text-${tone}-(600|700)`)
  if (!textPattern.test(content)) return { violation: false }

  // Krav 2: inte i allowed primitive files
  if (ALLOWED_PRIMITIVE_FILES.has(path)) return { violation: false }

  // Krav 3: inte i test-fixtures
  if (path.endsWith('.test.tsx') || path.endsWith('.test.ts'))
    return { violation: false }

  const trimmed = content.trim()
  // Krav 4: inte kommentar-rad
  if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
    return { violation: false }

  // Krav 5: inte ternary-rad (conditional class assignment)
  if (
    trimmed.startsWith("? '") ||
    trimmed.startsWith(': "') ||
    trimmed.startsWith(": '") ||
    trimmed.startsWith('? "')
  )
    return { violation: false }

  // Krav 6: inte exempt-markerad
  if (isExempt(lineno, fileLines)) return { violation: false }

  return { violation: true, reason: `inline ${tone}-banner` }
}

function selfTest() {
  const fixtures = [
    {
      name: 'positive — bg+text på samma rad',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: 'className="rounded bg-warning-100/40 text-warning-700 p-3"',
        tone: 'warning',
        fileLines: ['', '', '', '', 'className="..."'],
      },
      expected: true,
    },
    {
      name: 'negative — bg utan matchande text-tone',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: 'className="bg-warning-100"',
        tone: 'warning',
        fileLines: [],
      },
      expected: false,
    },
    {
      name: 'negative — primitive own file',
      args: {
        path: 'src/renderer/components/ui/Callout.tsx',
        lineno: 5,
        content: 'bg-warning-100/40 text-warning-700',
        tone: 'warning',
        fileLines: [],
      },
      expected: false,
    },
    {
      name: 'negative — Pill (allowed)',
      args: {
        path: 'src/renderer/components/ui/Pill.tsx',
        lineno: 5,
        content: 'bg-warning-100 text-warning-700',
        tone: 'warning',
        fileLines: [],
      },
      expected: false,
    },
    {
      name: 'negative — comment line',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: '// uses bg-warning-100/40 text-warning-700 background',
        tone: 'warning',
        fileLines: [],
      },
      expected: false,
    },
    {
      name: 'negative — ternary class assignment',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: "                ? 'bg-warning-100 text-warning-700'",
        tone: 'warning',
        fileLines: [],
      },
      expected: false,
    },
    {
      name: 'negative — exempt marker 5 lines above',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 8,
        content: '  className="rounded bg-warning-100/40 text-warning-700"',
        tone: 'warning',
        fileLines: [
          '',
          '',
          '// Callout-primitive exempt — embedded buttons inside container',
          '<div',
          '  role="alert"',
          '  data-testid="x"',
          '  ',
          '  className="rounded bg-warning-100/40 text-warning-700"',
        ],
      },
      expected: false,
    },
    {
      name: 'positive — exempt marker too far above (>6 lines)',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 10,
        content: '  className="bg-danger-100/40 text-danger-700"',
        tone: 'danger',
        fileLines: [
          '',
          '// Callout-primitive exempt',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '  className="bg-danger-100/40 text-danger-700"',
        ],
      },
      expected: true,
    },
  ]

  let passed = 0
  let failed = 0
  for (const f of fixtures) {
    const result = classify(f.args)
    const got = result.violation
    if (got === f.expected) {
      passed++
    } else {
      failed++
      console.error(`  FAIL: ${f.name} — expected violation=${f.expected}, got ${got}`)
    }
  }
  if (failed > 0) {
    console.error(`Callout-primitive self-test: ${failed} failed, ${passed} passed`)
    process.exit(2)
  }
  console.log(`Callout-primitive self-test: ${passed}/${fixtures.length} fixtures passed`)
}

function runProductionScan() {
  const violations = []
  for (const tone of TONES) {
    let out
    try {
      out = execSync(
        `grep -rn "bg-${tone}-100" ${SCOPE} --include="*.tsx" || true`,
        { encoding: 'utf-8', timeout: 10_000 },
      ).trim()
    } catch (err) {
      console.error(`grep failed for bg-${tone}-100:`, err.message)
      process.exit(2)
    }
    if (!out) continue

    for (const line of out.split('\n')) {
      const m = line.match(/^([^:]+):(\d+):(.*)$/)
      if (!m) continue
      const [, path, linenoStr, content] = m
      const lineno = parseInt(linenoStr, 10)

      let fileLines
      try {
        fileLines = execSync(`cat ${path}`, { encoding: 'utf-8' }).split('\n')
      } catch {
        fileLines = []
      }

      const result = classify({ path, lineno, content, tone, fileLines })
      if (result.violation) {
        violations.push({ path, lineno, content: content.trim().slice(0, 120), tone })
      }
    }
  }

  if (violations.length > 0) {
    console.error('Callout-primitive kontrakt brutet:')
    console.error(
      'Inline warning/danger/success/info-banner hittad utanför Callout/Pill/EmptyState.\n' +
        'Använd <Callout variant="X"> från `components/ui/Callout`, eller markera\n' +
        'med `// Callout-primitive exempt` om Callout-strukturen inte passar.\n',
    )
    for (const v of violations) {
      console.error(`  ${v.path}:${v.lineno}  [${v.tone}]`)
      console.error(`    ${v.content}`)
    }
    process.exit(1)
  }

  console.log(
    'Callout-primitive OK — inga inline alert-banners utanför Callout/Pill/EmptyState i src/renderer/.',
  )
}

const isSelfTest = process.argv.includes('--self-test')
if (isSelfTest) {
  selfTest()
} else {
  runProductionScan()
}
