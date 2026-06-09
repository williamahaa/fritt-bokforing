/**
 * useDirtyCancelGuard — shared hook för close-without-save-skydd (P1).
 *
 * Wraps en `onCancel`-callback med ett confirm-dialog när formulärets `isDirty`
 * är true. Konsumeneter renderar `<ConfirmDialog open={showConfirm} ...>` med
 * `onConfirm={confirmDiscard}` för att slänga ändringar.
 *
 * isDirty är ref-baserat (M102) — uppdateras av `setField`/`reset` utan
 * att trigga re-render. Den läses synkront vid cancel.
 */
import { useState, useCallback } from 'react'
import type { UseEntityFormReturn } from './use-entity-form'

export interface DirtyCancelGuard {
  /** Wrap för formulärets cancel-knapp. Visar confirm om isDirty, annars cancel direkt. */
  handleCancel: () => void
  /** Bind till `open` på ConfirmDialog. */
  showConfirm: boolean
  /** Bind till `onOpenChange` på ConfirmDialog. */
  setShowConfirm: (open: boolean) => void
  /** Bind till `onConfirm` på ConfirmDialog. Genomför cancel + stänger dialog. */
  confirmDiscard: () => void
}

export function useDirtyCancelGuard<TForm extends object>(
  form: UseEntityFormReturn<TForm>,
  onCancel: () => void,
): DirtyCancelGuard {
  const [showConfirm, setShowConfirm] = useState(false)

  const handleCancel = useCallback(() => {
    if (form.isDirty) {
      setShowConfirm(true)
    } else {
      onCancel()
    }
  }, [form, onCancel])

  const confirmDiscard = useCallback(() => {
    setShowConfirm(false)
    onCancel()
  }, [onCancel])

  return { handleCancel, showConfirm, setShowConfirm, confirmDiscard }
}
