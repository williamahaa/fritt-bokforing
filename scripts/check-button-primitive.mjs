#!/usr/bin/env node
/**
 * Button-primitive — kontraktest (VS-226, self-test VS-228).
 *
 * Säkerställer att ingen ny inline-knapp med primary-token-mönstret läggs
 * till efter VS-211..VS-217 Button-migrationen. Återinförsel av
 * `rounded(-md) bg-primary text-primary-foreground` på en `<button>`
 * (eller `<a>` styled som button) utanför Button-primitiven flaggas.
 *
 * Scope: src/renderer/**\/*.tsx (komponenter och sidor).
 *
 * Escape hatch: `// Button-primitive exempt` på samma rad eller upp till 6
 * rader ovanför element-starten ignoreras. Använd sparsamt och dokumentera
 * skäl.
 *
 * Strategi: grep efter signatur-mönstret. Filar bort:
 *   - components/ui/Button.tsx (primitiven själv)
 *   - .test.tsx-filer (testfixtures får använda inline)
 *   - rader som innehåller exempt-markeringen
 *   - kommentar-rader
 *   - ternary-rader (conditional class assignments — tabs/segmented controls)
 *
 * Self-test: --self-test validerar detektor-logiken mot in-memory-fixtures.
 * Body-konventionen följer scripts/check-m133-ast.mjs.
 */
import { execSync } from 'node:child_process'

const SCOPE = 'src/renderer/'
// Mönster som matchar inline button-styling per variant.
// Speglar VARIANT_CLASSES i src/renderer/components/ui/Button.tsx —
// håll synkat när nya varianter introduceras.
const PATTERNS = [
  'bg-primary text-primary-foreground',
  'bg-primary text-white',
  // Destructive-variant (VS-235): solid red action button
  'bg-danger-500 text-white',
  // Warning-variant (VS-235): solid yellow action button
  'bg-warning-500 text-white',
]
const EXEMPT_MARKER = 'Button-primitive exempt'
const ALLOWED_FILES = new Set(['src/renderer/components/ui/Button.tsx'])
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
 * @param {{ path: string; lineno: number; content: string; pattern: string; fileLines: string[] }} args
 * @returns {{ violation: true; reason: string } | { violation: false }}
 */
export function classify({ path, lineno, content, pattern, fileLines }) {
  if (ALLOWED_FILES.has(path)) return { violation: false }
  if (path.endsWith('.test.tsx') || path.endsWith('.test.ts'))
    return { violation: false }

  const trimmed = content.trim()
  if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
    return { violation: false }
  if (
    trimmed.startsWith("? '") ||
    trimmed.startsWith(': "') ||
    trimmed.startsWith(": '") ||
    trimmed.startsWith('? "')
  )
    return { violation: false }

  if (isExempt(lineno, fileLines)) return { violation: false }

  return { violation: true, reason: `inline ${pattern}` }
}

