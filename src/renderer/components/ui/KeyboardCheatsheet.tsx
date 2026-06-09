import { memo } from 'react'
import {
  Dialog,
  DialogPanel,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from './Dialog'
import { KbdChip, modKey } from './KbdChip'

interface ShortcutEntry {
  keys: string
  description: string
}

interface ShortcutGroup {
  title: string
  entries: ShortcutEntry[]
}

interface KeyboardCheatsheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** VS-169: Mode-medveten lista. Default 'vardag' för bakåtkompatibilitet. */
  mode?: 'vardag' | 'bokforare'
}

function getGroups(mode: 'vardag' | 'bokforare'): ShortcutGroup[] {
  const m = modKey()
  if (mode === 'bokforare') {
    return [
      {
        title: 'Navigation',
        entries: [
          { keys: `${m}K`, description: 'Öppna kommandopalett (sök allt)' },
          { keys: `${m}⇧B`, description: 'Vardag-läget' },
          { keys: '/', description: 'Fokusera list-sök på sidor med sök' },
        ],
      },
      {
        title: 'I formulär',
        entries: [
          { keys: `${m}S`, description: 'Spara utkast' },
          { keys: `${m}↵`, description: 'Spara och bokför' },
          { keys: 'Esc', description: 'Stäng / avbryt' },
        ],
      },
      {
        title: 'Allmänt',
        entries: [{ keys: '?', description: 'Visa denna lista' }],
      },
    ]
  }
  return [
    {
      title: 'Vardag',
      entries: [
        { keys: `${m}N`, description: 'Bokför kostnad' },
        { keys: `${m}I`, description: 'Skapa faktura' },
        { keys: `${m}K`, description: 'Sök allt (växlar till bokförare)' },
        { keys: `${m}⇧B`, description: 'Bokförare-läget' },
      ],
    },
    {
      title: 'I sheets',
      entries: [
        { keys: `${m}↵`, description: 'Spara' },
        { keys: 'Esc', description: 'Stäng utan att spara' },
      ],
    },
    {
      title: 'Allmänt',
      entries: [{ keys: '?', description: 'Visa denna lista' }],
    },
  ]
}

export const KeyboardCheatsheet = memo(function KeyboardCheatsheet({
  open,
  onOpenChange,
  mode = 'vardag',
}: KeyboardCheatsheetProps) {
  const groups = getGroups(mode)
  const subtitle =
    mode === 'bokforare'
      ? 'Snabbkommandon i Bokförare-läget.'
      : 'Snabbkommandon i Vardag-läget.'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPanel
          size="md"
          data-testid="keyboard-cheatsheet"
        >
          <DialogTitle className="mb-1 font-serif text-lg font-normal">
            Tangentbordsgenvägar
          </DialogTitle>
          <DialogDescription className="mb-4 text-sm text-[var(--text-secondary)]">
            {subtitle}
          </DialogDescription>
          <div className="flex flex-col gap-4">
            {groups.map((group) => (
              <div key={group.title}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-faint)]">
                  {group.title}
                </h3>
                <ul className="flex flex-col gap-1.5">
                  {group.entries.map((entry) => (
                    <li
                      key={entry.keys}
                      className="flex items-center justify-between gap-4 text-sm"
                    >
                      <span className="text-[var(--text-primary)]">
                        {entry.description}
                      </span>
                      <KbdChip>{entry.keys}</KbdChip>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-6 flex justify-end">
            <DialogClose
              className="rounded-md px-3 py-1.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-500)]"
              data-testid="keyboard-cheatsheet-close"
            >
              Stäng
            </DialogClose>
          </div>
        </DialogPanel>
    </Dialog>
  )
})
