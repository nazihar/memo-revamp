import { Link } from '@tanstack/react-router'
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, Info, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { removeAgendaItem } from '@/api/generated/sdk.gen'
import type { AgendaItemChangeRequest, AgendaMoveRequest } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { AlertDialog, Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { im } from '../memo/messages'
import { Notice } from '../memo/Notice'
import { bm, bmr, bmv } from './builder-messages'
import { allItems, locate, moveBody, type Item, type MoveCommand } from './draft'
import { addItem, editItem } from './edits'
import { focusWhenGone, neighbours } from './focus'
import { useWhere } from './hooks'
import { AccessForm } from './ItemAccess'
import { MemoOfItem, MemoPapers } from './ItemMemo'
import { PapersTab } from './ItemPapers'
import { ap, apv } from './messages'
import { MoveDialog } from './MoveDialog'
import { bo } from './open-messages'
import { AudienceField, DirectoryField, type Named } from './PeopleField'
import { PurposeMenu, TimeMenu } from './RowControls'
import { PANEL_HEADING } from './row-ids'
import { SavedField } from './SavedField'
import { SaveLine, UndoButton } from './SaveLine'
import { menuId, useAgenda, type Outcome } from './useAgenda'
import { useBuilder } from './useBuilder'

/** Between an item's number and its title, for screen readers (punctuation: the same in every language). */
const COLON = ': '

type Move = (body: AgendaMoveRequest) => void

/**
 * The open item (feature updates, item 30): beside the agenda where there is room ([inline]), in a side sheet on a
 * narrower window, and over the whole screen on a phone. What is changed in it saves by itself.
 */
export function ItemPanel({
  itemId,
  inline,
  question,
  onMove,
  onClose: close,
}: {
  itemId: string
  inline: boolean
  /** "Close without saving?", asked when a text in it cannot be saved. */
  question: ReactNode
  onMove: Move
  onClose: () => void
}) {
  const intl = useIntl()
  const phone = usePhone()
  const { draft } = useAgenda()
  const at = locate(draft, itemId)
  const item = at?.siblings[at.index]
  useEffect(() => {
    if (inline) document.getElementById(PANEL_HEADING)?.focus()
  }, [inline, itemId])
  if (!item) return null
  const name =
    item.kind === 'BREAK'
      ? intl.formatMessage(bm.break)
      : item.number
        ? intl.formatMessage(bmv.itemNumber, { number: item.number })
        : intl.formatMessage(bm.item)
  const body = <PanelBody key={item.id} item={item} onMove={onMove} onRemoved={close} />

  if (inline) {
    return (
      <section
        aria-labelledby={PANEL_HEADING}
        className="flex flex-col gap-4 rounded-lg border bg-card p-4"
        onKeyDown={(e) => {
          // Menus, lists and dialogs opened from it take their own Escape first.
          if (e.key === 'Escape' && !e.defaultPrevented && e.currentTarget.contains(e.target as Node)) close()
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={PANEL_HEADING} tabIndex={-1} className="me-auto text-base font-semibold outline-none">
            {name}
            <span className="sr-only">
              {COLON}
              {item.title}
            </span>
          </h2>
          <MoveButtons item={item} onMove={onMove} />
          <Button variant="ghost" size="icon" aria-label={intl.formatMessage(bm.closeItem)} onClick={close}>
            <X aria-hidden="true" />
          </Button>
        </div>
        {body}
        {question}
      </section>
    )
  }
  const title = (
    <>
      {name}
      <span className="sr-only">
        {COLON}
        {item.title}
      </span>
    </>
  )
  const content = (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2 max-sm:*:flex-1">
        <MoveButtons item={item} onMove={onMove} />
      </div>
      {body}
      {question}
    </div>
  )
  const change = (open: boolean) => {
    if (!open) close()
  }
  if (phone) {
    return (
      <Dialog
        open
        onOpenChange={change}
        title={title}
        size="full"
        bar={{
          start: (
            <Button variant="ghost" size="icon" aria-label={intl.formatMessage(bm.back)} onClick={close}>
              <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          ),
          end: (
            <>
              <SaveLine short />
              <UndoButton />
            </>
          ),
        }}
      >
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {content}
        </div>
      </Dialog>
    )
  }
  return (
    <Dialog open onOpenChange={change} title={title} side="end">
      <div className="mb-4 flex items-center justify-end gap-3">
        <SaveLine />
        <UndoButton />
      </div>
      {content}
    </Dialog>
  )
}

/** Move up and Move down, for moving without dragging; the item stays open. */
function MoveButtons({ item, onMove }: { item: Item; onMove: Move }) {
  const intl = useIntl()
  const { draft, editable } = useAgenda()
  if (!editable) return null
  const button = (command: MoveCommand, words: string, icon: ReactNode) => {
    const body = moveBody(draft, item.id, command)
    return (
      <Button
        variant="outline"
        // Still focusable at the edge: the button just pressed must not drop the focus.
        aria-disabled={body ? undefined : true}
        className={cn(!body && 'cursor-default opacity-60 hover:bg-card')}
        onClick={() => {
          if (body) onMove(body)
        }}
      >
        {icon}
        {words}
      </Button>
    )
  }
  return (
    <>
      {button('up', intl.formatMessage(ap.moveUp), <ArrowUp aria-hidden="true" />)}
      {button('down', intl.formatMessage(ap.moveDown), <ArrowDown aria-hidden="true" />)}
    </>
  )
}

/** The refusal of a field that saves by itself: the server's words for it. */
const refusalOf = (out: Outcome): string | undefined =>
  out.draft ? undefined : (Object.values(out.fields)[0] ?? out.refusal)

/** Saves some of the item's fields, with Undo; [key] makes one stay in a field one step. */
function useSaveFields(item: Item) {
  const intl = useIntl()
  const { meeting, change } = useAgenda()
  return async (overrides: Partial<AgendaItemChangeRequest>, key?: string) => {
    const label = intl.formatMessage(bmv.undoChanged, { title: item.title })
    return refusalOf(await change(...editItem(meeting.id, item.id, overrides, label, key)))
  }
}

function PanelBody({ item, onMove, onRemoved }: { item: Item; onMove: Move; onRemoved: () => void }) {
  const intl = useIntl()
  const phone = usePhone()
  const { draft, meeting, editable } = useAgenda()
  const save = useSaveFields(item)
  const [dialog, setDialog] = useState<'move' | 'remove'>()
  const at = locate(draft, item.id)
  const isBreak = item.kind === 'BREAK'
  const isSub = Boolean(at?.parent)
  const open = !meeting.forumId
  const page =
    item.submissionId && meeting.forumId ? (
      <Link
        to="/committees/$forumId/submissions/$submissionId"
        params={{ forumId: meeting.forumId, submissionId: item.submissionId }}
        className="inline-flex min-h-6 w-fit items-center text-sm underline underline-offset-4 touch:min-h-11"
      >
        {intl.formatMessage(bm.openPaper)}
      </Link>
    ) : null
  const closeDialog = () => {
    setDialog(undefined)
  }

  // Once the meeting has started only items and papers are added: the title and the papers.
  if (item.memo) {
    // A memo is picked, not typed: it has its own name, and its papers are its own (memo boards 3 and 4, ADR-0086).
    const mine = Boolean(item.title)
    return (
      <>
        <MemoOfItem item={item} />
        {mine && item.memo.state !== 'WITHDRAWN' ? (
          <>
            {phone && editable ? <PurposeAndTime item={item} isSub={isSub} /> : null}
            <MemoPapers item={item} />
            {editable ? <PeopleOfItem item={item} field="presenters" /> : null}
            <Notice look="info" icon={Info}>
              {intl.formatMessage(im.approvals)}
            </Notice>
          </>
        ) : null}
        {editable ? <Foot isSub={isSub} movable={draft.sections.length > 1} setDialog={setDialog} /> : null}
        {dialog === 'move' ? <MoveDialog item={item} onMove={onMove} onClose={closeDialog} /> : null}
        {dialog === 'remove' ? <RemoveDialog item={item} onRemoved={onRemoved} onClose={closeDialog} /> : null}
      </>
    )
  }
  if (!editable) {
    return (
      <>
        <p dir="auto" className="font-medium">
          {item.title}
        </p>
        {page}
        <PapersTab item={item} panel />
      </>
    )
  }
  return (
    <>
      <div className="flex flex-col gap-1">
        <SavedField
          label={intl.formatMessage(bm.title)}
          value={item.title}
          required
          max={300}
          onSave={(title, visit) => save({ title }, visit)}
        />
        {page}
      </div>
      {phone ? <PurposeAndTime item={item} isSub={isSub} /> : null}
      {isBreak ? null : open ? (
        // Without a committee: what to talk about, who presents it and its papers (memo-meeting board 3).
        <>
          <SavedField
            label={intl.formatMessage(bo.talkAbout)}
            value={item.description ?? ''}
            max={2000}
            rows={2}
            onSave={(text, visit) => save({ description: text || null }, visit)}
          />
          <PeopleOfItem item={item} field="presenters" />
          <PapersTab item={item} panel />
        </>
      ) : (
        <>
          <SavedField
            label={intl.formatMessage(bm.asked)}
            value={item.resolutionSought ?? ''}
            max={2000}
            rows={2}
            onSave={(text, visit) => save({ resolutionSought: text || null }, visit)}
          />
          <PeopleOfItem item={item} field="presenters" />
          <PapersTab item={item} panel />
          <Fold title={intl.formatMessage(isSub ? bm.moreSub : bm.more)}>
            <SavedField
              label={intl.formatMessage(bm.note)}
              value={item.description ?? ''}
              max={2000}
              rows={2}
              onSave={(text, visit) => save({ description: text || null }, visit)}
            />
            <PeopleOfItem item={item} field="attendees" />
            <SubItems item={item} onMove={onMove} />
          </Fold>
          <Access item={item} />
        </>
      )}
      <Foot isSub={isSub} movable={!open || draft.sections.length > 1} setDialog={setDialog} />
      {dialog === 'move' ? <MoveDialog item={item} onMove={onMove} onClose={closeDialog} /> : null}
      {dialog === 'remove' ? <RemoveDialog item={item} onRemoved={onRemoved} onClose={closeDialog} /> : null}
    </>
  )
}

/** What the row has its own buttons for on wider screens. */
function PurposeAndTime({ item, isSub }: { item: Item; isSub: boolean }) {
  const intl = useIntl()
  return (
    <div className="grid grid-cols-2 gap-3">
      {item.kind === 'BREAK' ? null : (
        <Labelled label={intl.formatMessage(ap.purpose)}>
          <PurposeMenu item={item} wide />
        </Labelled>
      )}
      {isSub ? null : (
        <Labelled label={intl.formatMessage(bm.time)}>
          <TimeMenu item={item} wide />
        </Labelled>
      )}
    </div>
  )
}

/** The panel's foot: another place ([movable]), and Remove. */
function Foot({
  isSub,
  movable,
  setDialog,
}: {
  isSub: boolean
  movable: boolean
  setDialog: (dialog: 'move' | 'remove') => void
}) {
  const intl = useIntl()
  return (
    <div className="flex flex-wrap justify-between gap-2">
      {movable ? (
        <Button
          variant="outline"
          onClick={() => {
            setDialog('move')
          }}
        >
          {intl.formatMessage(isSub ? bm.movePlace : bm.moveSection)}
        </Button>
      ) : null}
      <Button
        variant="reject"
        className="ms-auto"
        onClick={() => {
          setDialog('remove')
        }}
      >
        {intl.formatMessage(bm.remove)}
      </Button>
    </div>
  )
}

/** A visible name over a control that carries its own. */
function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span aria-hidden="true" className="text-sm font-medium">
        {label}
      </span>
      {children}
    </div>
  )
}

/** A part of the item that is opened when it is needed. */
function Fold({ id, title, children }: { id?: string; title: ReactNode; children: ReactNode }) {
  return (
    <details className="group/fold rounded-md border">
      <summary
        id={id}
        className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-md px-3 py-1.5 text-sm hover:bg-hover touch:min-h-11 [&::-webkit-details-marker]:hidden"
      >
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open/fold:rotate-180" />
      </summary>
      <div className="flex flex-col gap-4 border-t p-3">{children}</div>
    </details>
  )
}

/**
 * Who presents the item, or who else attends for it. Presenters from the organisation are in attendance too, so the
 * attendance is sent with either change, built from both.
 */
function PeopleOfItem({ item, field }: { item: Item; field: 'presenters' | 'attendees' }) {
  const intl = useIntl()
  const { meeting, audience } = useAgenda()
  const save = useSaveFields(item)
  const [error, setError] = useState<string>()
  const presenting = item.presenters.flatMap((p) => (p.userId ? [p.userId] : []))
  const others = item.attendees.filter((a) => !presenting.includes(a.id))
  const set = async (overrides: Partial<AgendaItemChangeRequest>) => {
    setError(await save(overrides))
  }
  if (field === 'presenters') {
    const presenters = {
      label: intl.formatMessage(bm.presents),
      max: 5,
      error,
      people: item.presenters.map((p) => ({
        key: p.userId ?? `name-${p.name}`,
        name: p.name,
        ...(p.userId ? { userId: p.userId } : {}),
      })),
      onChange: (next: Named[]) =>
        void set({
          presenters: next.map((p) => (p.userId ? { userId: p.userId } : { name: p.name })),
          attendees: [...others.map((a) => a.id), ...next.flatMap((p) => (p.userId ? [p.userId] : []))],
        }),
    }
    // Without a committee somebody at the meeting: presenting would otherwise let in someone not invited.
    return meeting.forumId ? (
      <DirectoryField typed placeholder={intl.formatMessage(bm.searchOrType)} {...presenters} />
    ) : (
      <AudienceField audience={audience} placeholder={intl.formatMessage(bo.addSomeone)} {...presenters} />
    )
  }
  return (
    <DirectoryField
      label={intl.formatMessage(bm.attendees)}
      hint={intl.formatMessage(bm.attendeesHint)}
      placeholder={intl.formatMessage(ap.searchPeople)}
      error={error}
      people={others.map((a): Named => ({ key: a.id, userId: a.id, name: a.name }))}
      onChange={(next) =>
        void set({ attendees: [...next.flatMap((p) => (p.userId ? [p.userId] : [])), ...presenting] })
      }
    />
  )
}

/** An item's sub-items: open one, add one; or this item as a sub-item of the one above, or an item again. */
function SubItems({ item, onMove }: { item: Item; onMove: Move }) {
  const intl = useIntl()
  const { draft, meeting, change, announce, openSheet } = useAgenda()
  const { setUnsaved } = useBuilder()
  const where = useWhere()
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  const at = locate(draft, item.id)
  const indent = moveBody(draft, item.id, 'indent')
  const above = at?.siblings[at.index - 1]
  const title = text.trim()
  const key = `sub-${item.id}`
  useEffect(() => {
    setUnsaved(key, title !== '', true)
    return () => {
      setUnsaved(key, false)
    }
  }, [setUnsaved, key, title])
  if (at?.parent) {
    const outdent = moveBody(draft, item.id, 'outdent')
    return (
      <Button
        variant="outline"
        className="self-start"
        onClick={() => {
          if (outdent) onMove(outdent)
        }}
      >
        {intl.formatMessage(bm.outdent)}
      </Button>
    )
  }
  const add = async () => {
    if (!title) return
    if (title.length > 300) {
      setError(intl.formatMessage(bmv.tooLong, { max: 300 }))
      return
    }
    setText('')
    setError(undefined)
    const label = intl.formatMessage(bmv.undoAdded, { title })
    const out = await change(...addItem(meeting.id, { kind: 'ITEM', title, parentId: item.id }, label))
    if (!out.draft) {
      setText(title)
      setError(out.refusal)
      return
    }
    const added = allItems(out.draft)
      .find((i) => i.id === item.id)
      ?.subItems.at(-1)
    if (added) announce(where(out.draft, added.id, true))
  }
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{intl.formatMessage(bm.subItems)}</h3>
      {item.subItems.length ? (
        <ul className="flex flex-col gap-1">
          {item.subItems.map((sub) => (
            <li key={sub.id}>
              <Button
                variant="outline"
                className="h-auto w-full justify-start py-1.5 text-start whitespace-normal"
                onClick={() => {
                  openSheet(sub.id)
                }}
              >
                <span className="tabular-nums">{sub.number}</span>
                <span dir="auto">{sub.title}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <Input
          dir="auto"
          aria-label={intl.formatMessage(bmv.subItemAdd, { title: item.title })}
          aria-invalid={error ? true : undefined}
          placeholder={intl.formatMessage(bm.newSubItem)}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setError(undefined)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            void add()
          }}
        />
        <Button variant="outline" onClick={() => void add()}>
          {intl.formatMessage(bm.add)}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
      {indent && above ? (
        <Button
          variant="outline"
          className="h-auto self-start py-1.5 text-start whitespace-normal"
          onClick={() => {
            onMove(indent)
          }}
        >
          {intl.formatMessage(bmv.indent, { title: above.title })}
        </Button>
      ) : null}
    </div>
  )
}

/** Who can see the item: the one part with a Save button, so nobody is shown an item by accident. */
function Access({ item }: { item: Item }) {
  const intl = useIntl()
  const { setUnsaved } = useBuilder()
  // A saved change starts the form again from what is stored, and folds it.
  const stored = JSON.stringify([item.restrictedTo?.map((p) => p.id), item.titleHidden, item.classificationId])
  const [round, setRound] = useState(0)
  const key = `access-${item.id}`
  useEffect(
    () => () => {
      setUnsaved(key, false)
    },
    [setUnsaved, key],
  )
  const who = item.restrictedTo
    ? intl.formatMessage(bmv.onlyThese, { count: item.restrictedTo.length })
    : intl.formatMessage(bm.everyone)
  // The fold is drawn again closed; the focus goes back to its heading.
  const fold = () => {
    setRound((n) => n + 1)
    window.setTimeout(() => document.getElementById(key)?.focus(), 0)
  }
  return (
    <Fold
      key={`${stored}-${String(round)}`}
      id={key}
      title={
        <>
          {intl.formatMessage(bmr.whoCanSeeIs, {
            who,
            b: (words) => <strong className="font-semibold">{words}</strong>,
          })}
        </>
      }
    >
      <AccessForm
        item={item}
        onDirty={(dirty) => {
          setUnsaved(key, dirty, true)
        }}
        onSaved={fold}
        onCancel={fold}
      />
    </Fold>
  )
}

function RemoveDialog({ item, onRemoved, onClose }: { item: Item; onRemoved: () => void; onClose: () => void }) {
  const intl = useIntl()
  const { meeting, draft, change, announce } = useAgenda()
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(apv.removeTitle, { title: item.title || intl.formatMessage(im.aMemo) })}
      description={intl.formatMessage(
        item.kind === 'SUBMISSION' ? ap.removeSubmission : item.subItems.length ? ap.removeWithSubItems : ap.removeText,
      )}
      confirmLabel={intl.formatMessage(ap.removeConfirm)}
      cancelLabel={intl.formatMessage(ap.keep)}
      destructive
      onConfirm={() => {
        // The item goes with its row: focus moves to the next one (its first sub-item, which takes its place, when it
        // has some), else the one before, else the page.
        const next = neighbours(
          allItems(draft).map((i) => i.id),
          item.id,
        ).map(menuId)
        void change((headers) =>
          removeAgendaItem({ path: { meetingId: meeting.id, itemId: item.id }, headers, throwOnError: true }),
        ).then((out) => {
          announce(out.draft ? intl.formatMessage(apv.removed, { title: item.title }) : out.refusal)
          if (!out.draft) return
          onRemoved()
          focusWhenGone(menuId(item.id), next, 'main')
        })
      }}
    />
  )
}