function selfTest() {
  const fixtures = [
    {
      name: 'positive — direct inline className',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: '  className="rounded-md bg-primary text-primary-foreground px-4"',
        pattern: 'bg-primary text-primary-foreground',
        fileLines: ['', '', '', '', '<button', '  className="..."', '>', '</button>'],
      },
      expected: true,
    },
    {
      name: 'negative — primitive own file',
      args: {
        path: 'src/renderer/components/ui/Button.tsx',
        lineno: 5,
        content: 'bg-primary text-primary-foreground',
        pattern: 'bg-primary text-primary-foreground',
        fileLines: [],
      },
      expected: false,
    },
    {
      name: 'negative — test fixture',
      args: {
        path: 'tests/renderer/Button.test.tsx',
        lineno: 5,
        content: 'className="bg-primary text-primary-foreground"',
        pattern: 'bg-primary text-primary-foreground',
        fileLines: [],
      },
      expected: false,
    },
    {
      name: 'negative — comment line',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: '// uses bg-primary text-primary-foreground for primary state',
        pattern: 'bg-primary text-primary-foreground',
        fileLines: [],
      },
      expected: false,
    },
    {
      name: 'negative — ternary class assignment',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: "                ? 'bg-primary text-primary-foreground'",
        pattern: 'bg-primary text-primary-foreground',
        fileLines: [],
      },
      expected: false,
    },
    {
      name: 'negative — exempt marker on same line',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: 'className="bg-primary text-primary-foreground" // Button-primitive exempt — legacy widget',
        pattern: 'bg-primary text-primary-foreground',
        fileLines: ['', '', '', '', 'className="bg-primary text-primary-foreground" // Button-primitive exempt — legacy widget'],
      },
      expected: false,
    },
    {
      name: 'negative — exempt marker 5 lines above',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 8,
        content: '  className="bg-primary text-primary-foreground"',
        pattern: 'bg-primary text-primary-foreground',
        fileLines: [
          '',
          '',
          '// Button-primitive exempt — special widget',
          '<button',
          '  type="button"',
          '  onClick={fn}',
          '  data-testid="x"',
          '  className="bg-primary text-primary-foreground"',
        ],
      },
      expected: false,
    },
    {
      name: 'positive — exempt marker too far above (>6 lines)',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 10,
        content: '  className="bg-primary text-primary-foreground"',
        pattern: 'bg-primary text-primary-foreground',
        fileLines: [
          '',
          '// Button-primitive exempt',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '  className="bg-primary text-primary-foreground"',
        ],
      },
      expected: true,
    },
    {
      name: 'positive — destructive variant inline',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: '  className="rounded-md bg-danger-500 text-white px-4 py-2"',
        pattern: 'bg-danger-500 text-white',
        fileLines: ['', '', '', '', 'className="..."'],
      },
      expected: true,
    },
    {
      name: 'positive — warning variant inline',
      args: {
        path: 'src/renderer/pages/X.tsx',
        lineno: 5,
        content: '  className="rounded bg-warning-500 text-white"',
        pattern: 'bg-warning-500 text-white',
        fileLines: ['', '', '', '', 'className="..."'],
      },
      expected: true,
    },
    {
      name: 'negative — destructive variant in Button.tsx allowed',
      args: {
        path: 'src/renderer/components/ui/Button.tsx',
        lineno: 5,
        content: 'bg-danger-500 text-white hover:bg-danger-600',
        pattern: 'bg-danger-500 text-white',
        fileLines: [],
      },
      expected: false,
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
    console.error(`Button-primitive self-test: ${failed} failed, ${passed} passed`)
    process.exit(2)
  }
  console.log(`Button-primitive self-test: ${passed}/${fixtures.length} fixtures passed`)
}

function runProductionScan() {
  const violations = []
  for (const pattern of PATTERNS) {
    let out
    try {
      out = execSync(
        `grep -rn "${pattern}" ${SCOPE} --include="*.tsx" --exclude-dir=__tests__ || true`,
        { encoding: 'utf-8', timeout: 10_000 },
      ).trim()
    } catch (err) {
      console.error(`grep failed for "${pattern}":`, err.message)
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

      const result = classify({ path, lineno, content, pattern, fileLines })
      if (result.violation) {
        violations.push({ path, lineno, content: content.trim().slice(0, 120), pattern })
      }
    }
  }

  if (violations.length > 0) {
    console.error('Button-primitive kontrakt brutet:')
    console.error(
      'Inline-knapp med primary-token-styling hittad utanför components/ui/Button.tsx.\n' +
        'Använd <Button> från `components/ui/Button` istället, eller markera med\n' +
        '`// Button-primitive exempt` om det finns dokumenterat skäl.\n',
    )
    for (const v of violations) {
      console.error(`  ${v.path}:${v.lineno}  [${v.pattern}]`)
      console.error(`    ${v.content}`)
    }
    process.exit(1)
  }

  console.log(
    'Button-primitive OK — inga inline primary-buttons utanför Button.tsx i src/renderer/.',
  )
}

const isSelfTest = process.argv.includes('--self-test')
if (isSelfTest) {
  selfTest()
} else {
  runProductionScan()
}
