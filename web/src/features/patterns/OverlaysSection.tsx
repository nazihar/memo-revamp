import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { ComboboxSelect, type ComboboxOption } from '@/components/ui/combobox'
import { AlertDialog, Dialog, Sheet } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/toast-context'

const m = defineMessages({
  title: { id: 'patterns.overlays', defaultMessage: 'Overlays' },
  lead: {
    id: 'patterns.overlays.lead',
    defaultMessage:
      'Dialogs, sheets, menus and messages on Base UI. Below 640 px dialogs and row menus open as bottom sheets.',
  },
  cancel: { id: 'patterns.overlays.cancel', defaultMessage: 'Cancel' },
  openRename: { id: 'patterns.overlays.rename.open', defaultMessage: 'Rename the unit' },
  renameTitle: { id: 'patterns.overlays.rename.title', defaultMessage: 'Rename unit' },
  renameDescription: {
    id: 'patterns.overlays.rename.description',
    defaultMessage: 'The new name shows everywhere the unit appears.',
  },
  name: { id: 'patterns.overlays.rename.field', defaultMessage: 'Name' },
  rename: { id: 'patterns.overlays.rename.submit', defaultMessage: 'Rename' },
  openPapers: { id: 'patterns.overlays.papers.open', defaultMessage: 'Show the papers' },
  papersTitle: { id: 'patterns.overlays.papers.title', defaultMessage: 'Item 3 papers' },
  papersDescription: {
    id: 'patterns.overlays.papers.description',
    defaultMessage: 'A menu opened inside a dialog opens inside it.',
  },
  paper: { id: 'patterns.overlays.papers.paper', defaultMessage: 'Credit proposal, Delta Agro Ltd' },
  paperActions: { id: 'patterns.overlays.papers.actions', defaultMessage: 'Actions for the paper' },
  replace: { id: 'patterns.overlays.papers.replace', defaultMessage: 'Replace the file' },
  restrict: { id: 'patterns.overlays.papers.restrict', defaultMessage: 'Restrict' },
  removePaper: { id: 'patterns.overlays.papers.remove', defaultMessage: 'Remove from the pack' },
  done: { id: 'patterns.overlays.papers.done', defaultMessage: 'Done' },
  section: { id: 'patterns.overlays.papers.section', defaultMessage: 'Section' },
  searchSections: { id: 'patterns.overlays.papers.section.search', defaultMessage: 'Search the sections' },
  noSection: { id: 'patterns.overlays.papers.section.empty', defaultMessage: 'No section matches.' },
  openAction: { id: 'patterns.overlays.action.open', defaultMessage: 'New action' },
  actionTitle: { id: 'patterns.overlays.action.title', defaultMessage: 'New action' },
  actionDescription: {
    id: 'patterns.overlays.action.description',
    defaultMessage: 'Long forms open in a side sheet; on phones, a tall bottom sheet.',
  },
  actionName: { id: 'patterns.overlays.action.field.title', defaultMessage: 'What is to be done' },
  owner: { id: 'patterns.overlays.action.field.owner', defaultMessage: 'Owner' },
  details: { id: 'patterns.overlays.action.field.details', defaultMessage: 'Details' },
  create: { id: 'patterns.overlays.action.submit', defaultMessage: 'Create the action' },
  openDiscard: { id: 'patterns.overlays.discard.open', defaultMessage: 'Discard the draft' },
  discardTitle: { id: 'patterns.overlays.discard.title', defaultMessage: 'Discard this draft?' },
  discardDescription: {
    id: 'patterns.overlays.discard.description',
    defaultMessage: 'The draft and its attachments are removed. This cannot be undone.',
  },
  discard: { id: 'patterns.overlays.discard.confirm', defaultMessage: 'Discard the draft' },
  keep: { id: 'patterns.overlays.discard.keep', defaultMessage: 'Keep it' },
  openFilters: { id: 'patterns.overlays.sheet.open', defaultMessage: 'Show the filters' },
  filters: { id: 'patterns.overlays.sheet.label', defaultMessage: 'Filters' },
  filtersLead: { id: 'patterns.overlays.sheet.lead', defaultMessage: 'A sheet on the end side.' },
  member: { id: 'patterns.overlays.menu.member', defaultMessage: 'Managing Director' },
  memberActions: { id: 'patterns.overlays.menu.label', defaultMessage: 'Actions for Managing Director' },
  changeRole: { id: 'patterns.overlays.menu.changeRole', defaultMessage: 'Change role' },
  edit: { id: 'patterns.overlays.menu.edit', defaultMessage: 'Edit' },
  endMembership: { id: 'patterns.overlays.menu.end', defaultMessage: 'End membership' },
  showSaved: { id: 'patterns.overlays.toast.saved.open', defaultMessage: 'Show a confirmation' },
  saved: { id: 'patterns.overlays.toast.saved', defaultMessage: 'Saved.' },
  showFailed: { id: 'patterns.overlays.toast.failed.open', defaultMessage: 'Show a failure' },
  failed: { id: 'patterns.overlays.toast.failed', defaultMessage: 'The copy was not sent. Try again.' },
})

/** Synthetic agenda sections, as the agenda builder's (data, not interface text). */
const SECTIONS: ComboboxOption[] = ['Opening', 'For decision', 'For noting', 'Consent items', 'Any other business'].map(
  (label) => ({ value: label, label }),
)

