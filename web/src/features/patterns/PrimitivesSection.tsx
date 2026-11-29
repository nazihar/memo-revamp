import { ar } from 'react-day-picker/locale/ar'
import { enUS } from 'react-day-picker/locale/en-US'
import { useId, useMemo, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/base/alert-dialog'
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
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/base/dialog'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/base/drawer'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/base/dropdown-menu'
import { Input } from '@/components/ui/input'
import { OTPField, OTPFieldInput } from '@/components/ui/base/otp-field'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/base/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/base/select'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/base/sheet'
import { createToastManager, Toaster } from '@/components/ui/base/toast'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useLocale } from '@/i18n/LocaleProvider'

const m = defineMessages({
  title: { id: 'patterns.primitives', defaultMessage: 'Primitives (Base UI)' },
  lead: {
    id: 'patterns.primitives.lead',
    defaultMessage: 'Every Base UI surface from the shadcn CLI, opened under the strict content security policy.',
  },
  cancel: { id: 'patterns.primitives.cancel', defaultMessage: 'Cancel' },
  close: { id: 'patterns.primitives.close', defaultMessage: 'Close' },
  showDialog: { id: 'patterns.primitives.dialog.open', defaultMessage: 'Show dialog' },
  dialogTitle: { id: 'patterns.primitives.dialog.title', defaultMessage: 'Edit unit' },
  dialogDescription: { id: 'patterns.primitives.dialog.description', defaultMessage: 'Change the unit’s short name.' },
  shortName: { id: 'patterns.primitives.dialog.field', defaultMessage: 'Short name' },
  save: { id: 'patterns.primitives.save', defaultMessage: 'Save' },
  showConfirm: { id: 'patterns.primitives.confirm.open', defaultMessage: 'Show confirmation' },
  confirmTitle: { id: 'patterns.primitives.confirm.title', defaultMessage: 'Delete this draft?' },
  confirmDescription: {
    id: 'patterns.primitives.confirm.description',
    defaultMessage: 'The draft and its attachments are removed. This cannot be undone.',
  },
  delete: { id: 'patterns.primitives.confirm.delete', defaultMessage: 'Delete draft' },
  showSheet: { id: 'patterns.primitives.sheet.open', defaultMessage: 'Show side sheet' },
  sheetTitle: { id: 'patterns.primitives.sheet.title', defaultMessage: 'New action' },
  sheetDescription: { id: 'patterns.primitives.sheet.description', defaultMessage: 'Long forms open in a side sheet.' },
  showDrawer: { id: 'patterns.primitives.drawer.open', defaultMessage: 'Show bottom sheet' },
  drawerTitle: { id: 'patterns.primitives.drawer.title', defaultMessage: 'Filters' },
  drawerDescription: {
    id: 'patterns.primitives.drawer.description',
    defaultMessage: 'On phones, dialogs and pickers open from the bottom.',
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
  showToast: { id: 'patterns.primitives.toast.open', defaultMessage: 'Show message' },
  toastTitle: { id: 'patterns.primitives.toast.title', defaultMessage: 'Draft saved' },
  toastDescription: { id: 'patterns.primitives.toast.description', defaultMessage: 'You can leave this page.' },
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
 * (under `components/ui/base` until E02 T2 and T3 move the overlays and pickers into the kit; the tooltip and the scroll
 * area are the kit's since T1). The e2e primitives spec opens every one with the CSP fixture and axe.
 */
export function PrimitivesSection() {
  const intl = useIntl()
  const { locale } = useLocale()
  const t = (d: (typeof m)[keyof typeof m]) => intl.formatMessage(d)
  const toastManager = useMemo(() => createToastManager(), [])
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
    <Toaster toastManager={toastManager}>
      <section aria-labelledby="patterns-primitives" className="flex flex-col gap-3">
        <h2 id="patterns-primitives" className="text-lg font-semibold">
          {t(m.title)}
        </h2>
        <p className="text-sm text-muted-foreground">{t(m.lead)}</p>

        <div className="flex flex-wrap items-start gap-2">
          <Dialog>
            <DialogTrigger render={<Button variant="outline" />}>{t(m.showDialog)}</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t(m.dialogTitle)}</DialogTitle>
                <DialogDescription>{t(m.dialogDescription)}</DialogDescription>
              </DialogHeader>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                {t(m.shortName)}
                <Input defaultValue="CR" />
              </label>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>{t(m.cancel)}</DialogClose>
                <DialogClose render={<Button />}>{t(m.save)}</DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="destructive" />}>{t(m.showConfirm)}</AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t(m.confirmTitle)}</AlertDialogTitle>
                <AlertDialogDescription>{t(m.confirmDescription)}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t(m.cancel)}</AlertDialogCancel>
                <AlertDialogAction variant="destructive">{t(m.delete)}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <Sheet>
            <SheetTrigger render={<Button variant="outline" />}>{t(m.showSheet)}</SheetTrigger>
            <SheetContent side={locale === 'ar' ? 'left' : 'right'}>
              <SheetHeader>
                <SheetTitle>{t(m.sheetTitle)}</SheetTitle>
                <SheetDescription>{t(m.sheetDescription)}</SheetDescription>
              </SheetHeader>
              <div className="px-4">
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  {t(m.shortName)}
                  <Input />
                </label>
              </div>
              <SheetFooter>
                <SheetClose render={<Button />}>{t(m.save)}</SheetClose>
              </SheetFooter>
            </SheetContent>
          </Sheet>

          <Drawer>
            <DrawerTrigger render={<Button variant="outline" />}>{t(m.showDrawer)}</DrawerTrigger>
            <DrawerContent>
              <DrawerHeader>
                <DrawerTitle>{t(m.drawerTitle)}</DrawerTitle>
                <DrawerDescription>{t(m.drawerDescription)}</DrawerDescription>
              </DrawerHeader>
              <DrawerFooter className="pt-4">
                <DrawerClose render={<Button />}>{t(m.close)}</DrawerClose>
              </DrawerFooter>
            </DrawerContent>
          </Drawer>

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

          <Button
            variant="outline"
            onClick={() => {
              toastManager.add({ title: t(m.toastTitle), description: t(m.toastDescription) })
            }}
          >
            {t(m.showToast)}
          </Button>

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
    </Toaster>
  )
}
