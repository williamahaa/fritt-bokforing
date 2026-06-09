#!/usr/bin/env node
// Permanent gate: every <th> in src/renderer/**/*.tsx must declare scope.
// Valid: col | row | colgroup | rowgroup. WCAG 1.3.1.
//
// Self-test ensures the regex catches missing-scope and tolerates existing
// scope="col"/scope="row", multiline tags, and string-literals.
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const SELF_TEST = process.argv.includes('--self-test')

function scan(content, file) {
  const lines = content.split('\n')
  const violations = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // Match <th followed by whitespace, >, or end-of-line (multiline tag).
    if (!/<th(\s|>|$)/.test(line)) continue
    const trimmed = line.trim()
    // Skip line comments
    if (trimmed.startsWith('//')) continue
    // Skip <th inside string literal: "...<th..." or '...<th...' or `...<th...`
    if (/["'`][^"'`\n]*<th[^"'`\n]*["'`]/.test(line)) continue
    // Build multi-line combined view (next 5 lines until closing >)
    let combined = line
    let j = i
    while (!combined.includes('>') && j < lines.length - 1 && j - i < 5) {
      j++
      combined += '\n' + lines[j]
    }
    if (/<th[^>]*\bscope=/.test(combined)) continue
    violations.push({ file, line: i + 1, snippet: line.trim().slice(0, 100) })
  }
  return violations
}

if (SELF_TEST) {
  const cases = [
    { src: '<th>Foo</th>', shouldFail: true, name: 'plain <th>' },
    { src: '<th scope="col">Foo</th>', shouldFail: false, name: '<th scope="col">' },
    { src: '<th scope="row">Foo</th>', shouldFail: false, name: '<th scope="row">' },
    { src: '<th\n  scope="col"\n  className="x">', shouldFail: false, name: 'multiline with scope' },
    { src: '<th\n  className="x">', shouldFail: true, name: 'multiline without scope' },
    { src: '// example: <th>foo</th>', shouldFail: false, name: 'comment' },
    { src: 'const s = "<th>";', shouldFail: false, name: 'string literal' },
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

const files = execSync('grep -rln "<th[ >]" src/renderer/ --include="*.tsx"', {
  encoding: 'utf8',
})
  .trim()
  .split('\n')
  .filter(Boolean)

let total = 0
for (const file of files) {
  const violations = scan(readFileSync(file, 'utf8'), file)
  for (const v of violations) {
    console.error(`${v.file}:${v.line}  ${v.snippet}`)
    total++
  }
}

if (total > 0) {
  console.error(`\n${total} <th> cells missing scope="col" (or scope="row"). WCAG 1.3.1.`)
  process.exit(1)
}
console.log(`OK — all <th> in src/renderer have scope attribute.`)
