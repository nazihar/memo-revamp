import { defineMessages, useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const m = defineMessages({
  title: { id: 'patterns.primitives', defaultMessage: 'Primitives (Base UI)' },
  lead: {
    id: 'patterns.primitives.lead',
    defaultMessage: 'Every Base UI surface from the shadcn CLI, opened under the strict content security policy.',
  },
  showPopover: { id: 'patterns.primitives.popover.open', defaultMessage: 'Show popover' },
  popoverTitle: { id: 'patterns.primitives.popover.title', defaultMessage: 'Due date' },
  popoverDescription: {
    id: 'patterns.primitives.popover.description',
    defaultMessage: 'Set by the memo type; the approver can extend it.',
  },
  showMenu: { id: 'patterns.primitives.menu.open', defaultMessage: 'More actions' },
  claim: { id: 'patterns.primitives.menu.claim', defaultMessage: 'Claim' },
  watch: { id: 'patterns.primitives.menu.watch', defaultMessage: 'Watch' },
  release: { id: 'patterns.primitives.menu.release', defaultMessage: 'Release' },
  tooltipTrigger: { id: 'patterns.primitives.tooltip.trigger', defaultMessage: 'What is a queue?' },
  tooltip: {
    id: 'patterns.primitives.tooltip.content',
    defaultMessage: 'A group of people who share tasks.',
  },
  scrollLabel: { id: 'patterns.primitives.scroll.label', defaultMessage: 'Audit entries' },
})

const pm = defineMessages<{ entry: { n: number } }>({
  entry: { id: 'patterns.primitives.scroll.entry', defaultMessage: 'Entry {n}' },
})

/**
 * The Base UI spike (redesign E01 T1, ADR-0071), now all the kit's: the popover, menu, tooltip and scroll area. The
 * Select, Combobox, code field and calendar are the Choosing section's since E02 T3; the dialogs, sheets, bottom sheets
 * and toasts the Overlays section's since E02 T2. The e2e primitives spec opens every one with the CSP fixture and axe.
 */
export function PrimitivesSection() {
  const intl = useIntl()
  const t = (d: (typeof m)[keyof typeof m]) => intl.formatMessage(d)

  return (
    <section aria-labelledby="patterns-primitives" className="flex flex-col gap-3">
      <h2 id="patterns-primitives" className="text-base font-semibold">
        {t(m.title)}
      </h2>
      <p className="text-sm text-muted-foreground">{t(m.lead)}</p>

      <div className="flex flex-wrap items-start gap-2">
        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>{t(m.showPopover)}</PopoverTrigger>
          <PopoverContent>
            <PopoverTitle>{t(m.popoverTitle)}</PopoverTitle>
            <PopoverDescription>{t(m.popoverDescription)}</PopoverDescription>
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>{t(m.showMenu)}</DropdownMenuTrigger>
          <DropdownMenuContent className="w-40">
            <DropdownMenuItem>{t(m.claim)}</DropdownMenuItem>
            <DropdownMenuItem>{t(m.watch)}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive">{t(m.release)}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" />}>{t(m.tooltipTrigger)}</TooltipTrigger>
          <TooltipContent>{t(m.tooltip)}</TooltipContent>
        </Tooltip>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{t(m.scrollLabel)}</span>
          <ScrollArea aria-label={t(m.scrollLabel)} className="h-40 w-56 rounded-lg border">
            <ul className="p-2 text-sm">
              {Array.from({ length: 30 }, (_, i) => (
                <li key={i} className="py-1">
                  {intl.formatMessage(pm.entry, { n: i + 1 })}
                </li>
              ))}
            </ul>
          </ScrollArea>
        </div>
      </div>
    </section>
  )
}
