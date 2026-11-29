import { Coffee, Lock, Plus, TriangleAlert } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { useSelector } from '@tanstack/react-form'
import {
  addAgendaItem,
  addAgendaSection,
  removeAgendaItem,
  removeAgendaSection,
  updateAgendaSection,
} from '@/api/generated/sdk.gen'
import type { AgendaItemRequest, AgendaMoveRequest } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { required, useAppForm, type Refusal } from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { om } from '@/features/meetings/declarations/officer-messages'
import { quorumWords } from '@/features/meetings/declarations/officers'
import { CheckField } from './CheckField'
import { FormDialog } from '@/components/ui/form-dialog'
import { newIdempotencyKey } from '@/lib/idempotency'
import { cn } from '@/lib/utils'
import { DragRow, EmptySectionDrop, SortableList } from './AgendaDnd'
import {
  duration,
  localTime,
  locate,
  moveBody,
  PURPOSES,
  sectionChange,
  sectionMove,
  type Item,
  type MoveCommand,
  type Purpose,
  type Section,
} from './draft'
import { ap, apv, purposeLabels, STANDING_KINDS, standingLabels } from './messages'
import { useWhere } from './hooks'
import { focusWhenGone, neighbours } from './focus'
import { focusRow, menuId, useAgenda } from './useAgenda'

/**
 * The agenda as its secretaries build it (flow O2): sections as headings with their start time, items numbered as they
 * would be published, times and durations, and each row's Move menu and drag handle. Officers who only read (the chair)
 * see the same rows without menus.
 */
