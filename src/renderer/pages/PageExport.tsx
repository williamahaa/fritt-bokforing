import { useState } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { useFiscalYearContext } from '../contexts/FiscalYearContext'
import { useExportWriteFile } from '../lib/hooks'
import { pathBasename } from '../lib/format'
import { Button } from '../components/ui/Button'

export function PageExport() {
  const { activeFiscalYear } = useFiscalYearContext()
  const exportMutation = useExportWriteFile()

  const [excelFrom, setExcelFrom] = useState('')
  const [excelTo, setExcelTo] = useState('')
  type Feedback = { kind: 'success' | 'error'; message: string }
  const [feedback, setFeedback] = useState<Record<string, Feedback | null>>({})

  const fyId = activeFiscalYear?.id

  function handleExport(format: 'sie5' | 'sie4' | 'excel') {
    if (!fyId) return
    setFeedback((prev) => ({ ...prev, [format]: null }))

    const dateRange =
      format === 'excel' && excelFrom && excelTo
        ? { from: excelFrom, to: excelTo }
        : undefined

    exportMutation.mutate(
      { format, fiscal_year_id: fyId, date_range: dateRange },
      {
        onSuccess: (data) => {
          if (data.filePath) {
            const name = pathBasename(data.filePath)
            setFeedback((prev) => ({
              ...prev,
              [format]: {
                kind: 'success',
                message: `\u2713 Exporterad till ${name}`,
              },
            }))
          }
        },
        onError: (err) => {
          setFeedback((prev) => ({
            ...prev,
            [format]: { kind: 'error', message: `Fel: ${err.message}` },
          }))
        },
      },
    )
  }

  if (!activeFiscalYear) {
    return (
      <div className="flex flex-1 flex-col overflow-auto">
        <PageHeader title="Export" />
        <p className="mt-16 text-center text-muted-foreground">
          Inget räkenskapsår valt.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <PageHeader title="Export" />
      <div className="p-8">
        <div className="grid gap-6 md:grid-cols-3">
          {/* SIE5 */}
          <div className="rounded-lg border p-5">
            <h3 className="mb-1 font-medium">SIE5 (XML)</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              Standardformat för överföring till andra system.
            </p>
            <Button
              onClick={() => handleExport('sie5')}
              disabled={exportMutation.isPending}
            >
              Exportera SIE5
            </Button>
            {feedback.sie5 && (
              <p
                className={`mt-2 text-sm ${feedback.sie5.kind === 'error' ? 'text-danger-600' : 'text-success-600'}`}
                role={feedback.sie5.kind === 'error' ? 'alert' : undefined}
              >
                {feedback.sie5.message}
              </p>
            )}
          </div>

          {/* SIE4 */}
          <div className="rounded-lg border p-5">
            <h3 className="mb-1 font-medium">SIE4</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              Äldre format med brett stöd hos de flesta bokföringsprogram.
            </p>
            <Button
              onClick={() => handleExport('sie4')}
              disabled={exportMutation.isPending}
            >
              Exportera SIE4
            </Button>
            {feedback.sie4 && (
              <p
                className={`mt-2 text-sm ${feedback.sie4.kind === 'error' ? 'text-danger-600' : 'text-success-600'}`}
                role={feedback.sie4.kind === 'error' ? 'alert' : undefined}
              >
                {feedback.sie4.message}
              </p>
            )}
          </div>

          {/* Excel */}
          <div className="rounded-lg border p-5">
            <h3 className="mb-1 font-medium">Excel (XLSX)</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              Verifikationslista, huvudbok och saldobalans.
            </p>
            <div className="mb-3 flex items-center gap-2">
              <input
                type="date"
                value={excelFrom}
                onChange={(e) => setExcelFrom(e.target.value)}
                placeholder={activeFiscalYear.start_date}
                min={activeFiscalYear.start_date}
                max={activeFiscalYear.end_date}
                className="w-full rounded border px-2 py-1 text-sm"
              />
              <span className="text-muted-foreground">&mdash;</span>
              <input
                type="date"
                value={excelTo}
                onChange={(e) => setExcelTo(e.target.value)}
                placeholder={activeFiscalYear.end_date}
                min={activeFiscalYear.start_date}
                max={activeFiscalYear.end_date}
                className="w-full rounded border px-2 py-1 text-sm"
              />
            </div>
            <Button
              onClick={() => handleExport('excel')}
              disabled={exportMutation.isPending}
            >
              Exportera Excel
            </Button>
            {feedback.excel && (
              <p
                className={`mt-2 text-sm ${feedback.excel.kind === 'error' ? 'text-danger-600' : 'text-success-600'}`}
                role={feedback.excel.kind === 'error' ? 'alert' : undefined}
              >
                {feedback.excel.message}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
