import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useReTransferOpeningBalance } from '../../lib/hooks'
import { Callout } from '../ui/Callout'
import { Button } from '../ui/Button'

export function ReTransferButton() {
  const reTransfer = useReTransferOpeningBalance()
  const [showConfirm, setShowConfirm] = useState(false)

  if (showConfirm) {
    return (
      <div className="mt-6">
        <Callout variant="warning" data-testid="re-transfer-confirm">
          <p>
            Befintlig IB (O1) ersätts med ny beräkning baserad på föregående års
            saldon. Fortsätt?
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              variant="warning"
              size="sm"
              onClick={async () => {
                await reTransfer.mutateAsync()
                setShowConfirm(false)
              }}
              disabled={reTransfer.isPending}
              isLoading={reTransfer.isPending}
            >
              {reTransfer.isPending ? 'Uppdaterar...' : 'Uppdatera'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowConfirm(false)}
            >
              Avbryt
            </Button>
          </div>
          {reTransfer.isError && (
            <p className="mt-2 text-sm text-danger-600">
              {reTransfer.error?.message || 'Fel vid uppdatering av IB.'}
            </p>
          )}
          {reTransfer.isSuccess && (
            <p className="mt-2 text-sm text-info-600">
              Ingående balanser uppdaterade.
            </p>
          )}
        </Callout>
      </div>
    )
  }

  return (
    <div className="mt-6">
      <Button
        variant="secondary"
        size="sm"
        leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
        onClick={() => setShowConfirm(true)}
      >
        Uppdatera ingående balanser
      </Button>
    </div>
  )
}
