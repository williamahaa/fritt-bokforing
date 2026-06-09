/**
 * StatusDot — minimal färgad cirkel-indikator för status-rader.
 *
 * Token-baserade tones: mint (positivt/info), warning (gul), danger (röd),
 * info (plommon/brand). 6×6px decorative dot med aria-hidden.
 *
 * Tidigare lokal komponent i ManualEntryList. Extraherad i VS-194 för
 * återanvändning i AppTopBar mode-pill, ZoneCons rubriker, StatusNu
 * rader och VardagApp hero.
 */
export type StatusDotTone = 'mint' | 'warning' | 'danger' | 'info'

const TONE_VAR: Record<StatusDotTone, string> = {
  mint: 'var(--color-mint-500)',
  warning: 'var(--color-warning-500)',
  danger: 'var(--color-danger-500)',
  info: 'var(--color-brand-500)',
}

interface StatusDotProps {
  tone: StatusDotTone
  /** Pass-through för test-id på element. */
  'data-testid'?: string
}

export function StatusDot({
  tone,
  'data-testid': dataTestid,
}: StatusDotProps) {
  return (
    <span
      className="inline-block h-1.5 w-1.5 rounded-full"
      style={{ background: TONE_VAR[tone] }}
      aria-hidden="true"
      data-testid={dataTestid}
    />
  )
}
