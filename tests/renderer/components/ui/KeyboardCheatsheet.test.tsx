// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupMockIpc } from '../../../setup/mock-ipc'
import { renderWithProviders } from '../../../helpers/render-with-providers'
import { KeyboardCheatsheet } from '../../../../src/renderer/components/ui/KeyboardCheatsheet'

beforeEach(() => {
  setupMockIpc()
})

describe('KeyboardCheatsheet (VS-165)', () => {
  it('axe-check passes when open', async () => {
    const { axeResults } = await renderWithProviders(
      <KeyboardCheatsheet open onOpenChange={vi.fn()} />,
    )
    expect(axeResults?.violations).toEqual([])
  })

  it('renders title and shortcut groups when open', async () => {
    await renderWithProviders(
      <KeyboardCheatsheet open onOpenChange={vi.fn()} />,
      { axeCheck: false }, // M133 exempt — dedicated axe test above
    )
    expect(screen.getByText('Tangentbordsgenvägar')).toBeInTheDocument()
    expect(screen.getByText('Vardag')).toBeInTheDocument()
    expect(screen.getByText('I sheets')).toBeInTheDocument()
    expect(screen.getByText('Bokför kostnad')).toBeInTheDocument()
    expect(screen.getByText('Skapa faktura')).toBeInTheDocument()
    expect(screen.getByText('Stäng utan att spara')).toBeInTheDocument()
  })

  it('renders nothing when closed', async () => {
    await renderWithProviders(
      <KeyboardCheatsheet open={false} onOpenChange={vi.fn()} />,
      { axeCheck: false }, // M133 exempt — dedicated axe test above
    )
    expect(screen.queryByTestId('keyboard-cheatsheet')).not.toBeInTheDocument()
  })

  it('calls onOpenChange(false) when close button clicked', async () => {
    const onOpenChange = vi.fn()
    await renderWithProviders(
      <KeyboardCheatsheet open onOpenChange={onOpenChange} />,
      { axeCheck: false }, // M133 exempt — dedicated axe test above
    )
    await userEvent.click(screen.getByTestId('keyboard-cheatsheet-close'))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('calls onOpenChange(false) on Escape', async () => {
    const onOpenChange = vi.fn()
    await renderWithProviders(
      <KeyboardCheatsheet open onOpenChange={onOpenChange} />,
      { axeCheck: false }, // M133 exempt — dedicated axe test above
    )
    await userEvent.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  // VS-169 — bokforare-mode
  it('mode="bokforare" visar Bokförare-genvägar', async () => {
    await renderWithProviders(
      <KeyboardCheatsheet open mode="bokforare" onOpenChange={vi.fn()} />,
      { axeCheck: false }, // M133 exempt — dedicated axe test above
    )
    expect(screen.getByText('Snabbkommandon i Bokförare-läget.')).toBeInTheDocument()
    expect(screen.getByText('Navigation')).toBeInTheDocument()
    expect(screen.getByText('I formulär')).toBeInTheDocument()
    expect(screen.getByText('Öppna kommandopalett (sök allt)')).toBeInTheDocument()
    expect(screen.getByText('Spara utkast')).toBeInTheDocument()
    expect(screen.getByText('Spara och bokför')).toBeInTheDocument()
    expect(screen.getByText('Vardag-läget')).toBeInTheDocument()
    expect(screen.queryByText('Vardag')).not.toBeInTheDocument() // ingen vardag-grupp
  })

  it('mode="bokforare" axe-check passes', async () => {
    const { axeResults } = await renderWithProviders(
      <KeyboardCheatsheet open mode="bokforare" onOpenChange={vi.fn()} />,
    )
    expect(axeResults?.violations).toEqual([])
  })

  it('default-mode = vardag (subtitle nämner Vardag-läget)', async () => {
    await renderWithProviders(
      <KeyboardCheatsheet open onOpenChange={vi.fn()} />,
      { axeCheck: false }, // M133 exempt — dedicated axe test above
    )
    expect(screen.getByText('Snabbkommandon i Vardag-läget.')).toBeInTheDocument()
  })
})
