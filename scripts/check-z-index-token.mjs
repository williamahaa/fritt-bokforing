#!/usr/bin/env node
// Permanent gate: numeriska Tailwind z-N klasser (z-10, z-20, ..., z-50) är
// förbjudna i src/renderer/**/*.tsx. Använd CSS variabel-ladder istället:
//   z-[var(--z-overlay)]  (=50)
//   z-[var(--z-modal)]    (=60)
//   z-[var(--z-toast)]    (=70)
//   z-[var(--z-command-palette)]  (=80)
//
// Bakgrund (design-audit P1-1): `z-50` literal hittas 40 ggr,
// `z-[var(--z-...)]` bara 6 ggr. Inkonsekvent stacking gör att t.ex.
// CompanySwitcher (z-40) hamnar under dialog-overlay.
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const SELF_TEST = process.argv.includes('--self-test')

// Filer som FÅR ha literala z-N:
// - tokens.css (definierar lager-namnen)
// - Tailwind config-filer
// - Dialog.tsx-primitiv är redan token-baserad
const ALLOWED = new Set([])

// Filer som inte migrerats än. Specialfall där z-ladder behöver utredas
// (CompanySwitcher har z-dropdown, inte z-modal — gate skulle felflagga).
const LEGACY_TODO = new Set([
  'src/renderer/components/layout/CompanySwitcher.tsx',
  'src/renderer/pages/PageInbox.tsx',
])

const Z_LITERAL = /\bz-\d+\b/g

function scan(content, file) {
  if (ALLOWED.has(file) || LEGACY_TODO.has(file)) return []
  const lines = content.split('\n')
  const violations = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // Skip comments
    const trimmed = line.trim()
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue
    const matches = line.match(Z_LITERAL)
    if (!matches) continue
    // Skip line if it's inside a string literal that's NOT a className attribute.
    // Heuristic: only flag occurrences inside className="..." or className={"..."}.
    for (const m of matches) {
      // Check m's context: must appear in a className-like position.
      // Simple test: does the line contain `className=` or `class=`?
      if (/className=|class=/.test(line)) {
        violations.push({ file, line: i + 1, token: m, snippet: trimmed.slice(0, 120) })
      }
    }
  }
  return violations
}

if (SELF_TEST) {
  const cases = [
    {
      name: 'className with z-50 — fail',
      src: 'const x = <div className="z-50 fixed" />',
      file: 'src/renderer/X.tsx',
      shouldFail: true,
    },
    {
      name: 'className with z-[var(--z-modal)] — pass',
      src: 'const x = <div className="z-[var(--z-modal)]" />',
      file: 'src/renderer/X.tsx',
      shouldFail: false,
    },
    {
      name: 'z-50 in non-className context — pass',
      src: 'const note = "use z-50 as fallback"',
      file: 'src/renderer/X.tsx',
      shouldFail: false,
    },
    {
      name: 'comment containing z-50 — pass',
      src: '// z-50 used historically',
      file: 'src/renderer/X.tsx',
      shouldFail: false,
    },
    {
      name: 'legacy-allowed file with z-50 — pass',
      src: '<div className="z-50" />',
      file: 'src/renderer/components/layout/CompanySwitcher.tsx',
      shouldFail: false,
    },
  ]
  let failed = 0
  for (const c of cases) {
    const v = scan(c.src, c.file)
    const flagged = v.length > 0
    if (flagged !== c.shouldFail) {
      console.error(`SELF-TEST FAIL: "${c.name}" — expected ${c.shouldFail ? 'flag' : 'pass'}, got ${flagged ? 'flag' : 'pass'}`)
      failed++
    }
  }
  if (failed > 0) {
    console.error(`\n${failed} self-test failures.`)
    process.exit(1)
  }
  console.log(`Self-test: ${cases.length}/${cases.length} passed.`)
  process.exit(0)
}

const files = execSync('find src/renderer -name "*.tsx" -type f', {
  encoding: 'utf8',
})
  .trim()
  .split('\n')
  .filter(Boolean)

let total = 0
for (const file of files) {
  const violations = scan(readFileSync(file, 'utf8'), file)
  for (const v of violations) {
    console.error(`${v.file}:${v.line}  [${v.token}]  ${v.snippet}`)
    total++
  }
}

if (total > 0) {
  console.error(
    `\n${total} z-index literals (z-N) found in className. ` +
      `Use z-[var(--z-overlay|modal|toast|command-palette)] instead.`,
  )
  process.exit(1)
}
console.log(`OK — all z-index values route through CSS token ladder.`)
