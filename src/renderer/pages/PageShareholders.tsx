/**
 * Sprint VS-159 — Aktieägar-register CRUD-page.
 *
 * Tabell + inline create/edit-form. Visar summa-promille som
 * varning om ≠ 1000 (ej 100% fördelat). Konsumeras av VS-160 K10-PDF.
 */
import { useState } from 'react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2, Plus, FileDown } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Callout } from '../components/ui/Callout'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { useActiveCompany } from '../contexts/ActiveCompanyContext'
import { useShareholders, useShareholderPromilleSum } from '../lib/hooks'
import { queryKeys } from '../lib/query-keys'
import type { Shareholder } from '../../shared/types'

function fromOre(ore: number): string {
  return (ore / 100).toFixed(2).replace('.', ',')
}

function toOre(kr: string): number {
  const n = parseFloat(kr.replace(',', '.'))
  if (Number.isNaN(n)) return 0
  return Math.round(n * 100)
}

function fromPromille(p: number): string {
  return (p / 10).toFixed(1).replace('.', ',')
}

function toPromille(percent: string): number {
  const n = parseFloat(percent.replace(',', '.'))
  if (Number.isNaN(n)) return 0
  return Math.round(n * 10)
}

interface FormState {
  id: number | null
  name: string
  personal_number: string
  share_percent: string
  acquisition_cost_kr: string
}

const EMPTY_FORM: FormState = {
  id: null,
  name: '',
  personal_number: '',
  share_percent: '',
  acquisition_cost_kr: '',
}

