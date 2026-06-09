import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { Callout } from './Callout'
import { Button } from './Button'

interface ConfirmFinalizeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  onConfirm: () => void
  isLoading: boolean
}

export function ConfirmFinalizeDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  isLoading,
}: ConfirmFinalizeDialogProps) {
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && isLoading) return
        onOpenChange(next)
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[var(--z-overlay)] bg-black/40" />
        <AlertDialog.Content
          onEscapeKeyDown={(e) => {
            if (isLoading) e.preventDefault()
          }}
          className="fixed left-1/2 top-1/2 z-[var(--z-modal)] w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg bg-[var(--surface-elevated)] p-6 shadow-xl focus:outline-none"
        >
          <AlertDialog.Title className="mb-2 text-base font-semibold">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="mb-4 text-sm text-muted-foreground whitespace-pre-line">
            {description}
          </AlertDialog.Description>
          <div className="mb-6">
            <Callout variant="warning">
              Denna åtgärd kan inte ångras. Verifikationen bokförs permanent.
            </Callout>
          </div>
          <div className="flex justify-end gap-3">
            <AlertDialog.Cancel asChild>
              <Button variant="secondary" disabled={isLoading}>
                Avbryt
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button onClick={onConfirm} disabled={isLoading}>
                {isLoading ? 'Bokför...' : 'Bokför'}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
