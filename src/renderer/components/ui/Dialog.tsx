/**
 * Dialog-primitive — kanoniserar overlay + panel-skelett (P0-1 i design-audit).
 *
 * Innan denna primitive: 15+ dialoger duplicerade samma overlay/panel-className
 * inline med 3 olika overlay-opacities (`/30`, `/40`, `/50`), blandade
 * `shadow-xl`/`shadow-2xl`, `p-4`/`p-6`, `bg-background`/`bg-[var(--surface-elevated)]`,
 * och `z-50` literal istället för `z-[var(--z-modal)]`.
 *
 * Denna primitive låser:
 * - Overlay: `bg-black/40` + `z-[var(--z-overlay)]`
 * - Panel: `bg-[var(--surface-elevated)]` + `z-[var(--z-modal)]` + `shadow-xl` +
 *   `rounded-lg` + `p-6` + center via `left-1/2 top-1/2 -translate`
 * - Size-varianter via `size`-prop: `sm` (max-w-sm) | `md` (max-w-md, default) |
 *   `lg` (max-w-lg) | `xl` (max-w-2xl) | `fullscreen` (h-[90vh] w-[90vw])
 *
 * För destruktiva confirms — använd `<ConfirmDialog>` som wrappar
 * `@radix-ui/react-alert-dialog`. Denna primitive är för neutrala dialoger.
 *
 * Referens: SYNTHESIS.md Bucket C, design-audit P0-1, M156, ADR 003.
 */
import { forwardRef, type ReactNode } from 'react'
import * as RadixDialog from '@radix-ui/react-dialog'

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'fullscreen'

const SIZE_CLASSES: Record<DialogSize, string> = {
  sm: 'w-full max-w-sm',
  md: 'w-full max-w-md',
  lg: 'w-full max-w-lg',
  xl: 'w-full max-w-2xl',
  fullscreen: 'h-[90vh] w-[90vw] max-w-[90vw]',
}

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}

/**
 * Root-wrapper. Använd `<DialogPanel>` som ENDA barn för att få kanonisk
 * overlay + portal + content. För avancerade fall (custom overlay-färg,
 * nested portals) kan du composea Radix-primitives direkt — då måste du
 * respektera token-ladder själv.
 */
export function Dialog({ open, onOpenChange, children }: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {children}
    </RadixDialog.Root>
  )
}

interface DialogPanelProps {
  /** Storleksvariant. Default `md`. */
  size?: DialogSize
  /** Innehållets `aria-labelledby` — peka på id för `<DialogTitle>`. */
  'aria-labelledby'?: string
  /** Innehållets `aria-describedby` — peka på id för `<DialogDescription>`. */
  'aria-describedby'?: string
  /** Förhindra default-autofokus (t.ex. för att fokusera ett specifikt fält). */
  onOpenAutoFocus?: (e: Event) => void
  /** Hindra Escape-stäng (t.ex. medan IPC pågår). */
  onEscapeKeyDown?: (e: KeyboardEvent) => void
  /** Hindra outside-click-stäng (t.ex. medan IPC pågår). */
  onPointerDownOutside?: (e: PointerEvent | { preventDefault: () => void }) => void
  /** Hindra interact-outside (Radix-specifik kombination av pointer + focus). */
  onInteractOutside?: (e: Event) => void
  /** Extra className läggs PÅ panel-content (utöver bas + size). */
  className?: string
  children: ReactNode
  /** Data-testid passthrough. */
  'data-testid'?: string
}

const PANEL_BASE =
  'fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ' +
  'rounded-lg bg-[var(--surface-elevated)] p-6 shadow-xl ' +
  'focus:outline-none z-[var(--z-modal)]'

const OVERLAY_BASE =
  'fixed inset-0 bg-black/40 z-[var(--z-overlay)] ' +
  'data-[state=open]:animate-in data-[state=open]:fade-in-0 ' +
  'data-[state=closed]:animate-out data-[state=closed]:fade-out-0'

/**
 * Panel + Overlay + Portal i ett. Använd som direkt barn till `<Dialog>`.
 */
export const DialogPanel = forwardRef<HTMLDivElement, DialogPanelProps>(
  function DialogPanel(
    {
      size = 'md',
      children,
      className,
      onOpenAutoFocus,
      onEscapeKeyDown,
      onPointerDownOutside,
      onInteractOutside,
      'data-testid': testId,
      ...ariaProps
    },
    ref,
  ) {
    return (
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={OVERLAY_BASE} />
        <RadixDialog.Content
          ref={ref}
          className={[PANEL_BASE, SIZE_CLASSES[size], className]
            .filter(Boolean)
            .join(' ')}
          onOpenAutoFocus={onOpenAutoFocus}
          onEscapeKeyDown={onEscapeKeyDown}
          onPointerDownOutside={onPointerDownOutside}
          onInteractOutside={onInteractOutside}
          data-testid={testId}
          {...(ariaProps['aria-labelledby']
            ? { 'aria-labelledby': ariaProps['aria-labelledby'] }
            : {})}
          {...(ariaProps['aria-describedby']
            ? { 'aria-describedby': ariaProps['aria-describedby'] }
            : {})}
        >
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    )
  },
)

// Re-export Radix sub-components så consumers slipper importera båda.
export const DialogTitle = RadixDialog.Title
export const DialogDescription = RadixDialog.Description
export const DialogClose = RadixDialog.Close
export const DialogTrigger = RadixDialog.Trigger
