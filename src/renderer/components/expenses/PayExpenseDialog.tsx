import { useState } from 'react'
import {
  Dialog,
  DialogPanel,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '../ui/Dialog'
import type { ExpenseDetail } from '../../../shared/types'
import { usePayExpense } from '../../lib/hooks'
import { formatKr, toOre, toKr, todayLocal } from '../../lib/format'
import { parseDecimal } from '../../../shared/money'
import { BANK_FORETAGSKONTO } from '../../../shared/bank-accounts'
import { Callout } from '../ui/Callout'
import { Button } from '../ui/Button'

interface PayExpenseDialogProps {
  expense: ExpenseDetail
  open: boolean
  onClose: () => void
  onSuccess?: () => void
}

export function PayExpenseDialog({
  expense,
  open,
  onClose,
  onSuccess,
}: PayExpenseDialogProps) {
  const today = todayLocal()
  const [amountKr, setAmountKr] = useState(toKr(expense.remaining).toFixed(2))
  const [paymentDate, setPaymentDate] = useState(today)
  const [paymentMethod, setPaymentMethod] = useState<string>('bankgiro')
  const [accountNumber, setAccountNumber] = useState<string>(BANK_FORETAGSKONTO)
  const [bankFeeStr, setBankFeeStr] = useState('')
  const [error, setError] = useState<string | null>(null)

  const payMutation = usePayExpense()

  if (!open) return null

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setError(null)
    try {
      const feeOre = bankFeeStr ? toOre(parseDecimal(bankFeeStr)) : undefined
      await payMutation.mutateAsync({
        expense_id: expense.id,
        amount_ore: toOre(parseDecimal(amountKr)),
        payment_date: paymentDate,
        payment_method: paymentMethod,
        account_number: accountNumber,
        ...(feeOre ? { bank_fee_ore: feeOre } : {}),
      })
      onSuccess?.()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Okänt fel')
    }
  }

  // VS-52: Migrerar till Radix Dialog (M156 + ADR 003).
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <DialogPanel size="md"
        aria-labelledby="pay-expense-title">
          <DialogTitle
            id="pay-expense-title"
            className="text-lg font-semibold mb-4"
          >
            Registrera betalning
          </DialogTitle>

          <div className="space-y-2 mb-6 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Kostnad:</span>
              <span>{expense.description}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Leverantor:</span>
              <span>{expense.counterparty_name ?? '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Totalt:</span>
              <span className="font-medium">
                {formatKr(expense.total_amount_ore)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">
                Redan betalt:
              </span>
              <span>{formatKr(expense.total_paid)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Kvarstaende:</span>
              <span className="font-semibold text-primary">
                {formatKr(expense.remaining)}
              </span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="pay-expense-amount"
                className="block text-sm font-medium mb-1"
              >
                Belopp (kr)
              </label>
              <input
                id="pay-expense-amount"
                type="number"
                step="0.01"
                min="0"
                value={amountKr}
                onChange={(e) => setAmountKr(e.target.value)}
                autoFocus
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="pay-expense-date"
                className="block text-sm font-medium mb-1"
              >
                Datum
              </label>
              <input
                id="pay-expense-date"
                type="date"
                value={paymentDate}
                max={today}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="pay-expense-account"
                className="block text-sm font-medium mb-1"
              >
                Konto
              </label>
              <select
                id="pay-expense-account"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                className="w-full border rounded px-3 py-2 text-sm"
              >
                <option value="1930">1930 Foretagskonto</option>
                <option value="1920">1920 PlusGiro</option>
                <option value="1910">1910 Kassa</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="pay-expense-method"
                className="block text-sm font-medium mb-1"
              >
                Betalningsmetod
              </label>
              <select
                id="pay-expense-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full border rounded px-3 py-2 text-sm"
              >
                <option value="bankgiro">Bankgiro</option>
                <option value="swish">Swish</option>
                <option value="kort">Kort</option>
                <option value="kontant">Kontant</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="pay-expense-bank-fee"
                className="block text-sm font-medium mb-1"
              >
                Bankavgift (kr)
              </label>
              <input
                id="pay-expense-bank-fee"
                type="number"
                step="0.01"
                min="0"
                value={bankFeeStr}
                onChange={(e) => setBankFeeStr(e.target.value)}
                placeholder="0.00"
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>

            {error && (
              <div>
                <Callout variant="danger">{error}</Callout>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <DialogClose asChild>
                <Button variant="secondary" type="button">
                  Avbryt
                </Button>
              </DialogClose>
              <Button
                type="submit"
                disabled={payMutation.isPending}
                isLoading={payMutation.isPending}
              >
                {payMutation.isPending ? 'Registrerar...' : 'Registrera'}
              </Button>
            </div>
          </form>
        </DialogPanel>
    </Dialog>
  )
}
