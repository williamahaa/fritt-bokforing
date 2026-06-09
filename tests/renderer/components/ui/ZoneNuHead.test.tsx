// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ZoneNuHead } from '../../../../src/renderer/components/ui/ZoneNuHead'

describe('ZoneNuHead', () => {
  it('renderar titel som h2', () => {
    render(<ZoneNuHead title="Verifikat" />)
    const heading = screen.getByRole('heading', { level: 2 })
    expect(heading).toBeInTheDocument()
    expect(heading.textContent).toBe('Verifikat')
  })

  it('renderar sub-rad när sub är satt', () => {
    render(<ZoneNuHead title="Rapport" sub="Q3 2025" />)
    expect(screen.getByText('Q3 2025')).toBeInTheDocument()
  })

  it('utan sub-prop → ingen sub-text rendras', () => {
    const { container } = render(<ZoneNuHead title="Konton" />)
    expect(container.querySelectorAll('p').length).toBe(0)
  })

  it('exponerar testId via data-testid', () => {
    render(<ZoneNuHead title="X" testId="zone-head-x" />)
    expect(screen.getByTestId('zone-head-x')).toBeInTheDocument()
  })

  it('accepterar ReactNode som titel + sub', () => {
    render(
      <ZoneNuHead
        title={<span data-testid="custom-title">Anpassad</span>}
        sub={<em data-testid="custom-sub">Period</em>}
      />,
    )
    expect(screen.getByTestId('custom-title')).toBeInTheDocument()
    expect(screen.getByTestId('custom-sub')).toBeInTheDocument()
  })
})