export function PageShareholders() {
  const { activeCompany } = useActiveCompany()
  const companyId = activeCompany?.id
  const queryClient = useQueryClient()
  const { data: shareholders } = useShareholders(companyId)
  const { data: sumData } = useShareholderPromilleSum(companyId)

  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  // VS-160: K10 PDF-utkast generation state
  const [generatingK10, setGeneratingK10] = useState(false)

  async function handleGenerateK10() {
    if (!companyId) return
    setGeneratingK10(true)
    try {
      const year = new Date().getFullYear()
      const result = await window.api.generateK10Pdf({
        company_id: companyId,
        year,
      })
      if (!result.success) {
        toast.error(result.error)
        return
      }
      const fileName = `K10-utkast-${year}-${activeCompany?.org_number ?? 'bolag'}.pdf`
      const saveResult = await window.api.saveInvoicePdf({
        data: result.data.data,
        defaultFileName: fileName,
      })
      if (saveResult.success && saveResult.data.success) {
        toast.success('K10-utkast sparat')
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Kunde inte generera K10-utkast',
      )
    } finally {
      setGeneratingK10(false)
    }
  }
  const [showForm, setShowForm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Shareholder | null>(null)

  if (!companyId) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Inget aktivt bolag.
      </div>
    )
  }

  const totalPromille = sumData?.totalPromille ?? 0
  const fullyAllocated = totalPromille === 1000

  function startCreate() {
    setForm(EMPTY_FORM)
    setError(null)
    setShowForm(true)
  }

  function startEdit(s: Shareholder) {
    setForm({
      id: s.id,
      name: s.name,
      personal_number: s.personal_number ?? '',
      share_percent: fromPromille(s.share_promille),
      acquisition_cost_kr: fromOre(s.acquisition_cost_ore),
    })
    setError(null)
    setShowForm(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    const promille = toPromille(form.share_percent)
    const acqOre = toOre(form.acquisition_cost_kr)

    if (!form.name.trim()) {
      setError('Namn krävs.')
      return
    }
    if (promille < 0 || promille > 1000) {
      setError('Andel måste vara mellan 0 och 100 %.')
      return
    }

    setSubmitting(true)
    try {
      const result =
        form.id === null
          ? await window.api.createShareholder({
              company_id: companyId!,
              name: form.name.trim(),
              personal_number: form.personal_number.trim() || null,
              share_promille: promille,
              acquisition_cost_ore: acqOre,
            })
          : await window.api.updateShareholder({
              id: form.id,
              name: form.name.trim(),
              personal_number: form.personal_number.trim() || null,
              share_promille: promille,
              acquisition_cost_ore: acqOre,
            })
      if (!result.success) {
        setError(result.error)
        return
      }
      toast.success(form.id === null ? 'Ägare skapad' : 'Ägare uppdaterad')
      queryClient.invalidateQueries({
        queryKey: queryKeys.shareholders(companyId!),
      })
      queryClient.invalidateQueries({
        queryKey: queryKeys.shareholderPromilleSum(companyId!),
      })
      setShowForm(false)
      setForm(EMPTY_FORM)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Okänt fel')
    } finally {
      setSubmitting(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    const r = await window.api.deleteShareholder({ id: pendingDelete.id })
    if (!r.success) {
      toast.error(r.error)
      return
    }
    toast.success('Ägare borttagen')
    queryClient.invalidateQueries({
      queryKey: queryKeys.shareholders(companyId!),
    })
    queryClient.invalidateQueries({
      queryKey: queryKeys.shareholderPromilleSum(companyId!),
    })
  }

  const inputClass =
    'block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary'
  const labelClass = 'mb-1 block text-sm font-medium text-foreground'

  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <PageHeader
        title="Aktieägar-register"
        action={
          !showForm ? (
            <Button size="sm" onClick={startCreate} leftIcon={<Plus className="h-4 w-4" />}>
              Lägg till ägare
            </Button>
          ) : null
        }
      />
      <div className="px-6 pb-12 pt-4">
        <div className="mx-auto max-w-4xl">
          {/* Summa-banner */}
          <Callout
            variant={fullyAllocated ? 'success' : 'warning'}
            className="mb-4"
          >
            Totalt fördelat: <strong>{fromPromille(totalPromille)}%</strong>{' '}
            {fullyAllocated
              ? '— hela bolaget är allokerat.'
              : `— ${fromPromille(1000 - totalPromille)}% saknas innan 100% är fördelat.`}
          </Callout>

          {showForm && (
            <form
              onSubmit={handleSubmit}
              className="mb-6 space-y-4 rounded-md border border-border p-4"
            >
              <h2 className="text-lg font-medium text-foreground">
                {form.id === null ? 'Ny ägare' : 'Redigera ägare'}
              </h2>
              {error && <Callout variant="danger">{error}</Callout>}
              <div>
                <label htmlFor="sh_name" className={labelClass}>
                  Namn
                </label>
                <input
                  id="sh_name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={inputClass}
                  disabled={submitting}
                />
              </div>
              <div>
                <label htmlFor="sh_pno" className={labelClass}>
                  Person-/org.nummer (valfritt)
                </label>
                <input
                  id="sh_pno"
                  type="text"
                  value={form.personal_number}
                  onChange={(e) =>
                    setForm({ ...form, personal_number: e.target.value })
                  }
                  placeholder="ÅÅÅÅMMDD-XXXX eller orgnr"
                  className={inputClass}
                  disabled={submitting}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sh_share" className={labelClass}>
                    Andel (%)
                  </label>
                  <input
                    id="sh_share"
                    type="text"
                    inputMode="decimal"
                    value={form.share_percent}
                    onChange={(e) =>
                      setForm({ ...form, share_percent: e.target.value })
                    }
                    placeholder="50,0"
                    className={inputClass}
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label htmlFor="sh_acq" className={labelClass}>
                    Anskaffningskostnad (kr)
                  </label>
                  <input
                    id="sh_acq"
                    type="text"
                    inputMode="decimal"
                    value={form.acquisition_cost_kr}
                    onChange={(e) =>
                      setForm({ ...form, acquisition_cost_kr: e.target.value })
                    }
                    placeholder="0,00"
                    className={inputClass}
                    disabled={submitting}
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={submitting}>
                  {submitting
                    ? 'Sparar…'
                    : form.id === null
                      ? 'Skapa'
                      : 'Spara'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowForm(false)
                    setForm(EMPTY_FORM)
                  }}
                >
                  Avbryt
                </Button>
              </div>
            </form>
          )}

          {!shareholders || shareholders.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Inga aktieägare registrerade ännu.
            </p>
          ) : (
            <>
              {/* VS-160: K10 PDF-utkast — döljs när inga ägare finns. */}
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={handleGenerateK10}
                  disabled={generatingK10}
                  data-testid="shareholders-generate-k10"
                  className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-50"
                >
                  <FileDown className="h-4 w-4" />
                  {generatingK10 ? 'Genererar…' : 'Skapa K10-utkast (PDF)'}
                </button>
              </div>
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="min-w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">Namn</th>
                      <th scope="col" className="px-3 py-2 font-medium">Person-/org.nr</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Andel
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Anskaffning
                      </th>
                      <th scope="col" className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {shareholders.map((s) => (
                      <tr key={s.id} className="border-t border-border">
                        <td className="px-3 py-2">{s.name}</td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {s.personal_number ?? '—'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {fromPromille(s.share_promille)}%
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {fromOre(s.acquisition_cost_ore)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => startEdit(s)}
                            className="mr-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                            title="Redigera"
                            aria-label={`Redigera ${s.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(s)}
                            className="inline-flex items-center gap-1 text-xs text-destructive hover:underline"
                            title="Ta bort"
                            aria-label={`Ta bort ${s.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
        title="Ta bort ägare"
        description={
          pendingDelete
            ? `Ta bort ägaren "${pendingDelete.name}"?`
            : ''
        }
        confirmLabel="Ta bort"
        variant="danger"
        onConfirm={confirmDelete}
      />
    </div>
  )
}
