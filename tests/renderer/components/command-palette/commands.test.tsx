import { describe, it, expect, vi } from 'vitest'
import {
  filterCommands,
  filterByMode,
  buildBokforareCommands,
  buildSystemCommands,
  buildRecentItemsCommands,
} from '../../../../src/renderer/components/command-palette/commands'

describe('filterCommands — substring-match på label + keywords', () => {
  const cmds = buildBokforareCommands(() => {})

  it('tomt query → returnerar alla (kopia, ej alias)', () => {
    const out = filterCommands(cmds, '')
    expect(out).toHaveLength(cmds.length)
    expect(out).not.toBe(cmds)
  })

  it('whitespace-only query behandlas som tomt', () => {
    expect(filterCommands(cmds, '   ')).toHaveLength(cmds.length)
  })

  it('matchar på label (case-insensitive)', () => {
    const out = filterCommands(cmds, 'fAkt')
    expect(out.some((c) => c.id === 'nav.income')).toBe(true)
    expect(out.some((c) => c.id === 'create.invoice')).toBe(true)
  })

  it('matchar på keyword även när label saknar termen', () => {
    // 'BAS' är keyword till nav.accounts (label="Kontoplan")
    const out = filterCommands(cmds, 'BAS')
    expect(out.some((c) => c.id === 'nav.accounts')).toBe(true)
  })

  it('returnerar tom lista när inget matchar', () => {
    expect(filterCommands(cmds, 'xyzzyqq')).toHaveLength(0)
  })
})

describe('filterByMode', () => {
  const sysCmds = buildSystemCommands({ switchToVardag: () => {} })

  it('inkluderar kommandon utan modes-prop i alla lägen', () => {
    const navCmds = buildBokforareCommands(() => {})
    expect(filterByMode(navCmds, 'vardag')).toHaveLength(navCmds.length)
    expect(filterByMode(navCmds, 'bokforare')).toHaveLength(navCmds.length)
  })

  it('switch-to-vardag visas bara i bokforare-läget', () => {
    expect(
      filterByMode(sysCmds, 'bokforare').some(
        (c) => c.id === 'system.switch-to-vardag',
      ),
    ).toBe(true)
    expect(
      filterByMode(sysCmds, 'vardag').some(
        (c) => c.id === 'system.switch-to-vardag',
      ),
    ).toBe(false)
  })
})

describe('buildBokforareCommands', () => {
  it('alla commands har stabilt id, label, section', () => {
    const cmds = buildBokforareCommands(() => {})
    for (const cmd of cmds) {
      expect(cmd.id).toMatch(/^[a-z]+\./)
      expect(cmd.label.length).toBeGreaterThan(0)
      expect(['navigation', 'create', 'view', 'system']).toContain(cmd.section)
    }
  })

  it('alla id är unika', () => {
    const cmds = buildBokforareCommands(() => {})
    const ids = cmds.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('run() dispatchar till navigate-callback', () => {
    const navigate = vi.fn()
    const cmds = buildBokforareCommands(navigate)
    cmds.find((c) => c.id === 'nav.overview')!.run()
    expect(navigate).toHaveBeenCalledWith('/overview')
  })
})

describe('buildSystemCommands — conditional inclusion', () => {
  it('innehåller bara switch-to-vardag när enbart switchToVardag callback ges', () => {
    const list = buildSystemCommands({ switchToVardag: () => {} })
    expect(list).toHaveLength(1)
    expect(list[0].id).toBe('system.switch-to-vardag')
  })

  it('inkluderar backup när callback ges', () => {
    const list = buildSystemCommands({
      switchToVardag: () => {},
      createBackup: () => {},
    })
    expect(list.some((c) => c.id === 'system.backup-create')).toBe(true)
  })

  it('inkluderar re-transfer-IB när callback ges', () => {
    const list = buildSystemCommands({
      switchToVardag: () => {},
      reTransferOpeningBalance: () => {},
    })
    expect(list.some((c) => c.id === 'system.re-transfer-ib')).toBe(true)
  })
})

describe('buildRecentItemsCommands', () => {
  it('mappar items till command-objekt med view.recent-prefix', () => {
    const navigate = vi.fn()
    const cmds = buildRecentItemsCommands(navigate, [
      {
        id: 'inv-12',
        label: 'Faktura A12 — Acme',
        keywords: ['acme', 'a12'],
        path: '/income/view/12',
      },
    ])
    expect(cmds).toHaveLength(1)
    expect(cmds[0].id).toBe('view.recent.inv-12')
    expect(cmds[0].section).toBe('view')
    cmds[0].run()
    expect(navigate).toHaveBeenCalledWith('/income/view/12')
  })

  it('returnerar tom array vid tom items-lista', () => {
    expect(buildRecentItemsCommands(() => {}, [])).toHaveLength(0)
  })
})
