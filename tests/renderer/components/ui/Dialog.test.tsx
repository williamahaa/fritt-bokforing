// @vitest-environment jsdom
/**
 * Dialog-primitive tests — kontrakt:
 * - Renderar overlay + panel när open=true
 * - Stänger via onOpenChange (Escape, X)
 * - Respekterar size-varianter
 * - aria-labelledby/describedby propageras
 * - axe-clean
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupMockIpc } from '../../../setup/mock-ipc'
import {
  Dialog,
  DialogPanel,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '../../../../src/renderer/components/ui/Dialog'
import { Button } from '../../../../src/renderer/components/ui/Button'
import { renderWithProviders } from '../../../helpers/render-with-providers'

beforeEach(() => {
  setupMockIpc()
})

function Fixture({
  open,
  onOpenChange,
  size,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'fullscreen'
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPanel
        size={size}
        aria-labelledby="t"
        aria-describedby="d"
        data-testid="panel"
      >
        <DialogTitle id="t">Titel</DialogTitle>
        <DialogDescription id="d">Beskrivning</DialogDescription>
        <DialogClose asChild>
          <Button>Stäng</Button>
        </DialogClose>
      </DialogPanel>
    </Dialog>
  )
}

describe('Dialog', () => {
  it('renders title + description when open', async () => {
    await renderWithProviders(<Fixture open={true} onOpenChange={() => {}} />)
    expect(screen.getByText('Titel')).toBeInTheDocument()
    expect(screen.getByText('Beskrivning')).toBeInTheDocument()
  })

  it('does not render content when closed', async () => {
    await renderWithProviders(
      <Fixture open={false} onOpenChange={() => {}} />,
      { axeCheck: false }, // M133 exempt — closed dialog has nothing to axe
    )
    expect(screen.queryByText('Titel')).not.toBeInTheDocument()
  })

  it('calls onOpenChange(false) on Escape', async () => {
    const onOpenChange = vi.fn()
    await renderWithProviders(<Fixture open={true} onOpenChange={onOpenChange} />)
    await userEvent.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('calls onOpenChange(false) when close button clicked', async () => {
    const onOpenChange = vi.fn()
    await renderWithProviders(<Fixture open={true} onOpenChange={onOpenChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Stäng' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('panel has z-modal token, not literal z-50', async () => {
    await renderWithProviders(<Fixture open={true} onOpenChange={() => {}} />)
    const panel = screen.getByTestId('panel')
    expect(panel.className).toContain('z-[var(--z-modal)]')
    expect(panel.className).not.toContain('z-50')
  })

  it('respects size variants', async () => {
    const { unmount } = await renderWithProviders(
      <Fixture open={true} onOpenChange={() => {}} size="lg" />,
    )
    expect(screen.getByTestId('panel').className).toContain('max-w-lg')
    unmount()
  })

  it('aria-labelledby and aria-describedby propagate', async () => {
    await renderWithProviders(<Fixture open={true} onOpenChange={() => {}} />)
    const panel = screen.getByTestId('panel')
    expect(panel).toHaveAttribute('aria-labelledby', 't')
    expect(panel).toHaveAttribute('aria-describedby', 'd')
  })
})
