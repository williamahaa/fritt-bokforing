#!/usr/bin/env node
/**
 * Aggregator för alla check:* gates (VS-231).
 *
 * Kör samtliga design/code-quality-checks i sekvens och rapporterar
 * pass/fail per gate. Stoppar EJ vid första fail — alla körs så
 * utvecklare får hela bilden av brutna kontrakt på en run.
 *
 * Speglar CI:s validation-matrix i .github/workflows/ci.yml.
 *
 * Användning:
 *   npm run check:all          # alla gates
 *
 * Exit-koder:
 *   0  alla gates passerade
 *   1  minst ett gate failade
 *   2  intern körning misslyckades (t.ex. saknat script)
 */
import { execSync } from 'node:child_process'

// Speglar CI-stegen i .github/workflows/ci.yml. Håll synkat.
const GATES = [
  'check:m131',
  'check:m133',
  'check:m133-ast',
  'check:m153',
  'check:m144-ast',
  'check:m150-ast',
  'check:m119-migration',
  'check:ipc-handlers',
  'check:dynamic-update',
  'check:button-primitive',
  'check:callout-primitive',
  'check:th-scope',
  'check:dialog-primitive',
  'check:z-index-token',
  'check:icon-button-label',
  'check:then-without-catch',
]

const results = []
let totalDurationMs = 0

for (const gate of GATES) {
  const start = Date.now()
  let status = 'PASS'
  let stderr = ''
  try {
    execSync(`npm run --silent ${gate}`, {
      encoding: 'utf-8',
      stdio: ['ignore', 'ignore', 'pipe'],
      timeout: 60_000,
    })
  } catch (err) {
    status = 'FAIL'
    stderr = (err.stderr ?? '').toString()
  }
  const ms = Date.now() - start
  totalDurationMs += ms
  results.push({ gate, status, ms, stderr })
}

const failed = results.filter((r) => r.status === 'FAIL')
const passed = results.filter((r) => r.status === 'PASS')

console.log('Design/code-quality gates:')
for (const r of results) {
  const icon = r.status === 'PASS' ? '✓' : '✗'
  console.log(`  ${icon} ${r.gate.padEnd(28)} ${r.ms.toString().padStart(5)}ms`)
}
console.log('')
console.log(
  `${passed.length}/${results.length} passed (${(totalDurationMs / 1000).toFixed(1)}s totalt)`,
)

if (failed.length > 0) {
  console.error('')
  console.error('Failed gates:')
  for (const r of failed) {
    console.error(`\n--- ${r.gate} ---`)
    console.error(r.stderr.trim() || '(ingen stderr-output)')
  }
  process.exit(1)
}

process.exit(0)
