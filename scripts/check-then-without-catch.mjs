#!/usr/bin/env node
// Permanent gate: `window.api.foo().then(...)` och `window.auth.foo().then(...)`
// utan `.catch(...)` orsakar tysta hängande UI:n vid IPC-rejection
// (audit P1 — useAuth/LockScreen-class buggar).
//
// Heuristik: hitta `.then(` på en `window.api`/`window.auth`-kedja och kontrollera
// om följande call-chain innehåller `.catch(`. Lämnar `await`-versioner ifred
// (try/catch täcker dem).
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const SELF_TEST = process.argv.includes('--self-test')

// Heuristik: hitta blocket från `window.api.X(` eller `window.auth.X(` till
// nästa `;` / `}` / blank-line, och titta efter `.then(` och `.catch(`.
function scan(content, file) {
  const violations = []
  // Find each `window.api.X(...)` or `window.auth.X(...)` expression-statement start.
  const triggerRe = /(window\.(?:api|auth)\.\w+)\s*\(/g
  let m
  while ((m = triggerRe.exec(content)) !== null) {
    // Walk forward to find the end of the call chain (heuristic: scan until
    // depth-balanced parens close and then check for trailing .then(...).catch(...) sequence).
    const start = m.index
    // Take up to 2KB ahead to look at full chain.
    const slice = content.slice(start, start + 2000)
    // Stop at first top-level `;` or `}` or two consecutive newlines.
    let depth = 0
    let end = slice.length
    for (let i = 0; i < slice.length; i++) {
      const ch = slice[i]
      if (ch === '(' || ch === '[' || ch === '{') depth++
      else if (ch === ')' || ch === ']' || ch === '}') {
        depth--
        if (depth < 0) {
          end = i
          break
        }
      } else if (depth === 0 && ch === ';') {
        end = i
        break
      }
    }
    const block = slice.slice(0, end)
    if (!block.includes('.then(')) continue
    if (block.includes('.catch(')) continue
    // Skip if entire block is preceded by `await ` (try/catch responsibility)
    const before = content.slice(Math.max(0, start - 10), start)
    if (/\bawait\s*$/.test(before)) continue
    const line = content.slice(0, start).split('\n').length
    violations.push({
      file,
      line,
      call: m[1],
      snippet: block.replace(/\s+/g, ' ').slice(0, 140),
    })
  }
  return violations
}

if (SELF_TEST) {
  const cases = [
    {
      name: 'window.api.foo().then() utan catch — fail',
      src: `window.api.getThing().then((r) => setData(r))`,
      shouldFail: true,
    },
    {
      name: 'window.api.foo().then().catch() — pass',
      src: `window.api.getThing().then((r) => setData(r)).catch((e) => log(e))`,
      shouldFail: false,
    },
    {
      name: 'await window.api.foo() — pass (try/catch ansvarar)',
      src: `await window.api.getThing()`,
      shouldFail: false,
    },
    {
      name: 'multiline then utan catch — fail',
      src: `window.auth.status().then((res) => {\n  setUsers(res)\n})`,
      shouldFail: true,
    },
    {
      name: 'multiline then + catch — pass',
      src: `window.auth.status().then((res) => {\n  setUsers(res)\n}).catch((e) => log(e))`,
      shouldFail: false,
    },
    {
      name: 'irrelevant then on Promise.all — pass (no window.api/auth)',
      src: `Promise.all([a, b]).then(([x, y]) => x + y)`,
      shouldFail: false,
    },
  ]
  let failed = 0
  for (const c of cases) {
    const v = scan(c.src, 'inline')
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

const files = execSync(
  'find src/renderer -type f \\( -name "*.tsx" -o -name "*.ts" \\)',
  { encoding: 'utf8' },
)
  .trim()
  .split('\n')
  .filter(Boolean)

let total = 0
for (const file of files) {
  const violations = scan(readFileSync(file, 'utf8'), file)
  for (const v of violations) {
    console.error(`${v.file}:${v.line}  [${v.call}]  ${v.snippet}`)
    total++
  }
}

if (total > 0) {
  console.error(
    `\n${total} window.api/auth.X().then() utan .catch(). ` +
      `Lägg till .catch eller använd useIpcQuery/await med try/catch.`,
  )
  process.exit(1)
}
console.log(`OK — alla window.api/auth-chains har .catch eller använder await.`)