type Open = 'rename' | 'papers' | 'action' | 'discard' | 'filters'

/**
 * The kit's overlays (redesign E02 T2): Dialog in the Rules' widths, a menu inside a dialog, a side sheet for a long
 * form, a destructive confirmation, a Sheet, a row's ⋯ menu (ResponsiveMenu) and toasts. The e2e primitives spec opens
 * each with the CSP fixture and axe, and checks the bottom sheets at 390 px.
 */
export function OverlaysSection() {
  const intl = useIntl()
  const toast = useToast()
  const t = (d: (typeof m)[keyof typeof m]) => intl.formatMessage(d)
  const [open, setOpen] = useState<Open>()
  const [section, setSection] = useState<string | null>('For decision')
  const opener = (which: Open) => () => {
    setOpen(which)
  }
  const closer = (next: boolean) => {
    if (!next) setOpen(undefined)
  }
  const close = () => {
    setOpen(undefined)
  }
  const cancel = (
    <Button variant="outline" onClick={close}>
      {t(m.cancel)}
    </Button>
  )

  return (
    <section aria-labelledby="patterns-overlays" className="flex flex-col gap-3">
      <h2 id="patterns-overlays" className="text-lg font-semibold">
        {t(m.title)}
      </h2>
      <p className="text-sm text-muted-foreground">{t(m.lead)}</p>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={opener('rename')}>
          {t(m.openRename)}
        </Button>
        <Button variant="outline" onClick={opener('papers')}>
          {t(m.openPapers)}
        </Button>
        <Button variant="outline" onClick={opener('action')}>
          {t(m.openAction)}
        </Button>
        <Button variant="outline" className="text-destructive" onClick={opener('discard')}>
          {t(m.openDiscard)}
        </Button>
        <Button variant="outline" onClick={opener('filters')}>
          {t(m.openFilters)}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            toast.show(t(m.saved))
          }}
        >
          {t(m.showSaved)}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            toast.show(t(m.failed), 'error')
          }}
        >
          {t(m.showFailed)}
        </Button>
      </div>

      <div className="flex max-w-md items-center justify-between gap-2 rounded-lg border bg-card px-4 py-2 text-sm">
        <span className="font-medium">{t(m.member)}</span>
        <ResponsiveMenu label={t(m.memberActions)}>
          <ResponsiveMenuItem onSelect={opener('rename')}>{t(m.changeRole)}</ResponsiveMenuItem>
          <ResponsiveMenuItem onSelect={opener('action')}>{t(m.edit)}</ResponsiveMenuItem>
          <ResponsiveMenuSeparator />
          <ResponsiveMenuItem destructive onSelect={opener('discard')}>
            {t(m.endMembership)}
          </ResponsiveMenuItem>
        </ResponsiveMenu>
      </div>

      <Dialog
        open={open === 'rename'}
        onOpenChange={closer}
        title={t(m.renameTitle)}
        description={t(m.renameDescription)}
        footer={
          <>
            {cancel}
            <Button onClick={close}>{t(m.rename)}</Button>
          </>
        }
      >
        <Field label={t(m.name)}>{(p) => <Input {...p} defaultValue="Credit Risk" />}</Field>
      </Dialog>

      <Dialog
        open={open === 'papers'}
        onOpenChange={closer}
        size="list"
        title={t(m.papersTitle)}
        description={t(m.papersDescription)}
        footer={<Button onClick={close}>{t(m.done)}</Button>}
      >
        {/* A picker inside a dialog opens inside it too (ModalLayer); on phones its own bottom sheet. */}
        <div className="mb-4">
          <Field label={t(m.section)}>
            {(p) => (
              <ComboboxSelect
                {...p}
                value={section}
                onValueChange={setSection}
                options={SECTIONS}
                searchLabel={t(m.searchSections)}
                emptyText={t(m.noSection)}
              />
            )}
          </Field>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
          <span>{t(m.paper)}</span>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              {t(m.paperActions)}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>{t(m.replace)}</DropdownMenuItem>
              <DropdownMenuItem>{t(m.restrict)}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">{t(m.removePaper)}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </Dialog>

      <Dialog
        open={open === 'action'}
        onOpenChange={closer}
        side="end"
        title={t(m.actionTitle)}
        description={t(m.actionDescription)}
        footer={
          <>
            {cancel}
            <Button onClick={close}>{t(m.create)}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label={t(m.actionName)}>{(p) => <Input {...p} />}</Field>
          <Field label={t(m.owner)}>{(p) => <Input {...p} />}</Field>
          <Field label={t(m.details)}>{(p) => <Textarea {...p} rows={6} />}</Field>
        </div>
      </Dialog>

      <AlertDialog
        open={open === 'discard'}
        onOpenChange={closer}
        title={t(m.discardTitle)}
        description={t(m.discardDescription)}
        confirmLabel={t(m.discard)}
        cancelLabel={t(m.keep)}
        destructive
        onConfirm={() => {
          toast.show(t(m.saved))
        }}
      />

      <Sheet open={open === 'filters'} onOpenChange={closer} label={t(m.filters)} side="end">
        <div className="flex flex-col gap-3 p-4">
          <h3 className="text-base font-semibold">{t(m.filters)}</h3>
          <p className="text-sm text-muted-foreground">{t(m.filtersLead)}</p>
          <Button variant="outline" onClick={close}>
            {t(m.done)}
          </Button>
        </div>
      </Sheet>
    </section>
  )
}
