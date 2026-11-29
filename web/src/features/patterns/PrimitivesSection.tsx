import { ar } from 'react-day-picker/locale/ar'
import { enUS } from 'react-day-picker/locale/en-US'
import { useId, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/base/calendar'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from '@/components/ui/base/combobox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { OTPField, OTPFieldInput } from '@/components/ui/base/otp-field'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/base/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/base/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useLocale } from '@/i18n/LocaleProvider'

const m = defineMessages({
  title: { id: 'patterns.primitives', defaultMessage: 'Primitives (Base UI)' },
  lead: {
    id: 'patterns.primitives.lead',
    defaultMessage: 'Every Base UI surface from the shadcn CLI, opened under the strict content security policy.',
  },
  priority: { id: 'patterns.primitives.select.label', defaultMessage: 'Priority' },
  low: { id: 'patterns.primitives.select.low', defaultMessage: 'Low' },
  normal: { id: 'patterns.primitives.select.normal', defaultMessage: 'Normal' },
  high: { id: 'patterns.primitives.select.high', defaultMessage: 'High' },
  unit: { id: 'patterns.primitives.combobox.label', defaultMessage: 'Unit' },
  unitPlaceholder: { id: 'patterns.primitives.combobox.placeholder', defaultMessage: 'Type to search' },
  noUnit: { id: 'patterns.primitives.combobox.empty', defaultMessage: 'No unit matches.' },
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
  code: { id: 'patterns.primitives.otp.label', defaultMessage: 'Verification code' },
  chooseDate: { id: 'patterns.primitives.calendar.open', defaultMessage: 'Choose a date' },
  scrollLabel: { id: 'patterns.primitives.scroll.label', defaultMessage: 'Audit entries' },
})

const pm = defineMessages<{ entry: { n: number }; chosen: { date: Date } }>({
  entry: { id: 'patterns.primitives.scroll.entry', defaultMessage: 'Entry {n}' },
  chosen: { id: 'patterns.primitives.calendar.chosen', defaultMessage: 'Chosen: {date, date, long}' },
})

const UNITS = ['Credit Risk', 'Retail Credit', 'Treasury', 'Operations', 'Compliance', 'Internal Audit', 'Legal']

/**
 * The Base UI spike (redesign E01 T1, ADR-0071): one trigger per surface the redesign uses, each from the shadcn CLI
 * (under `components/ui/base` until E02 T3 moves the pickers into the kit; the tooltip and the scroll area are the kit's
 * since T1, the menu since T2). The dialogs, sheets and toasts are in the Overlays section since E02 T2. The e2e
 * primitives spec opens every one with the CSP fixture and axe.
 */
export function PrimitivesSection() {
  const intl = useIntl()
  const { locale } = useLocale()
  const t = (d: (typeof m)[keyof typeof m]) => intl.formatMessage(d)
  const selectLabel = useId()
  const comboLabel = useId()
  const comboValue = useId()
  const otpLabel = useId()
  const [date, setDate] = useState<Date | undefined>(undefined)
  const priorities = [
    { value: 'low', label: t(m.low) },
    { value: 'normal', label: t(m.normal) },
    { value: 'high', label: t(m.high) },
  ]

  return (
    <section aria-labelledby="patterns-primitives" className="flex flex-col gap-3">
      <h2 id="patterns-primitives" className="text-lg font-semibold">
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

        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>{t(m.chooseDate)}</PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar
              mode="single"
              selected={date}
              onSelect={setDate}
              locale={locale === 'ar' ? ar : enUS}
              dir={locale === 'ar' ? 'rtl' : 'ltr'}
            />
          </PopoverContent>
        </Popover>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex flex-col gap-1.5">
          <span id={selectLabel} className="text-sm font-medium">
            {t(m.priority)}
          </span>
          <Select items={priorities} defaultValue="normal">
            <SelectTrigger aria-labelledby={selectLabel} className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {priorities.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <span id={comboLabel} className="text-sm font-medium">
            {t(m.unit)}
          </span>
          {/*
              shadcn's "Combobox in Popup": the search field is inside the popup. With the field on the page instead,
              Base UI hides the rest of the page (aria-hidden) while the list is open and axe fails it (research R1).
            */}
          <Combobox items={UNITS} defaultValue={UNITS[0]}>
            <ComboboxTrigger
              aria-labelledby={`${comboLabel} ${comboValue}`}
              render={<Button variant="outline" className="w-56 justify-between font-normal" />}
            >
              <span id={comboValue}>
                <ComboboxValue />
              </span>
            </ComboboxTrigger>
            <ComboboxContent>
              <ComboboxInput showTrigger={false} aria-labelledby={comboLabel} placeholder={t(m.unitPlaceholder)} />
              <ComboboxEmpty>{t(m.noUnit)}</ComboboxEmpty>
              <ComboboxList>
                {(unit: string) => (
                  <ComboboxItem key={unit} value={unit}>
                    {unit}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </div>

        <div className="flex flex-col gap-1.5">
          <span id={otpLabel} className="text-sm font-medium">
            {t(m.code)}
          </span>
          <OTPField length={6} aria-labelledby={otpLabel}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <OTPFieldInput key={i} index={i} length={6} aria-labelledby={i === 0 ? otpLabel : undefined} />
            ))}
          </OTPField>
        </div>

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
      {date && <p className="text-sm">{intl.formatMessage(pm.chosen, { date })}</p>}
    </section>
  )
}
