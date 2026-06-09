#!/usr/bin/env node
/**
 * Bundle-size baseline. Bygger renderer och jämför mot
 * `bundle-baseline.json`. Failar om totala JS-size ökar > BUDGET_PCT %.
 *
 * Användning:
 *   npm run check:bundle-size            # diff mot baseline
 *   npm run check:bundle-size -- --save  # spara ny baseline
 *
 * Mätet är medvetet grovt — total renderer-JS efter `vite build`. Per-file-
 * regressioner fångas inte (kräver visualizer). Räcker för att fånga
 * oavsiktlig 2x-explosion när någon importerar t.ex. moment.js.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'

const BASELINE_PATH = 'scripts/bundle-baseline.json'
const BUDGET_PCT = 10 // tillåt 10% storleksökning utan att gate failar
const SAVE = process.argv.includes('--save')
const SKIP_BUILD = process.argv.includes('--skip-build')

function walkDir(dir, accumulator = []) {
  if (!existsSync(dir)) return accumulator
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) walkDir(full, accumulator)
    else if (entry.endsWith('.js') || entry.endsWith('.css')) {
      accumulator.push({ file: full, size: stat.size })
    }
  }
  return accumulator
}

function measure() {
  if (!SKIP_BUILD) {
    console.log('Building renderer...')
    execSync('npm run build:renderer', { stdio: 'inherit' })
  }
  const assets = walkDir('dist/renderer')
  const js = assets.filter((a) => a.file.endsWith('.js'))
  const css = assets.filter((a) => a.file.endsWith('.css'))
  return {
    totalJsBytes: js.reduce((s, a) => s + a.size, 0),
    totalCssBytes: css.reduce((s, a) => s + a.size, 0),
    jsFiles: js.length,
    cssFiles: css.length,
  }
}

const current = measure()
console.log(`\nCurrent: JS ${(current.totalJsBytes / 1024).toFixed(1)} KB (${current.jsFiles} files), CSS ${(current.totalCssBytes / 1024).toFixed(1)} KB (${current.cssFiles} files)`)

if (SAVE) {
  writeFileSync(BASELINE_PATH, JSON.stringify(current, null, 2))
  console.log(`Baseline saved to ${BASELINE_PATH}`)
  process.exit(0)
}

if (!existsSync(BASELINE_PATH)) {
  console.error(
    `No baseline found at ${BASELINE_PATH}. Run with --save first to establish baseline.`,
  )
  // Don't fail; informational on first run.
  process.exit(0)
}

const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
const jsDelta = current.totalJsBytes - baseline.totalJsBytes
const jsDeltaPct = (jsDelta / baseline.totalJsBytes) * 100

console.log(`Baseline: JS ${(baseline.totalJsBytes / 1024).toFixed(1)} KB`)
console.log(
  `Delta:    JS ${jsDelta >= 0 ? '+' : ''}${(jsDelta / 1024).toFixed(1)} KB (${jsDelta >= 0 ? '+' : ''}${jsDeltaPct.toFixed(1)}%)`,
)

if (jsDeltaPct > BUDGET_PCT) {
  console.error(
    `\n✗ Bundle-size ökade ${jsDeltaPct.toFixed(1)}% (budget: ${BUDGET_PCT}%). ` +
      `Granska dependencies eller kör med --save om regressionen är medveten.`,
  )
  process.exit(1)
}

console.log(
  `\nOK — JS-bundle inom ${BUDGET_PCT}% av baseline.`,
)