export function AgendaList({ onMove }: { onMove: (body: AgendaMoveRequest) => void }) {
  const intl = useIntl()
  const { draft, editable, canAdd } = useAgenda()
  const [adding, setAdding] = useState<{ sectionId?: string; parentId?: string }>()
  const [addingSection, setAddingSection] = useState(false)
  return (
    <div className="flex flex-col gap-4">
      {draft.sections.length === 0 ? (
        <p className="text-muted-foreground">{intl.formatMessage(ap.noSections)}</p>
      ) : null}
      {draft.sections.map((section, index) => (
        <SectionBlock
          key={section.id}
          section={section}
          index={index}
          onMove={onMove}
          onAddSubItem={(parentId) => {
            setAdding({ sectionId: section.id, parentId })
          }}
        />
      ))}
      {canAdd ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={draft.sections.length === 0}
            onClick={() => {
              setAdding({})
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(ap.addItem)}
          </Button>
          {editable ? (
            <Button
              variant="outline"
              onClick={() => {
                setAddingSection(true)
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(ap.addSection)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {adding ? (
        <AddItemDialog
          sectionId={adding.sectionId}
          parentId={adding.parentId}
          onClose={() => {
            setAdding(undefined)
          }}
        />
      ) : null}
      {addingSection ? (
        <SectionDialog
          onClose={() => {
            setAddingSection(false)
          }}
        />
      ) : null}
    </div>
  )
}

function SectionBlock({
  section,
  index,
  onMove,
  onAddSubItem,
}: {
  section: Section
  index: number
  onMove: (body: AgendaMoveRequest) => void
  onAddSubItem: (parentId: string) => void
}) {
  const intl = useIntl()
  const { draft, editable } = useAgenda()
  const headingId = `agenda-section-${section.id}`
  const first = section.items.find((i) => i.localStartsAt)?.localStartsAt
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b pb-1">
        <h2 id={headingId} dir="auto" className="text-base font-semibold">
          {section.title}
        </h2>
        {section.kind === 'CONSENT' ? <Badge tone="neutral">{intl.formatMessage(ap.consent)}</Badge> : null}
        {section.membersOnly ? <Badge tone="neutral">{intl.formatMessage(ap.membersOnly)}</Badge> : null}
        {section.receivesSubmissions ? (
          <span className="text-sm text-muted-foreground">{intl.formatMessage(ap.landsHere)}</span>
        ) : null}
        <span className="ms-auto flex items-center gap-3 text-sm text-muted-foreground tabular-nums">
          {first ? <span>{localTime(intl.locale, first)}</span> : null}
          {section.minutes ? <span>{duration(intl.locale, section.minutes)}</span> : null}
          {editable ? (
            <SectionMenu section={section} index={index} count={draft.sections.length} onMove={onMove} />
          ) : null}
        </span>
      </div>
      {section.items.length === 0 ? (
        <EmptySectionDrop sectionId={section.id} enabled={editable}>
          <p className="px-2 py-3 text-sm text-muted-foreground">{intl.formatMessage(ap.emptySection)}</p>
        </EmptySectionDrop>
      ) : (
        <SortableList ids={section.items.map((i) => i.id)}>
          <ol aria-label={section.title} className="flex flex-col">
            {section.items.map((item) => (
              <ItemRow key={item.id} item={item} onMove={onMove} onAddSubItem={onAddSubItem} />
            ))}
          </ol>
        </SortableList>
      )}
    </section>
  )
}

function ItemRow({
  item,
  parent,
  onMove,
  onAddSubItem,
}: {
  item: Item
  parent?: Item
  onMove: (body: AgendaMoveRequest) => void
  onAddSubItem: (parentId: string) => void
}) {
  const intl = useIntl()
  const { editable, register } = useAgenda()
  const isBreak = item.kind === 'BREAK'
  // A row the officer is recused from (E04 T7, flow T4): its line only, no menu and no drag handle.
  const recused = item.recused === true
  const title = recusedTitle(intl, item)
  const warning = register?.items.find((r) => r.itemId === item.id)?.quorumWarning
  return (
    <DragRow
      id={item.id}
      title={title}
      enabled={editable && !recused}
      className={cn('flex flex-col rounded-md', parent && 'ps-8')}
    >
      {(handle) => (
        <>
          <div className="flex items-start gap-2 py-1">
            {/* A recused row has no handle; its place is kept so the numbers stay in line. */}
            {handle ?? (editable ? <span aria-hidden="true" className="size-8 shrink-0 touch:size-11" /> : null)}
            <span className="mt-1.5 w-10 touch:mt-2.5 shrink-0 font-medium tabular-nums">
              {isBreak ? (
                <Coffee aria-hidden="true" className="size-4" />
              ) : (
                (item.number ?? intl.formatMessage(ap.noNumber))
              )}
            </span>
            <div className="mt-1 flex min-w-0 flex-1 flex-col gap-0.5 touch:mt-2">
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span dir="auto" className="font-medium">
                  {title}
                </span>
                {item.purpose && !isBreak ? (
                  <span className="text-sm text-muted-foreground">
                    {intl.formatMessage(purposeLabels[item.purpose])}
                  </span>
                ) : null}
              </p>
              {recused ? <p className="text-sm">{intl.formatMessage(om.builderRecused)}</p> : <ItemFacts item={item} />}
              {warning && !recused ? (
                <p className="flex items-start gap-1.5 text-sm text-status-warn-fg">
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {quorumWords(intl, item.number ?? title, warning)}
                </p>
              ) : null}
            </div>
            <span className="mt-1.5 flex shrink-0 gap-3 text-sm touch:mt-2.5 tabular-nums text-muted-foreground">
              {item.localStartsAt ? <span>{localTime(intl.locale, item.localStartsAt)}</span> : null}
              {item.minutes ? <span>{duration(intl.locale, item.minutes)}</span> : null}
            </span>
            {recused ? null : <ItemMenu item={item} parent={parent} onMove={onMove} onAddSubItem={onAddSubItem} />}
          </div>
          {item.subItems.length ? (
            <SortableList ids={item.subItems.map((s) => s.id)}>
              <ol aria-label={intl.formatMessage(apv.subItemsOf, { title })} className="flex flex-col">
                {item.subItems.map((sub) => (
                  <ItemRow key={sub.id} item={sub} parent={item} onMove={onMove} onAddSubItem={onAddSubItem} />
                ))}
              </ol>
            </SortableList>
          ) : null}
        </>
      )}
    </DragRow>
  )
}

/**
 * A row's title: a recused officer's row whose title the item hides comes with an empty title (E04 T2 as built), so it
 * reads "Restricted item".
 */
function recusedTitle(intl: IntlShape, item: Item): string {
  return item.recused && !item.title ? intl.formatMessage(om.restrictedItem) : item.title
}

/** The second line of a row: presenters, papers, the memo's number, lateness and who can see it, in words. */
function ItemFacts({ item }: { item: Item }) {
  const intl = useIntl()
  const pages = item.papers.reduce((sum, p) => sum + (p.pages ?? 0), 0)
  const facts: string[] = []
  if (item.memoReference) facts.push(item.memoReference)
  if (item.presenters.length) {
    facts.push(intl.formatMessage(apv.presenters, { names: intl.formatList(item.presenters.map((p) => p.name)) }))
  }
  if (item.papers.length) facts.push(intl.formatMessage(apv.papers, { count: item.papers.length, pages }))
  const late = item.late !== 'NONE' ? intl.formatMessage(ap[`late${item.late}`]) : undefined
  const latePaper = item.papers.some((p) => p.late === 'AWAITING_CHAIR')
    ? intl.formatMessage(ap.paperAwaitingChair)
    : undefined
  if (!facts.length && !late && !latePaper && !item.restrictedTo) return null
  return (
    <div className="flex flex-col gap-0.5 text-sm text-muted-foreground">
      {facts.length || late || latePaper ? (
        <p className="flex flex-wrap gap-x-2">
          {facts.map((f) => (
            <span key={f} dir="auto">
              {f}
            </span>
          ))}
          {late ? <span className="font-medium text-foreground">{late}</span> : null}
          {latePaper ? <span className="font-medium text-foreground">{latePaper}</span> : null}
        </p>
      ) : null}
      {item.restrictedTo ? (
        <p className="flex items-center gap-1.5">
          <Lock aria-hidden="true" className="size-3.5" />
          {intl.formatMessage(item.titleHidden ? apv.restrictedHidden : apv.restricted, {
            count: item.restrictedTo.length,
          })}
        </p>
      ) : null}
    </div>
  )
}

/** The row's ⋯ menu (flow O2): the sheet's tabs, the moves, and removal. Commands that cannot apply are disabled. */
function ItemMenu({
  item,
  parent,
  onMove,
  onAddSubItem,
}: {
  item: Item
  parent?: Item
  onMove: (body: AgendaMoveRequest) => void
  onAddSubItem: (parentId: string) => void
}) {
  const intl = useIntl()
  const { draft, editable, canAdd, openSheet } = useAgenda()
  const [dialog, setDialog] = useState<'section' | 'position' | 'remove'>()
  if (!editable && !canAdd) return null
  const isBreak = item.kind === 'BREAK'
  const body = (command: MoveCommand) => moveBody(draft, item.id, command)
  const command = (c: MoveCommand) => {
    const b = body(c)
    if (b) onMove(b)
  }
  const label = intl.formatMessage(apv.itemActions, { title: item.title })
  return (
    <>
      <ResponsiveMenu id={menuId(item.id)} size="icon" label={label} className="min-w-64">
        {editable ? (
          <ResponsiveMenuItem
            onSelect={() => {
              openSheet(item.id, 'details')
            }}
          >
            {intl.formatMessage(ap.edit)}
          </ResponsiveMenuItem>
        ) : null}
        {!isBreak ? (
          <ResponsiveMenuItem
            onSelect={() => {
              openSheet(item.id, 'papers')
            }}
          >
            {intl.formatMessage(ap.papersAction)}
          </ResponsiveMenuItem>
        ) : null}
        {editable && !isBreak ? (
          <ResponsiveMenuItem
            onSelect={() => {
              openSheet(item.id, 'access')
            }}
          >
            {intl.formatMessage(ap.whoCanSee)}
          </ResponsiveMenuItem>
        ) : null}
        {editable ? (
          <>
            <ResponsiveMenuSeparator />
            <ResponsiveMenuItem
              disabled={!body('up')}
              onSelect={() => {
                command('up')
              }}
            >
              {intl.formatMessage(ap.moveUp)}
            </ResponsiveMenuItem>
            <ResponsiveMenuItem
              disabled={!body('down')}
              onSelect={() => {
                command('down')
              }}
            >
              {intl.formatMessage(ap.moveDown)}
            </ResponsiveMenuItem>
            {!parent ? (
              <ResponsiveMenuItem
                disabled={draft.sections.length < 2}
                onSelect={() => {
                  setDialog('section')
                }}
              >
                {intl.formatMessage(ap.moveToSection)}
              </ResponsiveMenuItem>
            ) : null}
            {!parent ? (
              <ResponsiveMenuItem
                disabled={!body('indent')}
                onSelect={() => {
                  command('indent')
                }}
              >
                {intl.formatMessage(ap.indent)}
              </ResponsiveMenuItem>
            ) : (
              <ResponsiveMenuItem
                onSelect={() => {
                  command('outdent')
                }}
              >
                {intl.formatMessage(ap.outdent)}
              </ResponsiveMenuItem>
            )}
            <ResponsiveMenuItem
              onSelect={() => {
                setDialog('position')
              }}
            >
              {intl.formatMessage(ap.moveToPosition)}
            </ResponsiveMenuItem>
            {!parent && !isBreak ? (
              <ResponsiveMenuItem
                onSelect={() => {
                  onAddSubItem(item.id)
                }}
              >
                {intl.formatMessage(ap.addSubItem)}
              </ResponsiveMenuItem>
            ) : null}
            <ResponsiveMenuSeparator />
            <ResponsiveMenuItem
              destructive
              onSelect={() => {
                setDialog('remove')
              }}
            >
              {intl.formatMessage(ap.remove)}
            </ResponsiveMenuItem>
          </>
        ) : null}
      </ResponsiveMenu>
      {dialog === 'section' ? (
        <MoveToSectionDialog
          item={item}
          onMove={onMove}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
      {dialog === 'position' ? (
        <MoveToPositionDialog
          item={item}
          onMove={onMove}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
      {dialog === 'remove' ? (
        <RemoveItemDialog
          item={item}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
    </>
  )
}

function MoveToSectionDialog({
  item,
  onMove,
  onClose,
}: {
  item: Item
  onMove: (body: AgendaMoveRequest) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const { draft } = useAgenda()
  const at = locate(draft, item.id)
  const others = draft.sections.filter((s) => s.id !== at?.section.id)
  const form = useAppForm({ defaultValues: { sectionId: others[0]?.id ?? '', where: 'end' } })
  const whereId = useId()
  return (
    <FormDialog
      form={form}
      cancelLabel={intl.formatMessage(ap.cancel)}
      title={intl.formatMessage(apv.moveToSectionTitle, { title: item.title })}
      submitLabel={intl.formatMessage(ap.move)}
      onClose={onClose}
      onSubmit={({ sectionId, where }) => {
        const section = draft.sections.find((s) => s.id === sectionId)
        if (!section) return Promise.resolve(undefined)
        onClose()
        onMove({
          itemId: item.id,
          toSectionId: section.id,
          toParentId: null,
          toPosition: where === 'start' ? 0 : section.items.length,
        })
        return Promise.resolve(undefined)
      }}
    >
      <form.AppField name="sectionId" validators={{ onDynamic: required }}>
        {(field) => (
          // The agenda's own sections, as many as the officer adds: a Combobox (redesign E02 T3, design §5).
          <field.ComboboxField
            label={intl.formatMessage(ap.section)}
            required
            options={others.map((s) => ({ value: s.id, label: s.title }))}
            searchLabel={intl.formatMessage(ap.searchSections)}
            emptyText={intl.formatMessage(ap.noSectionsFound)}
          />
        )}
      </form.AppField>
      <form.AppField name="where">
        {(field) => (
          <div className="flex flex-col gap-2">
            <p id={whereId} className="text-sm font-medium">
              {intl.formatMessage(ap.where)}
            </p>
            <RadioGroup
              aria-labelledby={whereId}
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(String(next) === 'start' ? 'start' : 'end')
              }}
            >
              {(['end', 'start'] as const).map((w) => (
                <Label key={w} className="font-normal">
                  <RadioGroupItem value={w} />
                  {intl.formatMessage(w === 'end' ? ap.atEnd : ap.atStart)}
                </Label>
              ))}
            </RadioGroup>
          </div>
        )}
      </form.AppField>
    </FormDialog>
  )
}

function MoveToPositionDialog({
  item,
  onMove,
  onClose,
}: {
  item: Item
  onMove: (body: AgendaMoveRequest) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const { draft } = useAgenda()
  const at = locate(draft, item.id)
  const count = at?.siblings.length ?? 1
  const form = useAppForm({ defaultValues: { position: String((at?.index ?? 0) + 1) } })
  const where = at?.parent ? intl.formatMessage(apv.underItem, { title: at.parent.title }) : (at?.section.title ?? '')
  return (
    <FormDialog
      form={form}
      cancelLabel={intl.formatMessage(ap.cancel)}
      title={intl.formatMessage(apv.moveToPositionTitle, { title: item.title })}
      description={intl.formatMessage(apv.positionLead, { count, where })}
      submitLabel={intl.formatMessage(ap.move)}
      onClose={onClose}
      onSubmit={({ position }) => {
        const n = Number(position)
        onClose()
        if (at && n - 1 !== at.index) {
          onMove({
            itemId: item.id,
            toSectionId: at.section.id,
            toParentId: at.parent?.id ?? null,
            toPosition: n - 1,
          })
        }
        return Promise.resolve(undefined)
      }}
    >
      <form.AppField
        name="position"
        validators={{
          onDynamic: ({ value }) => {
            const n = Number(value)
            return Number.isInteger(n) && n >= 1 && n <= count
              ? undefined
              : intl.formatMessage(apv.positionRange, { count })
          },
        }}
      >
        {(field) => (
          <field.TextField
            label={intl.formatMessage(ap.position)}
            required
            type="number"
            inputMode="numeric"
            min={1}
            max={count}
            className="w-28"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

function RemoveItemDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const intl = useIntl()
  const { meeting, draft, change, announce } = useAgenda()
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(apv.removeTitle, { title: item.title })}
      description={intl.formatMessage(
        item.kind === 'SUBMISSION' ? ap.removeSubmission : item.subItems.length ? ap.removeWithSubItems : ap.removeText,
      )}
      confirmLabel={intl.formatMessage(ap.removeConfirm)}
      cancelLabel={intl.formatMessage(ap.keep)}
      destructive
      onConfirm={() => {
        // The item's Move menu goes with it: focus moves to the next item's (its first sub-item, which takes its place,
        // when it has some), else the one before, else the page.
        const order = draft.sections.flatMap((sec) => sec.items.flatMap((i) => [i.id, ...i.subItems.map((x) => x.id)]))
        const next = neighbours(order, item.id).map(menuId)
        void change((headers) =>
          removeAgendaItem({ path: { meetingId: meeting.id, itemId: item.id }, headers, throwOnError: true }),
        ).then((out) => {
          announce(out.draft ? intl.formatMessage(apv.removed, { title: item.title }) : out.refusal)
          if (out.draft) focusWhenGone(menuId(item.id), next, 'main')
        })
      }}
    />
  )
}

/** A section's ⋯ menu: rename and flags, moves, removal (only when empty). */
function SectionMenu({
  section,
  index,
  count,
  onMove,
}: {
  section: Section
  index: number
  count: number
  onMove: (body: AgendaMoveRequest) => void
}) {
  const intl = useIntl()
  const { draft, meeting, change, announce } = useAgenda()
  const [dialog, setDialog] = useState<'edit' | 'remove'>()
  const toggle = async (overrides: Parameters<typeof sectionChange>[1], done: string) => {
    const out = await change((headers) =>
      updateAgendaSection({
        path: { meetingId: meeting.id, sectionId: section.id },
        headers,
        body: sectionChange(section, overrides),
        throwOnError: true,
      }),
    )
    announce(out.draft ? done : out.refusal)
  }
  const move = (up: boolean) => {
    const body = sectionMove(draft, section.id, up)
    if (body) onMove(body)
  }
  return (
    <>
      <ResponsiveMenu
        size="icon"
        label={intl.formatMessage(apv.sectionActions, { title: section.title })}
        className="min-w-64"
      >
        <ResponsiveMenuItem
          onSelect={() => {
            setDialog('edit')
          }}
        >
          {intl.formatMessage(ap.renameSection)}
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          onSelect={() =>
            void toggle(
              { kind: section.kind === 'CONSENT' ? 'STANDARD' : 'CONSENT' },
              intl.formatMessage(section.kind === 'CONSENT' ? apv.consentOff : apv.consentOn, {
                title: section.title,
              }),
            )
          }
        >
          {intl.formatMessage(section.kind === 'CONSENT' ? ap.consentOffAction : ap.consentOnAction)}
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          onSelect={() =>
            void toggle(
              { membersOnly: !section.membersOnly },
              intl.formatMessage(section.membersOnly ? apv.membersOnlyOff : apv.membersOnlyOn, {
                title: section.title,
              }),
            )
          }
        >
          {intl.formatMessage(section.membersOnly ? ap.membersOnlyOffAction : ap.membersOnlyOnAction)}
        </ResponsiveMenuItem>
        {!section.receivesSubmissions ? (
          <ResponsiveMenuItem
            onSelect={() =>
              void toggle({ receivesSubmissions: true }, intl.formatMessage(apv.landsHereOn, { title: section.title }))
            }
          >
            {intl.formatMessage(ap.landsHereAction)}
          </ResponsiveMenuItem>
        ) : null}
        <ResponsiveMenuSeparator />
        <ResponsiveMenuItem
          disabled={index === 0}
          onSelect={() => {
            move(true)
          }}
        >
          {intl.formatMessage(ap.moveSectionUp)}
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          disabled={index === count - 1}
          onSelect={() => {
            move(false)
          }}
        >
          {intl.formatMessage(ap.moveSectionDown)}
        </ResponsiveMenuItem>
        <ResponsiveMenuSeparator />
        <ResponsiveMenuItem
          destructive
          disabled={section.items.length > 0}
          onSelect={() => {
            setDialog('remove')
          }}
        >
          {intl.formatMessage(ap.removeSection)}
        </ResponsiveMenuItem>
      </ResponsiveMenu>
      {dialog === 'edit' ? (
        <SectionDialog
          section={section}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
      {dialog === 'remove' ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(undefined)
          }}
          title={intl.formatMessage(apv.removeSectionTitle, { title: section.title })}
          description={intl.formatMessage(ap.removeSectionText)}
          confirmLabel={intl.formatMessage(ap.removeConfirm)}
          cancelLabel={intl.formatMessage(ap.keep)}
          destructive
          onConfirm={() => {
            void change((headers) =>
              removeAgendaSection({
                path: { meetingId: meeting.id, sectionId: section.id },
                headers,
                throwOnError: true,
              }),
            ).then((out) => {
              announce(out.draft ? intl.formatMessage(apv.removed, { title: section.title }) : out.refusal)
            })
          }}
        />
      ) : null}
    </>
  )
}

/** Adds a section, or renames one and sets its flags. */
function SectionDialog({ section, onClose }: { section?: Section; onClose: () => void }) {
  const intl = useIntl()
  const { meeting, change, announce } = useAgenda()
  const form = useAppForm({
    defaultValues: {
      title: section?.title ?? '',
      consent: section?.kind === 'CONSENT',
      membersOnly: section?.membersOnly ?? false,
      receivesSubmissions: section?.receivesSubmissions ?? false,
    },
  })
  const submit = async (values: {
    title: string
    consent: boolean
    membersOnly: boolean
    receivesSubmissions: boolean
  }): Promise<Refusal | undefined> => {
    const body = {
      title: values.title.trim(),
      kind: values.consent ? ('CONSENT' as const) : ('STANDARD' as const),
      membersOnly: values.membersOnly,
      receivesSubmissions: values.receivesSubmissions,
    }
    const path = { meetingId: meeting.id }
    const out = await change((headers) =>
      section
        ? updateAgendaSection({ path: { ...path, sectionId: section.id }, headers, body, throwOnError: true })
        : addAgendaSection({
            path,
            headers: { ...headers, 'Idempotency-Key': newIdempotencyKey() },
            body,
            throwOnError: true,
          }),
    )
    if (out.draft) {
      announce(intl.formatMessage(section ? ap.saved : apv.sectionAdded, { title: body.title }))
      onClose()
      return undefined
    }
    return refusalOf(out)
  }
  const check = (name: 'consent' | 'membersOnly' | 'receivesSubmissions', label: string, hint: string) => (
    <form.AppField name={name}>
      {(field) => (
        <CheckField
          label={label}
          hint={hint}
          checked={field.state.value}
          onChange={(next) => {
            field.handleChange(next)
          }}
        />
      )}
    </form.AppField>
  )
  return (
    <FormDialog
      form={form}
      cancelLabel={intl.formatMessage(ap.cancel)}
      title={
        section ? intl.formatMessage(apv.editSectionTitle, { title: section.title }) : intl.formatMessage(ap.addSection)
      }
      submitLabel={intl.formatMessage(section ? ap.save : ap.addSectionSubmit)}
      onClose={onClose}
      onSubmit={submit}
    >
      <form.AppField
        name="title"
        validators={{ onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(ap.required)) }}
      >
        {(field) => <field.TextField label={intl.formatMessage(ap.sectionTitle)} required dir="auto" maxLength={200} />}
      </form.AppField>
      {check('consent', intl.formatMessage(ap.consentField), intl.formatMessage(ap.consentHint))}
      {check('membersOnly', intl.formatMessage(ap.membersOnlyField), intl.formatMessage(ap.membersOnlyHint))}
      {check('receivesSubmissions', intl.formatMessage(ap.landsHereField), intl.formatMessage(ap.landsHereHint))}
    </FormDialog>
  )
}

/** A refused change in the form's terms: the server's field problems under their fields, or the sentence. */
function refusalOf(out: { fields: Record<string, string>; refusal: string }): Refusal {
  return Object.keys(out.fields).length ? { fields: out.fields } : out.refusal
}

type AddKind = 'ITEM' | 'BREAK' | 'STANDING'

interface AddItemValues {
  kind: AddKind
  standingKind: (typeof STANDING_KINDS)[number]
  title: string
  sectionId: string
  purpose: Purpose
  minutes: string
}

/** Adds an item, a break, a standing item or a sub-item (flow O2's "+ Add item"). */
function AddItemDialog({
  sectionId,
  parentId,
  onClose,
}: {
  sectionId?: string
  parentId?: string
  onClose: () => void
}) {
  const intl = useIntl()
  const { draft, meeting, change, announce } = useAgenda()
  const where = useWhere()
  const parent = parentId ? locate(draft, parentId)?.siblings.find((i) => i.id === parentId) : undefined
  const receiving = draft.sections.find((s) => s.receivesSubmissions)
  const form = useAppForm<AddItemValues>({
    defaultValues: {
      kind: 'ITEM',
      standingKind: 'AOB',
      title: '',
      sectionId: sectionId ?? receiving?.id ?? draft.sections[0]?.id ?? '',
      purpose: 'INFORMATION',
      minutes: '',
    },
  })
  const kind = useSelector(form.store, (s) => s.values.kind)
  const kindId = useId()
  const purposeId = useId()
  const kinds: AddKind[] = parent ? ['ITEM'] : ['ITEM', 'BREAK', 'STANDING']
  const used = new Set(
    draft.sections.flatMap((s) => s.items.flatMap((i) => [i, ...i.subItems])).map((i) => i.standingKind),
  )
  /** The title the item gets: the break's own, the one typed, or the standing item's name. */
  const shownTitle = (v: Pick<AddItemValues, 'kind' | 'title' | 'standingKind'>) =>
    v.kind === 'BREAK'
      ? intl.formatMessage(ap.breakTitle)
      : v.title.trim() || (v.kind === 'STANDING' ? intl.formatMessage(standingLabels[v.standingKind]) : '')

  const submit = async (values: AddItemValues): Promise<Refusal | undefined> => {
    const before = new Set(
      draft.sections.flatMap((s) => s.items.flatMap((i) => [i.id, ...i.subItems.map((x) => x.id)])),
    )
    const body: AgendaItemRequest = {
      kind: values.kind,
      title: shownTitle(values),
      sectionId: parent ? null : values.sectionId,
      parentId: parent?.id ?? null,
      ...(values.kind === 'STANDING' ? { standingKind: values.standingKind } : {}),
      ...(values.kind !== 'BREAK' ? { purpose: values.purpose } : {}),
      minutes: parent || !values.minutes ? null : Number(values.minutes),
    }
    const out = await change((headers) =>
      addAgendaItem({
        path: { meetingId: meeting.id },
        headers: { ...headers, 'Idempotency-Key': newIdempotencyKey() },
        body,
        throwOnError: true,
      }),
    )
    if (out.draft) {
      const added = out.draft.sections
        .flatMap((s) => s.items.flatMap((i) => [i, ...i.subItems]))
        .find((i) => !before.has(i.id))
      if (added) {
        announce(where(out.draft, added.id, true))
        focusRow(added.id)
      }
      onClose()
      return undefined
    }
    return refusalOf(out)
  }

  return (
    <FormDialog
      form={form}
      cancelLabel={intl.formatMessage(ap.cancel)}
      title={parent ? intl.formatMessage(apv.addSubItemTitle, { title: parent.title }) : intl.formatMessage(ap.addItem)}
      description={meeting.status === 'IN_PROGRESS' ? intl.formatMessage(ap.tabledHint) : undefined}
      submitLabel={intl.formatMessage(ap.addItemSubmit)}
      onClose={onClose}
      onSubmit={submit}
    >
      {kinds.length > 1 ? (
        <form.AppField name="kind">
          {(field) => (
            <div className="flex flex-col gap-2">
              <p id={kindId} className="text-sm font-medium">
                {intl.formatMessage(ap.whatToAdd)}
              </p>
              <RadioGroup
                aria-labelledby={kindId}
                value={field.state.value}
                onValueChange={(next) => {
                  const k = kinds.find((x) => x === next)
                  if (k) field.handleChange(k)
                }}
              >
                {kinds.map((k) => (
                  <Label key={k} className="font-normal">
                    <RadioGroupItem value={k} />
                    {intl.formatMessage(ap[`kind${k}`])}
                  </Label>
                ))}
              </RadioGroup>
            </div>
          )}
        </form.AppField>
      ) : null}
      {kind === 'STANDING' ? (
        <form.AppField name="standingKind">
          {(field) => (
            <field.SelectField
              label={intl.formatMessage(ap.standingKind)}
              required
              options={STANDING_KINDS.map((k) => ({
                value: k,
                label: intl.formatMessage(standingLabels[k]),
                disabled: used.has(k),
              }))}
            />
          )}
        </form.AppField>
      ) : null}
      {kind !== 'BREAK' ? (
        <form.AppField
          name="title"
          validators={{
            onDynamic: ({ value, fieldApi }) =>
              shownTitle({ ...fieldApi.form.state.values, title: value }) ? undefined : intl.formatMessage(ap.required),
          }}
        >
          {(field) => (
            <field.TextField
              label={intl.formatMessage(ap.itemTitle)}
              required={kind !== 'STANDING'}
              optionalLabel={intl.formatMessage(ap.optional)}
              hint={kind === 'STANDING' ? intl.formatMessage(ap.standingTitleHint) : undefined}
              dir="auto"
              maxLength={300}
            />
          )}
        </form.AppField>
      ) : null}
      {!parent ? (
        <form.AppField name="sectionId">
          {(field) => (
            <field.ComboboxField
              label={intl.formatMessage(ap.section)}
              required
              options={draft.sections.map((s) => ({ value: s.id, label: s.title }))}
              searchLabel={intl.formatMessage(ap.searchSections)}
              emptyText={intl.formatMessage(ap.noSectionsFound)}
            />
          )}
        </form.AppField>
      ) : null}
      {kind !== 'BREAK' ? (
        // Three fixed choices that stay in view: radios (redesign E02 T3, design §5).
        <form.AppField name="purpose">
          {(field) => (
            <div className="flex flex-col gap-2">
              <p id={purposeId} className="text-sm font-medium">
                {intl.formatMessage(ap.purpose)}
              </p>
              <RadioGroup
                aria-labelledby={purposeId}
                aria-required
                value={field.state.value}
                onValueChange={(next) => {
                  const x = PURPOSES.find((y) => y === next)
                  if (x) field.handleChange(x)
                }}
                className="flex flex-wrap gap-x-6 gap-y-3"
              >
                {PURPOSES.map((x) => (
                  <Label key={x} className="font-normal">
                    <RadioGroupItem value={x} />
                    {intl.formatMessage(purposeLabels[x])}
                  </Label>
                ))}
              </RadioGroup>
            </div>
          )}
        </form.AppField>
      ) : null}
      {!parent ? (
        <form.AppField
          name="minutes"
          validators={{
            onDynamic: ({ value }) =>
              value && (!/^\d+$/.test(value) || Number(value) > 600) ? intl.formatMessage(ap.minutesRange) : undefined,
          }}
        >
          {(field) => (
            <field.TextField
              label={intl.formatMessage(ap.minutes)}
              optionalLabel={intl.formatMessage(ap.optional)}
              type="number"
              inputMode="numeric"
              min={0}
              max={600}
              className="w-28"
            />
          )}
        </form.AppField>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ap.subItemNoTime)}</p>
      )}
    </FormDialog>
  )
}
