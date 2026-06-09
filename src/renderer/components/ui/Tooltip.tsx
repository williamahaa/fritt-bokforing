import { memo, useState, useCallback, useId } from 'react'

interface TooltipProps {
  content: string
  children: React.ReactElement
}

/**
 * A11y-correct tooltip: visible on hover AND focus.
 * Uses aria-describedby on the wrapper element rather than a fake button-role
 * (a11y-audit P1 — `role="button"` was a lie when children were not actually
 * clickable; also caused button-in-button when children were real buttons).
 *
 * Escape dismisses the tooltip (APG tooltip pattern).
 */
export const Tooltip = memo(function Tooltip({
  content,
  children,
}: TooltipProps) {
  const [visible, setVisible] = useState(false)
  const tooltipId = useId()

  const show = useCallback(() => setVisible(true), [])
  const hide = useCallback(() => setVisible(false), [])
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape' && visible) {
        e.stopPropagation()
        hide()
      }
    },
    [visible, hide],
  )

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={onKeyDown}
    >
      <span
        tabIndex={0}
        aria-describedby={visible ? tooltipId : undefined}
        className="inline-flex outline-none"
      >
        {children}
      </span>
      {visible && (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute bottom-full left-1/2 z-[var(--z-toast)] mb-1 -translate-x-1/2 whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs text-background shadow-md"
        >
          {content}
        </span>
      )}
    </span>
  )
})
