import type { ReactNode } from 'react'
import { StatusCard } from '../ui/StatusCard'

/**
 * MetricCard — KPI-kort på dashboarden.
 *
 * Sprint 13b (finish): wrap-implementation ovanpå StatusCard-primitiven
 * (Sprint 13a). Bevarar publik API så PageOverview-callsites är
 * oförändrade, men ärver token-baserad styling, display-typsnitt på
 * värdet och tighter spacing från StatusCard.
 *
 * Mapping:
 * - label   → StatusCard.title
 * - value   → StatusCard.value (skeleton-placeholder vid undefined+loading)
 * - sublabel → StatusCard.hint
 * - isLoading + value undefined → animerad skeleton som value
 * - variant: 'positive'/'negative' → färgtonad value via inline span
 *   (StatusCard.variant 'default'/'accent'/'muted' kan inte uttrycka
 *   green/red — det är dashboard-specifikt och ligger fortsatt här)
 * - onClick → StatusCard.onClick (förblir <button> med focus-ring)
 */

interface MetricCardProps {
  label: string
  value?: string
  sublabel?: string
  isLoading?: boolean
  variant?: 'default' | 'positive' | 'negative'
  /**
   * Om definierad renderas kortet som `<button>` (fokuserbart + Enter-
   * aktivering). Utelämnas → presentational `<div>`. Sprint J F49-c2.
   */
  onClick?: () => void
}

function variantValueClass(
  variant: 'default' | 'positive' | 'negative',
): string {
  // WCAG 1.4.1 AA (audit 2026-05-21): -500-tonerna gav bara 2.51:1 på
  // ljus card-yta. -700-tonerna ger ≥4.5:1 utan att röra Pill-bakgrunder
  // som använder -500.
  if (variant === 'positive') return 'text-success-700'
  if (variant === 'negative') return 'text-danger-700'
  return ''
}

export function MetricCard({
  label,
  value,
  sublabel,
  isLoading = false,
  variant = 'default',
  onClick,
}: MetricCardProps) {
  // A11y (WCAG 1.4.1 Use of Color): positive/negative får inte uttryckas
  // ENBART via färg. Lägg sr-only-suffix som screen reader hör.
  const variantSrSuffix =
    variant === 'positive' ? ' (positiv)' : variant === 'negative' ? ' (negativ)' : ''

  const valueNode: ReactNode =
    isLoading && value === undefined ? (
      <span className="inline-block h-7 w-24 animate-pulse rounded bg-[var(--surface-secondary)] align-middle" />
    ) : variant === 'default' ? (
      (value ?? '–')
    ) : (
      <span className={variantValueClass(variant)}>
        {value ?? '–'}
        {variantSrSuffix && <span className="sr-only">{variantSrSuffix}</span>}
      </span>
    )

  return (
    <StatusCard
      title={label}
      value={valueNode}
      hint={sublabel}
      onClick={onClick}
      ariaLabel={onClick ? `${label} — klicka för detaljer` : undefined}
      mono
    />
  )
}
