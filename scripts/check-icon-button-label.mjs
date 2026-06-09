#!/usr/bin/env node
// Permanent gate: <button>/<Button> vars endast meningsfulla barn är en
// Lucide-ikon (PascalCase JSX-element) MÅSTE ha aria-label.
//
// Heuristik (regex-baserad, false positive-tolerant):
//   <button ... > [whitespace] <SomeIconName .../> [whitespace] </button>
// och samma för <Button>. Om aria-label saknas → flagga.
//
// WCAG 4.1.2 Name, Role, Value. Audit-fynd A11y P0 (Shareholders, Inbox).
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const SELF_TEST = process.argv.includes('--self-test')

// Pattern: <button [attrs]>WHITESPACE<UpperCaseName [attrs] />WHITESPACE</button>
// where [attrs] does not contain aria-label or aria-labelledby
const ICON_BUTTON_RE =
  /<(button|Button)\b([^>]*)>\s*<([A-Z]\w+)\b([^>]*)\/>\s*<\/(button|Button)>/g

function scan(content, file) {
  const violations = []
  let match
  ICON_BUTTON_RE.lastIndex = 0
  while ((match = ICON_BUTTON_RE.exec(content)) !== null) {
    const [full, , attrs, iconName] = match
    // Skip if any aria-label / aria-labelledby in button attrs
    if (/\baria-label\s*=/.test(attrs) || /\baria-labelledby\s*=/.test(attrs)) {
      continue
    }
    // Skip if Button passes ariaLabel via prop (Button-primitive convention)
    if (/\bariaLabel\s*=/.test(attrs)) continue
    // Skip if a textContent slot exists — e.g. {label} child siblings
    // Only flag pure icon-as-only-child case
    const line = content.slice(0, match.index).split('\n').length
    violations.push({
      file,
      line,
      icon: iconName,
      snippet: full.replace(/\s+/g, ' ').slice(0, 140),
    })
  }
  return violations
}

if (SELF_TEST) {
  const cases = [
    {
      name: 'icon-only button no aria-label — fail',
      src: '<button onClick={x}><Trash2 className="h-4 w-4" /></button>',
      shouldFail: true,
    },
    {
      name: 'icon-only Button no aria-label — fail',
      src: '<Button variant="ghost"><Pencil /></Button>',
      shouldFail: true,
    },
    {
      name: 'icon-only with aria-label — pass',
      src: '<button aria-label="Radera"><Trash2 /></button>',
      shouldFail: false,
    },
    {
      name: 'button with text + icon — pass',
      src: '<button>Spara <Save /></button>',
      shouldFail: false,
    },
    {
      name: 'button with leftIcon prop — pass',
      src: '<Button leftIcon={<Save />}>Spara</Button>',
      shouldFail: false,
    },
    {
      name: 'Button with ariaLabel prop — pass',
      src: '<Button ariaLabel="Stäng"><X /></Button>',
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
    console.error(`${v.file}:${v.line}  [${v.icon}]  ${v.snippet}`)
    total++
  }
}

if (total > 0) {
  console.error(
    `\n${total} icon-only buttons without aria-label. WCAG 4.1.2.`,
  )
  process.exit(1)
}
console.log(`OK — all icon-only buttons have aria-label.`)
