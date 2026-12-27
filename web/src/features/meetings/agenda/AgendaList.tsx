import { ChevronRight, Coffee, FileText, Lock, Plus, TriangleAlert } from 'lucide-react'
import { Fragment, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { Link } from '@tanstack/react-router'
import type { AgendaMoveRequest } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { om } from '@/features/meetings/declarations/officer-messages'
import { quorumWords } from '@/features/meetings/declarations/officers'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { im } from '../memo/messages'
import { AddBreakDialog } from './AddBreakDialog'
import { AddItemBox, type AddingState } from './AddItemBox'
import { DragRow, EmptySectionDrop, SortableList } from './AgendaDnd'
import { bm, bmv } from './builder-messages'
import { duration, lacksTime, longDuration, startAndLength, timeIn, type Item, type Section } from './draft'
import { ap, apv, purposeLabels } from './messages'
import { bo } from './open-messages'
import { PurposeMenu, TimeMenu } from './RowControls'
import { AddSectionDialog, SectionMenu } from './SectionMenu'
import { menuId, useAgenda } from './useAgenda'
import { useBuilder } from './useBuilder'

/**
 * The agenda as its secretaries build it (feature updates, item 30, the agenda boards): one card with the sections as
 * headed blocks, each with its own Add item at its end, and the items numbered as they would be published. An item's
 * title opens it beside the agenda; its purpose and time change on the row; it is moved by its handle, or by the buttons
 * of the open item. At the foot, a section or a break, and when the meeting would end. Officers who only read (the
 * chair) see the same rows with their facts in words.
 */
export function AgendaList({ onMove }: { onMove: (body: AgendaMoveRequest) => void }) {
  const intl = useIntl()
  const { draft, editable, meeting } = useAgenda()
  const [dialog, setDialog] = useState<'section' | 'break'>()
  const close = () => {
    setDialog(undefined)
  }
  const hasItems = draft.sections.some((s) => s.items.length > 0)
  return (
    <div className="flex flex-col">
      {draft.sections.length === 0 ? (
        <p className="px-4 py-3 text-muted-foreground">{intl.formatMessage(ap.noSections)}</p>
      ) : null}
      {draft.sections.map((section, index) => (
        <SectionBlock key={section.id} section={section} index={index} onMove={onMove} />
      ))}
      <div className="flex flex-wrap items-center gap-2 border-t px-3 py-3 sm:px-4">
        {editable ? (
          <>
            <Button
              variant="outline"
              onClick={() => {
                setDialog('section')
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(bm.addSection)}
            </Button>
            {hasItems && meeting.forumId ? (
              <Button
                variant="outline"
                onClick={() => {
                  setDialog('break')
                }}
              >
                <Plus aria-hidden="true" />
                {intl.formatMessage(bm.addBreak)}
              </Button>
            ) : null}
          </>
        ) : null}
        {hasItems ? <EndLine /> : null}
      </div>
      {dialog === 'section' ? <AddSectionDialog onClose={close} /> : null}
      {dialog === 'break' ? <AddBreakDialog onClose={close} /> : null}
    </div>
  )
}

/** "Ends 1:00 PM, 1 hour before the planned end"; amber when it runs past it. */
function EndLine() {
  const intl = useIntl()
  const { draft } = useAgenda()
  const ends = timeIn(intl.locale, draft.plannedEndsAt, draft.timeZone)
  const over = Math.round((Date.parse(draft.plannedEndsAt) - Date.parse(draft.endsAt)) / 60_000)
  const time = longDuration(intl.locale, Math.abs(over))
  if (over > 0) {
    return (
      <p className="ms-auto flex items-center gap-2 text-sm font-medium text-status-warn-fg">
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
        {intl.formatMessage(bmv.endsAfter, { ends, time })}
      </p>
    )
  }
  return (
    <p className="ms-auto text-sm">
      {over === 0 ? intl.formatMessage(bmv.endsAt, { ends }) : intl.formatMessage(bmv.endsBefore, { ends, time })}
    </p>
  )
}

function SectionBlock({
  section,
  index,
  onMove,
}: {
  section: Section
  index: number
  onMove: (body: AgendaMoveRequest) => void
}) {
  const intl = useIntl()
  const { draft, editable, canAdd, meeting } = useAgenda()
  const [adding, setAdding] = useState<AddingState>({ open: false, text: '' })
  // One plain list without a committee, until a second section makes the first one's name worth reading.
  const plain = !meeting.forumId && draft.sections.length === 1
  const headingId = `agenda-section-${section.id}`
  const first = section.items.find((i) => i.localStartsAt)?.localStartsAt
  const when = section.items.length
    ? startAndLength(intl.locale, first, section.minutes)
    : intl.formatMessage(bm.noItemsYet)
  return (
    <section aria-labelledby={headingId} className="group/section flex flex-col not-first:border-t">
      <div className="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 border-b bg-sidebar px-3 py-2 group-first/section:rounded-t-lg sm:px-4">
        <h2 id={headingId} dir="auto" className="text-base font-semibold">
          {plain ? intl.formatMessage(bo.items) : section.title}
        </h2>
        {section.kind === 'CONSENT' ? <Badge tone="muted">{intl.formatMessage(bm.together)}</Badge> : null}
        {section.membersOnly ? <Badge tone="muted">{intl.formatMessage(bm.membersOnly)}</Badge> : null}
        {section.receivesSubmissions && canAdd && meeting.forumId ? (
          <Badge tone="muted">{intl.formatMessage(bm.papersLand)}</Badge>
        ) : null}
        <span className="ms-auto flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
          {when ? <span>{when}</span> : null}
          {editable && !plain ? (
            <SectionMenu section={section} index={index} count={draft.sections.length} onMove={onMove} />
          ) : null}
        </span>
      </div>
      {section.items.length ? (
        <SortableList ids={section.items.map((i) => i.id)}>
          <ol aria-label={section.title} className="flex flex-col">
            {section.items.map((item) => (
              <ItemRow key={item.id} item={item} />
            ))}
          </ol>
        </SortableList>
      ) : null}
      <EmptySectionDrop sectionId={section.id} enabled={editable && section.items.length === 0}>
        {canAdd ? <AddItemBox section={section} adding={adding} onChange={setAdding} /> : null}
      </EmptySectionDrop>
    </section>
  )
}

function ItemRow({ item, parent }: { item: Item; parent?: Item }) {
  const intl = useIntl()
  const { meeting, editable, canAdd, register, openSheet } = useAgenda()
  const { openId, freshId } = useBuilder()
  // Phones move items with the open item's buttons only (design §4.5): no handle, no drag.
  const phone = usePhone()
  const draggable = editable && !phone
  const isBreak = item.kind === 'BREAK'
  // A row the officer is recused from (E04 T7, flow T4): its line only, nothing to open and no drag handle.
  const recused = item.recused === true
  const title = recusedTitle(intl, item)
  const warning = register?.items.find((r) => r.itemId === item.id)?.quorumWarning
  const opens = !recused && (editable || (canAdd && !isBreak))
  const controls = editable && !recused
  const missing = controls && !parent && lacksTime(item)
  const open = item.id === openId
  return (
    <DragRow
      id={item.id}
      title={title}
      enabled={draggable && !recused}
      className={cn('flex flex-col', parent ? 'border-t' : 'not-first:border-t')}
    >
      {(handle) => (
        <>
          <div
            data-open={open ? '' : undefined}
            className={cn(
              'relative flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2 text-sm sm:min-h-13 sm:flex-nowrap',
              !draggable && 'sm:px-4',
              parent && 'ps-9 max-sm:ps-8',
              opens && !open && 'hover:bg-hover',
              freshId === item.id && 'bg-status-ok-bg hover:bg-status-ok-bg',
              open &&
                'bg-info-bg before:absolute before:inset-y-0 before:start-0 before:w-[3px] before:bg-submit hover:bg-info-bg',
            )}
          >
            {/* A recused row has no handle; its place is kept so the numbers stay in line. */}
            {handle ? <span className="relative z-1 -ms-1.5 shrink-0">{handle}</span> : null}
            {!handle && draggable ? (
              <span aria-hidden="true" className="-ms-1.5 size-8 shrink-0 touch:size-11" />
            ) : null}
            <span className={cn('w-7 shrink-0 font-semibold tabular-nums', parent && 'w-9')}>
              {isBreak ? (
                <Coffee aria-hidden="true" className="size-4" />
              ) : (
                (item.number ?? intl.formatMessage(ap.noNumber))
              )}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 max-sm:basis-1/2">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {opens ? (
                  // The whole row opens the item: the button's area is the row, under the row's own controls.
                  <button
                    type="button"
                    id={menuId(item.id)}
                    dir="auto"
                    aria-expanded={open}
                    className="w-fit max-w-full cursor-pointer text-start font-medium break-words after:absolute after:inset-0"
                    onClick={() => {
                      openSheet(item.id)
                    }}
                  >
                    {title}
                  </button>
                ) : item.submissionId && meeting.forumId && !recused ? (
                  <Link
                    to="/committees/$forumId/submissions/$submissionId"
                    params={{ forumId: meeting.forumId, submissionId: item.submissionId }}
                    dir="auto"
                    className="w-fit font-medium underline decoration-border-strong underline-offset-4 hover:decoration-foreground"
                  >
                    {title}
                  </Link>
                ) : (
                  <span dir="auto" className="font-medium">
                    {title}
                  </span>
                )}
                <MemoBadges item={item} />
              </span>
              {recused ? (
                <p className="text-sm">{intl.formatMessage(om.builderRecused)}</p>
              ) : (
                <ItemFacts item={item} inWords={phone || !controls} missing={missing} />
              )}
              {warning && !recused ? (
                <p className="flex items-start gap-1.5 text-sm text-status-warn-fg">
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {quorumWords(intl, item.number ?? title, warning)}
                </p>
              ) : null}
            </div>
            {controls && !phone ? (
              <span className="relative z-1 ms-auto flex shrink-0 items-center gap-2.5">
                {isBreak ? null : <PurposeMenu item={item} />}
                {parent ? null : <TimeMenu item={item} />}
              </span>
            ) : null}
            {phone && missing ? (
              <span className="relative z-1 shrink-0">
                <TimeMenu item={item} />
              </span>
            ) : phone && opens ? (
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 rtl:rotate-180" />
            ) : null}
          </div>
          {item.subItems.length ? (
            <SortableList ids={item.subItems.map((s) => s.id)}>
              <ol aria-label={intl.formatMessage(apv.subItemsOf, { title })} className="flex flex-col">
                {item.subItems.map((sub) => (
                  <ItemRow key={sub.id} item={sub} parent={item} />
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
 * reads "Restricted item"; one that is a memo the organiser may not read reads "A memo" (ADR-0086).
 */
function recusedTitle(intl: IntlShape, item: Item): string {
  if (item.memo && !item.title) return intl.formatMessage(im.aMemo)
  return item.recused && !item.title ? intl.formatMessage(om.restrictedItem) : item.title
}

/** What a row's memo is marked with: that it is one, and that it changed or was withdrawn since the agenda went out. */
function MemoBadges({ item }: { item: Item }) {
  const intl = useIntl()
  const memo = item.memo
  if (!memo || !item.title) return null
  return (
    <>
      <Badge tone="muted" icon={FileText}>
        {intl.formatMessage(im.memo)}
      </Badge>
      {memo.state === 'WITHDRAWN' ? (
        <Badge tone="danger">{intl.formatMessage(im.withdrawn)}</Badge>
      ) : memo.changedAt ? (
        <Badge tone="warn">{intl.formatMessage(im.changed)}</Badge>
      ) : null}
    </>
  )
}

/** Between the facts of a row's second line (punctuation, not words: the same in every language). */
const SEPARATOR = ' · '

/**
 * The small line of a row: who presents it and its papers, then a late paper's state; [inWords] puts the purpose and the
 * time first, where the row has no buttons for them (phones, the chair). Who can see it goes on a line of its own.
 */
function ItemFacts({ item, inWords, missing }: { item: Item; inWords: boolean; missing: boolean }) {
  const intl = useIntl()
  const isBreak = item.kind === 'BREAK'
  const facts: string[] = []
  if (inWords) {
    if (item.purpose && !isBreak) facts.push(intl.formatMessage(purposeLabels[item.purpose]))
    if (item.minutes != null && !missing) facts.push(duration(intl.locale, item.minutes))
  } else if (item.presenters.length) {
    facts.push(intl.formatList(item.presenters.map((p) => p.name)))
  }
  if (item.papers.length) facts.push(intl.formatMessage(bmv.paperCount, { count: item.papers.length }))
  // A regular item ("Welcome and apologies") needs none.
  else if (item.kind === 'ITEM' || item.kind === 'SUBMISSION') {
    facts.push(intl.formatMessage(facts.length ? bm.noPapersShort : bm.noPapers))
  }
  const late = [
    item.late !== 'NONE' ? intl.formatMessage(ap[`late${item.late}`]) : undefined,
    item.papers.some((p) => p.late === 'AWAITING_CHAIR') ? intl.formatMessage(ap.paperAwaitingChair) : undefined,
  ].filter((x): x is string => x !== undefined)
  if (!facts.length && !late.length && !item.restrictedTo) return null
  return (
    <div className="flex flex-col gap-0.5 text-meta text-muted-foreground">
      {facts.length || late.length ? (
        <p>
          {[...facts, ...late].map((f, i) => (
            <Fragment key={f}>
              {i > 0 ? SEPARATOR : null}
              <span dir="auto" className={late.includes(f) ? 'font-medium text-status-warn-fg' : undefined}>
                {f}
              </span>
            </Fragment>
          ))}
        </p>
      ) : null}
      {item.restrictedTo ? (
        <p className="flex items-center gap-1.5 text-foreground">
          <Lock aria-hidden="true" className="size-3.5 shrink-0" />
          {intl.formatMessage(item.titleHidden ? bmv.onlySeeHidden : bmv.onlySee, { count: item.restrictedTo.length })}
        </p>
      ) : null}
    </div>
  )
}
