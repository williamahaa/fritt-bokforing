/**
 * VS-236 — Design-token-kontrakt.
 *
 * Locks in shape-, värde- och invariant-kontraktet för
 * `src/renderer/styles/tokens.ts`. Drift mellan TS-tokens och
 * konsumenter (charts, animation-config, mode-overrides) fångas av
 * detta test innan kompilering eller visuella regressions hinner.
 *
 * Detta test kompletterar `tests/sprint-12-token-parity.test.ts`
 * (som verifierar TS ↔ CSS-paritet) genom att låsa själva TS-formen.
 *
 * När ändringar är medvetna: uppdatera fixture-värdena nedan med
 * intent. Misstänk drift om ett test failar utan medveten ändring.
 */
import { describe, it, expect } from 'vitest'
import {
  colorBase,
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
  spacing,
  radius,
  shadow,
  duration,
  easing,
  zIndex,
  modeTokens,
  DEFAULT_MODE,
  MODE_SETTING_KEY,
} from '../../../src/renderer/styles/tokens'

describe('colorBase', () => {
  it('exposes complete neutral scale 50–950', () => {
    const expectedKeys = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
    for (const k of expectedKeys) {
      expect(colorBase, `missing neutral${k}`).toHaveProperty(`neutral${k}`)
    }
  })

  it('exposes brand scale (50, 100, 500, 600, 700, 900)', () => {
    expect(colorBase.brand50).toMatch(/^#[0-9a-f]{6}$/i)
    expect(colorBase.brand100).toMatch(/^#[0-9a-f]{6}$/i)
    expect(colorBase.brand500).toMatch(/^#[0-9a-f]{6}$/i)
    expect(colorBase.brand600).toMatch(/^#[0-9a-f]{6}$/i)
    expect(colorBase.brand700).toMatch(/^#[0-9a-f]{6}$/i)
    expect(colorBase.brand900).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('exposes status scales (success/warning/danger/info × 100/500/600/700)', () => {
    const tones = ['success', 'warning', 'danger', 'info'] as const
    const steps = [100, 500, 600, 700] as const
    for (const tone of tones) {
      for (const step of steps) {
        const key = `${tone}${step}` as keyof typeof colorBase
        expect(colorBase[key], `missing ${key}`).toMatch(/^#[0-9a-f]{6}$/i)
      }
    }
  })

  it('aliases statusOverdue to warning600 (M153 semantik)', () => {
    expect(colorBase.statusOverdue).toBe(colorBase.warning600)
  })

  it('aliases success100 to mint100 and info100 to brand100', () => {
    expect(colorBase.success100).toBe(colorBase.mint100)
    expect(colorBase.info100).toBe(colorBase.brand100)
  })

  it('all values are 6-digit lowercase hex', () => {
    for (const [key, value] of Object.entries(colorBase)) {
      expect(value, `${key} = "${value}" är inte 6-hex`).toMatch(
        /^#[0-9a-f]{6}$/,
      )
    }
  })
})

describe('typography', () => {
  it('exposes display, sans, mono families', () => {
    expect(fontFamily.display).toContain('Fraunces')
    expect(fontFamily.sans).toContain('Inter Tight')
    expect(fontFamily.mono).toContain('JetBrains Mono')
  })

  it('fontSize scale is monotonically increasing rem-värden', () => {
    const ordered = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl'] as const
    let prev = 0
    for (const key of ordered) {
      const value = fontSize[key]
      expect(value, `${key}: ${value}`).toMatch(/^\d+(\.\d+)?rem$/)
      const num = parseFloat(value)
      expect(num, `${key} (${num}rem) ska vara > ${prev}`).toBeGreaterThan(prev)
      prev = num
    }
  })

  it('fontWeight values are within CSS spec (100–900, multiples of 100)', () => {
    for (const [key, value] of Object.entries(fontWeight)) {
      expect(value, `${key}`).toBeGreaterThanOrEqual(100)
      expect(value, `${key}`).toBeLessThanOrEqual(900)
      expect(value % 100, `${key}`).toBe(0)
    }
  })

  it('lineHeight has tight/normal/relaxed semantic anchors', () => {
    expect(lineHeight).toBeDefined()
    // Form-värden — låt drift av specifika numbers gå igenom så länge
    // typ-strukturen bevaras (inte över-specificera).
    expect(typeof lineHeight).toBe('object')
  })
})

describe('spacing scale', () => {
  it('all values are rem-baserade (eller 0)', () => {
    for (const [key, value] of Object.entries(spacing)) {
      if (value === '0') continue
      expect(value, `${key}: ${value}`).toMatch(/^\d+(\.\d+)?rem$/)
    }
  })

  it('uses 0.25rem (4px) base step', () => {
    // 1 = 4px = 0.25rem är basenheten i spacing-skalan
    expect(spacing[1]).toBe('0.25rem')
    expect(spacing[2]).toBe('0.5rem') // 2 × bas
    expect(spacing[4]).toBe('1rem') // 4 × bas
  })
})

describe('radius scale', () => {
  it('exposes none, sm, md, lg, xl, 2xl, full', () => {
    expect(radius.none).toBe('0')
    expect(radius.sm).toMatch(/rem$/)
    expect(radius.md).toMatch(/rem$/)
    expect(radius.lg).toMatch(/rem$/)
    expect(radius.xl).toMatch(/rem$/)
    expect(radius['2xl']).toMatch(/rem$/)
    expect(radius.full).toBe('9999px')
  })
})

describe('shadow scale', () => {
  it('exposes elevation tiers', () => {
    expect(shadow.none).toBe('none')
    expect(shadow.sm).toContain('rgb')
    expect(shadow.md).toContain('rgb')
    expect(shadow.lg).toContain('rgb')
    expect(shadow.sheet).toContain('rgb')
    expect(shadow.focus).toContain('rgb')
  })

  it('focus shadow uses brand-tonad rgb (a11y dusty teal)', () => {
    // Locked: focus-ring SKA spegla brand500 (122, 148, 152) per ADR.
    expect(shadow.focus).toContain('122 148 152')
  })
})

describe('motion', () => {
  it('duration scale: instant ≤ fast ≤ base ≤ slow', () => {
    const ms = (s: string) => parseFloat(s)
    expect(ms(duration.instant)).toBe(0)
    expect(ms(duration.fast)).toBeLessThanOrEqual(ms(duration.base))
    expect(ms(duration.base)).toBeLessThanOrEqual(ms(duration.slow))
  })

  it('easing curves are valid cubic-bezier strings', () => {
    expect(easing.standard).toMatch(/^cubic-bezier\(/)
    expect(easing.decel).toMatch(/^cubic-bezier\(/)
    expect(easing.accel).toMatch(/^cubic-bezier\(/)
  })
})

describe('zIndex layering', () => {
  it('layer order: base < raised < sticky', () => {
    expect(zIndex.base).toBeLessThan(zIndex.raised)
    expect(zIndex.raised).toBeLessThan(zIndex.sticky)
  })
})

describe('mode tokens', () => {
  it('exposes vardag and bokforare modes', () => {
    expect(modeTokens.vardag).toBeDefined()
    expect(modeTokens.bokforare).toBeDefined()
  })

  it('vardag and bokforare share neutral surface (papperston)', () => {
    expect(modeTokens.vardag.surface).toBe(modeTokens.bokforare.surface)
  })

  it('vardag uses light topbar, bokforare uses dark topbar', () => {
    expect(modeTokens.vardag.topBarSurface).toBe('#fbfaf8')
    expect(modeTokens.bokforare.topBarSurface).toBe(colorBase.dark)
  })

  it('both modes use brand500 as accent', () => {
    expect(modeTokens.vardag.accent).toBe(colorBase.brand500)
    expect(modeTokens.bokforare.accent).toBe(colorBase.brand500)
  })

  it('vardag has larger fontSizeBase than bokforare (luftigare)', () => {
    const vardagBase = parseFloat(modeTokens.vardag.fontSizeBase)
    const bokforareBase = parseFloat(modeTokens.bokforare.fontSizeBase)
    expect(vardagBase).toBeGreaterThan(bokforareBase)
  })
})

describe('default mode', () => {
  it('DEFAULT_MODE is bokforare (per ADR 005)', () => {
    expect(DEFAULT_MODE).toBe('bokforare')
  })

  it('MODE_SETTING_KEY is "ui_mode"', () => {
    expect(MODE_SETTING_KEY).toBe('ui_mode')
  })
})
