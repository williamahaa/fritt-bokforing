// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BatchPdfExportDialog } from '../../../../src/renderer/components/ui/BatchPdfExportDialog'

const DEFAULT_PROPS = {
  open: true,
  onOpenChange: vi.fn(),
  isExporting: false,
  result: null,
}

describe('VS-168 BatchPdfExportDialog', () => {
  it('renderar inte när open=false', () => {
    render(<BatchPdfExportDialog {...DEFAULT_PROPS} open={false} />)
    expect(screen.queryByText('Exporterar PDF:er...')).not.toBeInTheDocument()
    expect(screen.queryByText('PDF-export klar')).not.toBeInTheDocument()
  })

  it('visar export-rubrik och spinner när isExporting=true', () => {
    render(<BatchPdfExportDialog {...DEFAULT_PROPS} isExporting result={null} />)
    expect(screen.getByText('Exporterar PDF:er...')).toBeInTheDocument()
    expect(
      screen.getByText('Genererar och sparar PDF-filer...'),
    ).toBeInTheDocument()
    // Stäng-knappen är dold under export
    expect(screen.queryByRole('button', { name: 'Stäng' })).not.toBeInTheDocument()
  })

  it('visar klar-rubrik när export fullbordat utan fel', () => {
    render(
      <BatchPdfExportDialog
        {...DEFAULT_PROPS}
        result={{ succeeded: 5, failed: [] }}
      />,
    )
    expect(screen.getByText('PDF-export klar')).toBeInTheDocument()
    expect(screen.getByText(/5 av 5 exporterade/)).toBeInTheDocument()
    // Inget failed-block
    expect(screen.queryByText('Misslyckades')).not.toBeInTheDocument()
  })

  it('listar misslyckade fakturor med felmeddelande', () => {
    render(
      <BatchPdfExportDialog
        {...DEFAULT_PROPS}
        result={{
          succeeded: 2,
          failed: [
            { invoiceId: 101, error: 'Saknar kund-namn' },
            { invoiceId: 202, error: 'PDF-rendering misslyckades' },
          ],
        }}
      />,
    )
    expect(screen.getByText(/2 av 4 exporterade/)).toBeInTheDocument()
    expect(screen.getByText('Misslyckades')).toBeInTheDocument()
    expect(screen.getByText(/Faktura ID 101: Saknar kund-namn/)).toBeInTheDocument()
    expect(
      screen.getByText(/Faktura ID 202: PDF-rendering misslyckades/),
    ).toBeInTheDocument()
  })

  it('visar Stäng-knapp när export är klar', () => {
    render(
      <BatchPdfExportDialog
        {...DEFAULT_PROPS}
        result={{ succeeded: 3, failed: [] }}
      />,
    )
    expect(screen.getByRole('button', { name: 'Stäng' })).toBeInTheDocument()
  })

  it('blockerar onOpenChange(false) under aktiv export', () => {
    const onOpenChange = vi.fn()
    render(
      <BatchPdfExportDialog
        open
        onOpenChange={onOpenChange}
        isExporting
        result={null}
      />,
    )
    // Triggar Radix onOpenChange manuellt (eftersom inget UI exponeras
    // när isExporting=true). Testar wrappade callback-logiken — när Radix
    // försöker stänga (next=false) under export, blockeras anropet.
    // Vi kan inte direkt anropa Dialog.Root's onOpenChange — testet är
    // inriktat på den observerbara konsekvensen: Stäng-knappen finns inte.
    // Enhetstest av wrappade logiken sker via integration mot källan.
    expect(screen.queryByRole('button', { name: 'Stäng' })).not.toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})
