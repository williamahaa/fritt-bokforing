import { useRef } from 'react'
import {
  Dialog,
  DialogPanel,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from './Dialog'
import { Callout } from './Callout'
import { Button } from './Button'

interface BatchPdfExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isExporting: boolean
  result: {
    succeeded: number
    failed: Array<{ invoiceId: number; error: string }>
  } | null
}

export function BatchPdfExportDialog({
  open,
  onOpenChange,
  isExporting,
  result,
}: BatchPdfExportDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isExporting) return
        onOpenChange(next)
      }}
    >
      <DialogPanel
          onOpenAutoFocus={(e) => {
            if (!isExporting) {
              e.preventDefault()
              closeRef.current?.focus()
            }
          }}
          onEscapeKeyDown={(e) => {
            // Block Escape under export så användaren inte avbryter mid-flow.
            if (isExporting) e.preventDefault()
          }}
          onPointerDownOutside={(e) => {
            if (isExporting) e.preventDefault()
          }}
          size="md"
        >
          <DialogTitle className="mb-2 text-base font-semibold">
            {isExporting ? 'Exporterar PDF:er...' : 'PDF-export klar'}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {isExporting
              ? 'Genererar och sparar PDF-filer.'
              : 'Resultat av batch-PDF-export.'}
          </DialogDescription>

          {isExporting && (
            <div className="flex items-center gap-3 py-4">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <span className="text-sm text-muted-foreground">
                Genererar och sparar PDF-filer...
              </span>
            </div>
          )}

          {result && (
            <>
              <p className="mb-4 text-sm text-muted-foreground">
                {result.succeeded} av {result.succeeded + result.failed.length}{' '}
                exporterade
              </p>

              {result.failed.length > 0 && (
                <div className="mb-4 max-h-40 overflow-auto">
                  <Callout variant="danger" title="Misslyckades">
                    <ul className="space-y-1">
                      {result.failed.map((f) => (
                        <li key={f.invoiceId}>
                          Faktura ID {f.invoiceId}: {f.error}
                        </li>
                      ))}
                    </ul>
                  </Callout>
                </div>
              )}
            </>
          )}

          {!isExporting && (
            <div className="flex justify-end">
              <DialogClose asChild>
                <Button ref={closeRef}>Stäng</Button>
              </DialogClose>
            </div>
          )}
        </DialogPanel>
    </Dialog>
  )
}
