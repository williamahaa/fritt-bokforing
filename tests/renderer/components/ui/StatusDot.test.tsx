// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { StatusDot } from '../../../../src/renderer/components/ui/StatusDot'

describe('StatusDot — token-baserad status-indikator (VS-194)', () => {
  it.each(['mint', 'warning', 'danger', 'info'] as const)(
    'renderar tone=%s med token-färg',
    (tone) => {
      const { container } = render(<StatusDot tone={tone} />)
      const span = container.querySelector('span')!
      expect(span.style.background).toContain('var(--color-')
    },
  )

  it('är aria-hidden (decorative)', () => {
    const { container } = render(<StatusDot tone="mint" />)
    expect(container.querySelector('span')!.getAttribute('aria-hidden')).toBe(
      'true',
    )
  })

  it('passes data-testid through', () => {
    const { container } = render(
      <StatusDot tone="info" data-testid="my-dot" />,
    )
    expect(container.querySelector('[data-testid="my-dot"]')).not.toBeNull()
  })

  it('har 6×6px (h-1.5 w-1.5) rundad form', () => {
    const { container } = render(<StatusDot tone="mint" />)
    const span = container.querySelector('span')!
    expect(span.className).toContain('h-1.5')
    expect(span.className).toContain('w-1.5')
    expect(span.className).toContain('rounded-full')
  })
})
