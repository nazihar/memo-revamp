import { FileText, Plus, Repeat, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { AgendaItemRequest } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { FormRefusal } from '@/components/ui/form'
import { useFoundMemos } from '@/features/memo/find/use-found-memos'
import { referenceOf } from '@/features/memo/memo-fields'
import { statusLabels } from '@/features/memo/memo-messages'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { bm, bmr, bmv } from './builder-messages'
import { allItems, type Section } from './draft'
import { addedItem, addItem } from './edits'
import { usePlacing, useWaitingPapers, useWhere } from './hooks'
import { bo, bov } from './open-messages'
import { ap, STANDING_KINDS, standingLabels } from './messages'
import { matches } from './suggest'
import { Matched, SuggestInput, type Suggestion } from './SuggestInput'
import { useAgenda } from './useAgenda'
import { useBuilder } from './useBuilder'

/** The longest title an item takes (the server's `AgendaLimits`). */
const MAX_TITLE = 300

/** How many memos the words found are offered at once. */
const MAX_MEMOS = 5
/** From how many characters memos are looked for; before that the list would only be those opened last. */
const MEMO_WORDS = 2

/** A withdrawn memo cannot go on an agenda. */
const TAKEN_BACK = new Set(['WITHDRAWN', 'DISCARDED', 'CANCELLED'])

/** The words between <b> and </b> in bold. */
const bold = (chunks: ReactNode[]) => <strong className="font-semibold">{chunks}</strong>

/** What the section keeps of its box while it is closed: whether it is open, and the title not added yet. */
export interface AddingState {
  open: boolean
  text: string
}

/**
 * Adding an item inside a section (feature updates, item 30; the owner's firm requirement that it is easy): a box for
 * the title at the end of the section, and nothing else to fill in. Enter or Add puts the item on the agenda, with the
 * section's usual purpose, and the box stays, empty and with the focus, for the next one. Under it, a paper waiting for a
 * meeting or a regular item not on the agenda yet can be picked instead; without a committee, a memo the organiser reads
 * (ADR-0086, memo board 4). Escape or the cross closes it; an empty section
 * has the box from the start.
 */
export function AddItemBox({
  section,
  adding,
  onChange,
}: {
  section: Section
  adding: AddingState
  onChange: (next: (state: AddingState) => AddingState) => void
}) {
  const intl = useIntl()
  const phone = usePhone()
  const { meeting, draft, change, announce } = useAgenda()
  const { setFresh, setUnsaved } = useBuilder()
  const where = useWhere()
  const input = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const [refusal, setRefusal] = useState<string>()
  const [tooLong, setTooLong] = useState(false)
  const empty = section.items.length === 0
  const { open, text } = adding
  const title = text.trim()

  const setText = (next: string) => {
    onChange((state) => ({ ...state, text: next }))
  }
  // The box stays open and keeps the focus for the next item, also in a section that was empty.
  const next = () => {
    onChange(() => ({ open: true, text: '' }))
    setTooLong(false)
    setRefusal(undefined)
    input.current?.focus()
  }
  const placing = usePlacing({
    onAdded: (item) => {
      setFresh(item.id)
      next()
    },
  })
  const waiting = useWaitingPapers()
  const finds = !meeting.forumId && (open || empty) && title.length >= MEMO_WORDS
  const there = allItems(draft).flatMap((i) => (i.memoId ? [i.memoId] : []))
  const memos = useFoundMemos(title, { exclude: there, enabled: finds })

  const unsaved = `add-${section.id}`
  useEffect(() => {
    setUnsaved(unsaved, open && title !== '')
    return () => {
      setUnsaved(unsaved, false)
    }
  }, [setUnsaved, unsaved, open, title])
  // Opened by its button: the focus goes to the box. An empty section's box is there from the start and takes none.
  const opened = useRef(open)
  useEffect(() => {
    if (open && !opened.current) input.current?.focus()
    opened.current = open
  }, [open])

  const add = async (body: Pick<AgendaItemRequest, 'kind' | 'standingKind' | 'memoId'>, name: string) => {
    next()
    const [call, options] = addItem(
      meeting.id,
      // A memo brings its own name.
      { ...body, ...(body.memoId ? {} : { title: name }), sectionId: section.id },
      intl.formatMessage(bmv.undoAdded, { title: name }),
    )
    let before = draft
    const out = await change((headers, now) => {
      before = now
      return call(headers, now)
    }, options)
    if (!out.draft) {
      // What was typed comes back, unless the next title is already being typed.
      if (body.kind === 'ITEM' && !body.memoId)
        onChange((state) => (state.text === '' ? { open: true, text: name } : state))
      setRefusal(out.refusal)
      announce(out.refusal)
      return
    }
    const item = addedItem(before, out.draft)
    if (!item) return
    setFresh(item.id)
    announce(where(out.draft, item.id, true))
  }
  const addTyped = () => {
    // An empty title does nothing: the box simply keeps the focus.
    if (!title) {
      input.current?.focus()
      return
    }
    if (title.length > MAX_TITLE) {
      setTooLong(true)
      input.current?.focus()
      return
    }
    void add({ kind: 'ITEM' }, title)
  }
  const close = () => {
    onChange((state) => ({ ...state, open: false }))
    setRefusal(undefined)
    setTooLong(false)
    window.setTimeout(() => document.getElementById(addButtonId(section.id))?.focus(), 0)
  }

  const used = new Set(allItems(draft).map((i) => i.standingKind))
  const suggestions: Suggestion[] = [
    ...(title
      ? [
          {
            key: 'new',
            name: title,
            label: intl.formatMessage(bmr.addAsNew, { title, b: bold }),
            icon: <Plus aria-hidden="true" />,
            onPick: addTyped,
          },
        ]
      : []),
    ...(waiting.data ?? [])
      .filter((s) => matches(`${s.memo?.reference ?? ''} ${s.memo?.subject ?? ''}`, text))
      .map((s) => ({
        key: s.id,
        name: s.memo?.subject ?? '',
        label: <Matched text={s.memo?.subject ?? s.id} typed={text} />,
        detail: s.memo?.reference
          ? intl.formatMessage(bmv.waitingPaper, { reference: s.memo.reference })
          : intl.formatMessage(bm.waitingPaper),
        icon: <FileText aria-hidden="true" />,
        onPick: () => {
          placing.ask(s, { sectionId: section.id, position: null })
        },
      })),
    ...(finds && memos.data?.words ? memos.data.memos : [])
      .filter((m) => !TAKEN_BACK.has(m.status))
      .slice(0, MAX_MEMOS)
      .map((m) => ({
        key: m.memoId,
        name: m.subject,
        label: <Matched text={m.subject} typed={text} />,
        detail: intl.formatMessage(bov.memoFound, {
          number: referenceOf(intl, m.number),
          status:
            m.status in statusLabels ? intl.formatMessage(statusLabels[m.status as keyof typeof statusLabels]) : '',
        }),
        icon: <FileText aria-hidden="true" />,
        onPick: () => void add({ kind: 'ITEM', memoId: m.memoId }, m.subject),
      })),
    // A committee's regular items; a meeting without one has none.
    ...STANDING_KINDS.filter(
      (k) => meeting.forumId && !used.has(k) && matches(intl.formatMessage(standingLabels[k]), text),
    ).map((k) => {
      const name = intl.formatMessage(standingLabels[k])
      return {
        key: k,
        name,
        label: <Matched text={name} typed={text} />,
        detail: intl.formatMessage(bm.regularItem),
        icon: <Repeat aria-hidden="true" />,
        onPick: () => void add({ kind: 'STANDING', standingKind: k }, name),
      }
    }),
  ]

  if (!open && !empty) {
    return (
      <div className="border-t px-3 py-2.5 sm:px-4">
        <Button
          id={addButtonId(section.id)}
          variant="outline"
          className="max-sm:w-full"
          aria-label={intl.formatMessage(bmv.addTo, { section: section.title })}
          onClick={() => {
            onChange((state) => ({ ...state, open: true }))
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(ap.addItem)}
        </Button>
      </div>
    )
  }

  const problem = tooLong ? intl.formatMessage(bmv.tooLong, { max: MAX_TITLE }) : undefined
  const addNow = (
    <Button className={phone ? 'flex-1' : undefined} onClick={addTyped}>
      {intl.formatMessage(bm.add)}
    </Button>
  )
  return (
    <div className={cn('flex flex-col gap-2 px-3 py-2.5 sm:px-4', !empty && 'border-t')}>
      <div className="flex items-start gap-2">
        <SuggestInput
          ref={input}
          boxClassName="flex-1"
          label={intl.formatMessage(bmv.titleIn, { section: section.title })}
          placeholder={intl.formatMessage(meeting.forumId ? (empty ? bm.addFirst : bm.addTitle) : bo.titleOrMemo)}
          {...(problem
            ? { control: { id: `${errorId}-field`, 'aria-invalid': true, 'aria-describedby': errorId } }
            : {})}
          value={text}
          onValueChange={(value) => {
            setText(value)
            if (value.trim().length <= MAX_TITLE) setTooLong(false)
          }}
          suggestions={suggestions}
          {...(title ? {} : { heading: intl.formatMessage(bm.orPick) })}
          markFirst
          inFlow={phone}
          onEnter={addTyped}
          {...(empty && !open ? {} : { onEscape: close })}
        />
        {phone ? null : addNow}
        {phone || empty ? null : (
          <Button variant="ghost" size="icon" aria-label={intl.formatMessage(bm.closeBox)} onClick={close}>
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <FieldError id={errorId}>{problem}</FieldError>
      {phone ? (
        <div className="flex gap-2">
          {addNow}
          {empty ? null : (
            <Button variant="outline" onClick={close}>
              {intl.formatMessage(bm.done)}
            </Button>
          )}
        </div>
      ) : null}
      {meeting.status === 'IN_PROGRESS' ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ap.tabledHint)}</p>
      ) : null}
      <FormRefusal sentences={refusal ? [refusal] : placing.refusal ? [placing.refusal] : []} />
      {placing.dialog}
    </div>
  )
}

/** The id of a section's Add item button, where focus goes back when its box closes. */
function addButtonId(sectionId: string): string {
  return `agenda-add-${sectionId}`
}
