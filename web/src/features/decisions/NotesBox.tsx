import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { getItemNotesOptions, getItemNotesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { saveItemNotes } from '@/api/generated/sdk.gen'
import type { ItemNoteResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { atMost, formatFormError } from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { newIdempotencyKey } from '@/lib/idempotency'
import { dm, dmv } from './messages'

/** How long typing goes on before the notes are saved (design §1.2: every 10 seconds of typing). */
export const AUTOSAVE_MS = 10_000
const MAX_NOTES = 10_000

type Status = 'idle' | 'unsaved' | 'saving' | 'saved' | 'failed' | 'conflict' | 'closed' | 'updated' | 'newer'

/**
 * The secretary's notes on one item (design §1.2, flow AA1): plain text only secretaries read, saved as a new version
 * 10 seconds into typing and when the box is left, only when the text changed, with If-Match on the version read (`"0"`
 * for none). The state is said in words ("Saved at 10:42"), politely. Another secretary's newer version is shown
 * instead of overwriting it. Nothing is shown to someone who may not read the notes (404).
 *
 * Live (E07 T6, design §9 L3): another officer's save reaches the open editor through the `meeting.notes` hint. With no
 * unsaved change here, the newer text replaces it ("Updated by S. Ali just now"); with one, nothing is overwritten and
 * nothing is saved until the secretary chooses: "S. Ali saved newer notes." with Show theirs or Keep mine (which saves
 * this text on top of theirs, with their version as If-Match).
 *
 * No silent limit (owner feedback 2026-12-19): the box takes any length; notes longer than the server's 10,000
 * characters are not sent, and the kit's "At most 10,000 characters." shows under the box (red, `aria-invalid`) from
 * the save that was not made until they are short enough again.
 */
export function NotesBox({
  meetingId,
  itemId,
  timeZone,
  editable,
}: {
  meetingId: string
  itemId: string
  timeZone: string
  editable: boolean
}) {
  const intl = useIntl()
  const id = useId()
  const queryClient = useQueryClient()
  const path = { path: { meetingId, itemId } }
  const notes = useQuery({ ...getItemNotesOptions(path), retry: false })
  const [text, setText] = useState<string>()
  const [status, setStatus] = useState<Status>('idle')
  const [savedAt, setSavedAt] = useState<string>()
  // The kit's length message, once a save was held back for it; checked again on every change after.
  const [tooLong, setTooLong] = useState<string>()
  const saved = useRef<ItemNoteResponse | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef('')
  const inFlight = useRef(false)
  // Another officer's newer version, while this editor has unsaved text: no save until Show theirs or Keep mine.
  const [newer, setNewer] = useState<ItemNoteResponse>()
  const offered = useRef(false)
  const [updatedBy, setUpdatedBy] = useState<string>()

  // The version read first is the one the next save follows (If-Match); later reads come from the saves.
  useEffect(() => {
    if (notes.data && saved.current === undefined) {
      saved.current = notes.data
      latest.current = notes.data.text
    }
  }, [notes.data])

  // A newer version read later (the live hint, a reconnect): taken at once when nothing here is unsaved, else offered.
  // While a save is in flight the check waits; the save's end runs it again on what the cache holds then.
  const consider = (data: ItemNoteResponse | undefined) => {
    const current = saved.current
    if (!data || !current || inFlight.current || data.seq <= current.seq) return
    const name = data.savedBy?.name
    if (latest.current === current.text || latest.current === data.text) {
      saved.current = data
      latest.current = data.text
      setText(data.text)
      setUpdatedBy(name)
      setStatus('updated')
      return
    }
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = undefined
    }
    offered.current = true
    setNewer(data)
    setUpdatedBy(name)
    setStatus('newer')
  }
  const onRead = useEffectEvent((data: ItemNoteResponse | undefined) => {
    consider(data)
  })

  useEffect(() => {
    onRead(notes.data)
  }, [notes.data])

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const save = async () => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = undefined
    }
    const current = saved.current
    const value = latest.current
    const long = formatFormError(intl, atMost(MAX_NOTES)({ value }))
    setTooLong(long)
    if (long || !current || inFlight.current || offered.current || value === current.text) return
    inFlight.current = true
    setStatus('saving')
    try {
      const result = await saveItemNotes({
        ...path,
        body: { text: value },
        headers: { 'Idempotency-Key': newIdempotencyKey(), 'If-Match': `"${String(current.seq)}"` },
        throwOnError: true,
      })
      saved.current = result.data
      // A newer version the hint brought in meanwhile stays in the cache; it is offered below.
      queryClient.setQueryData<ItemNoteResponse>(getItemNotesQueryKey(path), (old) =>
        old && old.seq > result.data.seq ? old : result.data,
      )
      setSavedAt(result.data.savedAt ?? new Date().toISOString())
      setStatus(latest.current === result.data.text ? 'saved' : 'unsaved')
    } catch (problem) {
      if (isProblem(problem) && (problem.status === 412 || problem.status === 428)) {
        // Another officer saved first: nothing typed here is overwritten; their version is offered (Show theirs or
        // Keep mine), as the live hint's is.
        const fresh = await notes.refetch()
        inFlight.current = false
        if (fresh.data && saved.current && fresh.data.seq > saved.current.seq) consider(fresh.data)
        else setStatus('conflict')
      } else if (isProblem(problem) && (problem.status === 409 || problem.status === 403)) {
        setStatus('closed')
      } else {
        setStatus('failed')
      }
    } finally {
      inFlight.current = false
    }
    // A newer version read while the save was in flight was not looked at then.
    consider(queryClient.getQueryData<ItemNoteResponse>(getItemNotesQueryKey(path)))
  }

  const showTheirs = () => {
    if (!newer) return
    offered.current = false
    saved.current = newer
    latest.current = newer.text
    setText(newer.text)
    setNewer(undefined)
    setStatus('updated')
  }

  const keepMine = () => {
    if (!newer) return
    offered.current = false
    saved.current = newer
    setNewer(undefined)
    void save()
  }

  if (notes.isPending || notes.isError) return null
  const value = text ?? notes.data.text
  const closed = status === 'closed' || !editable

  const words: Record<Status, string | undefined> = {
    idle: notes.data.savedAt
      ? intl.formatMessage(dmv.saved, {
          time: intl.formatTime(notes.data.savedAt, { hour: 'numeric', minute: '2-digit', timeZone }),
        })
      : undefined,
    unsaved: intl.formatMessage(dm.notesUnsaved),
    saving: intl.formatMessage(dm.notesSaving),
    saved: savedAt
      ? intl.formatMessage(dmv.saved, {
          time: intl.formatTime(savedAt, { hour: 'numeric', minute: '2-digit', timeZone }),
        })
      : intl.formatMessage(dm.notesSaved),
    failed: intl.formatMessage(dm.notesFailed),
    conflict: intl.formatMessage(dm.notesConflict),
    closed: intl.formatMessage(dm.notesClosed),
    updated: updatedBy ? intl.formatMessage(dmv.updatedBy, { name: updatedBy }) : intl.formatMessage(dm.notesUpdated),
    newer: updatedBy ? intl.formatMessage(dmv.newerBy, { name: updatedBy }) : intl.formatMessage(dm.notesNewer),
  }

  return (
    <div data-slot="field" data-invalid={tooLong ? '' : undefined} className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {intl.formatMessage(dm.notes)}
        </label>
        <span role="status" aria-live="polite" className="inline-flex items-center gap-1 text-sm text-muted-foreground">
          {status === 'saved' || (status === 'idle' && words.idle) ? (
            <Check aria-hidden="true" className="size-4" />
          ) : null}
          {words[status]}
        </span>
      </div>
      {newer ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={showTheirs}>
            {intl.formatMessage(dm.notesShowTheirs)}
          </Button>
          <Button variant="outline" onClick={keepMine}>
            {intl.formatMessage(dm.notesKeepMine)}
          </Button>
        </div>
      ) : null}
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {intl.formatMessage(editable ? dm.notesHint : dm.notesClosed)}
      </p>
      <Textarea
        id={id}
        dir="auto"
        rows={4}
        readOnly={closed}
        aria-describedby={[`${id}-hint`, tooLong ? `${id}-error` : undefined].filter(Boolean).join(' ')}
        aria-invalid={tooLong ? true : undefined}
        className="field-sizing-content min-h-24 touch:text-base"
        value={value}
        onChange={(e) => {
          setText(e.target.value)
          latest.current = e.target.value
          if (tooLong) setTooLong(formatFormError(intl, atMost(MAX_NOTES)({ value: e.target.value })))
          // While another officer's newer version waits for a choice, nothing is saved.
          if (offered.current) return
          setStatus('unsaved')
          timer.current ??= setTimeout(() => {
            timer.current = undefined
            void save()
          }, AUTOSAVE_MS)
        }}
        onBlur={() => void save()}
      />
      <FieldError id={`${id}-error`}>{tooLong}</FieldError>
    </div>
  )
}
