#!/usr/bin/env node
// Permanent gate: dialog-scaffold (Radix Dialog.Overlay + Dialog.Content med
// fixed-positioning) får bara förekomma i src/renderer/components/ui/Dialog.tsx.
// Övriga konsumeneter måste använda Dialog/DialogPanel-primitive.
//
// Förhindrar regression av design-audit P0-1 (15+ duplicerade dialog-skelett).
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const SELF_TEST = process.argv.includes('--self-test')

// Filer som FÅR ha raw Radix Dialog-scaffold:
// - Dialog.tsx själv (primitive-implementation)
// - ConfirmDialog/ConfirmFinalizeDialog (använder AlertDialog, separat primitive)
// - BottomSheet (egen sheet-primitive, inte centrerad dialog)
const ALLOWED = new Set([
  'src/renderer/components/ui/Dialog.tsx',
  'src/renderer/components/ui/ConfirmDialog.tsx',
  'src/renderer/components/ui/ConfirmFinalizeDialog.tsx',
  'src/renderer/components/ui/BottomSheet.tsx',
])

// Legacy-konsumenter som inte migrerats än. Bucket C deliveras inkrementellt;
// nya filer blockeras direkt (måste använda primitive), befintliga migreras
// i takt med övrig refactoring. Lägg INTE till nya filer här — migrera dem.
//
// Återstår (medvetna specialfall):
// - CommandPalette: top:20vh-positioning + z-command-palette ladder.
//   Inte en centrerad modal — semantiskt en kommandopalett. Behåller egen
//   Radix-implementation.
const LEGACY_TODO = new Set([
  'src/renderer/components/command-palette/CommandPalette.tsx',
])

function scan(content, file) {
  // Trigger: import * as Dialog from '@radix-ui/react-dialog' AND uses Dialog.Overlay or Dialog.Portal
  const hasRawImport = /import\s+\*\s+as\s+\w+\s+from\s+['"]@radix-ui\/react-dialog['"]/.test(
    content,
  )
  if (!hasRawImport) return []
  if (ALLOWED.has(file) || LEGACY_TODO.has(file)) return []
  // Look for `<X.Overlay` or `<X.Content` where X is the namespace import.
  const importMatch = content.match(
    /import\s+\*\s+as\s+(\w+)\s+from\s+['"]@radix-ui\/react-dialog['"]/,
  )
  if (!importMatch) return []
  const ns = importMatch[1]
  const overlayRe = new RegExp(`<${ns}\\.Overlay\\b`)
  const contentRe = new RegExp(`<${ns}\\.Content\\b`)
  if (!overlayRe.test(content) || !contentRe.test(content)) return []
  return [
    {
      file,
      message:
        `Använd <Dialog>/<DialogPanel> från './Dialog' istället för raw Radix-scaffold.\n` +
        `  (Allowlist: ${[...ALLOWED].join(', ')}.)`,
    },
  ]
}

if (SELF_TEST) {
  const cases = [
    {
      name: 'raw scaffold in page file — should fail',
      src: `import * as Dialog from '@radix-ui/react-dialog'\n<Dialog.Overlay /><Dialog.Content />`,
      file: 'src/renderer/pages/X.tsx',
      shouldFail: true,
    },
    {
      name: 'primitive itself — should pass',
      src: `import * as RadixDialog from '@radix-ui/react-dialog'\n<RadixDialog.Overlay />`,
      file: 'src/renderer/components/ui/Dialog.tsx',
      shouldFail: false,
    },
    {
      name: 'consumer using primitive — should pass',
      src: `import { Dialog, DialogPanel } from './Dialog'\n<Dialog><DialogPanel /></Dialog>`,
      file: 'src/renderer/components/ui/Foo.tsx',
      shouldFail: false,
    },
    {
      name: 'import without usage — should pass',
      src: `import * as Dialog from '@radix-ui/react-dialog'\n// no usage`,
      file: 'src/renderer/pages/X.tsx',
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

const files = execSync(
  'grep -rln "@radix-ui/react-dialog" src/renderer/ --include="*.tsx"',
  { encoding: 'utf8' },
)
  .trim()
  .split('\n')
  .filter(Boolean)

let total = 0
for (const file of files) {
  const violations = scan(readFileSync(file, 'utf8'), file)
  for (const v of violations) {
    console.error(`${v.file}\n  ${v.message}`)
    total++
  }
}

if (total > 0) {
  console.error(
    `\n${total} files use raw Radix Dialog-scaffold. Migrate to <Dialog>/<DialogPanel>.`,
  )
  process.exit(1)
}
console.log(`OK — all dialogs route through Dialog/DialogPanel primitive.`)
