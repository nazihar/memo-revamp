import { useSelector } from '@tanstack/react-form'
import { useRef } from 'react'
import { useIntl } from 'react-intl'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { Checkbox } from '@/components/ui/checkbox'
import { useAppForm, type AppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NoteField, RadioField } from '@/features/meetings/declarations/fields'
import { instantOf, joinLocal, splitLocal } from '@/features/meetings/time'
import { am, amv } from './messages'
import type { Entry } from './writes'
import {
  attendanceRefusal,
  eventWords,
  itemTitle,
  localTime,
  modesFor,
  type AgendaItem,
  type AttendanceEvent,
  type Kind,
  type Mode,
  type Person,
} from './words'

/** The longest reason the server takes for a correction or a void (design E05 §1.6). */
const MAX_REASON = 500

/** The kinds that take a time and an item. */
const TIMED: Kind[] = ['ARRIVED', 'LEFT', 'MODE_CHANGED', 'STEPPED_OUT', 'STEPPED_BACK']

/** What a correction can record as the right entry. */
const RIGHT_KINDS: Kind[] = ['ARRIVED', 'LEFT', 'APOLOGIES', 'ABSENT']

const KIND_LABEL = {
  ARRIVED: am.kindArrived,
  LEFT: am.kindLeft,
  APOLOGIES: am.kindApologies,
  ABSENT: am.kindAbsent,
  MODE_CHANGED: am.kindModeChanged,
  STEPPED_OUT: am.kindSteppedOut,
  STEPPED_BACK: am.kindSteppedBack,
  VOIDED: am.eventVoided,
} as const

const MODE_LABEL = { IN_PERSON: am.modeInPersonChoice, REMOTE: am.modeOnlineChoice } as const

export interface Draft {
  kind: Kind
  mode: Mode | undefined
  /** "10:20" on the meeting's clock. */
  time: string
  /** '' : the item in progress at that time (the server's default). */
  itemId: string
}

/** The entry as the server takes it, at [draft]'s time on the meeting's date and clock. */
function entryOf(m: MeetingResponse, draft: Draft): Entry | undefined {
  const timed = TIMED.includes(draft.kind)
  const at = timed ? instantOf(joinLocal(splitLocal(m.localStartsAt).date, draft.time), m.timeZone) : undefined
  if (timed && !at) return undefined
  return {
    kind: draft.kind,
    ...(draft.kind === 'ARRIVED' || draft.kind === 'MODE_CHANGED' ? { mode: draft.mode } : {}),
    ...(at ? { at } : {}),
    ...(timed && draft.itemId ? { itemId: draft.itemId } : {}),
  }
}

/** Now on the meeting's clock, or its start once it is over (a correction is mostly about the meeting's hours). */
function defaultTime(m: MeetingResponse): string {
  return m.status === 'IN_PROGRESS' ? localTime(Date.now(), m.timeZone) : splitLocal(m.localStartsAt).time
}

/** The values of both dialogs (the kit's form, redesign E02 T6c): the entry, and for a correction which one is wrong. */
interface EntryValues {
  kind: Kind
  mode: Mode | ''
  time: string
  itemId: string
  reason: string
  /** CorrectDialog: the wrong entry, and whether to record the right one now. */
  eventId: string
  again: boolean
}

const draftOf = (v: Pick<EntryValues, 'kind' | 'mode' | 'time' | 'itemId'>): Draft => ({
  kind: v.kind,
  mode: v.mode || undefined,
  time: v.time,
  itemId: v.itemId,
})

/** The kind, the way of attending, the time and the item of one entry. */
function EntryFields({
  meeting: m,
  kinds,
  items,
  form,
}: {
  meeting: MeetingResponse
  kinds: Kind[]
  items: readonly AgendaItem[]
  form: AppForm<EntryValues>
}) {
  const intl = useIntl()
  const kind = useSelector(form.store, (s) => s.values.kind)
  const withMode = kind === 'ARRIVED' || kind === 'MODE_CHANGED'
  const modes = modesFor(m.mode)
  return (
    <>
      {kinds.length > 1 ? (
        <form.AppField name="kind">
          {() => (
            <RadioField
              legend={intl.formatMessage(am.entryKind)}
              name="entry-kind"
              options={kinds.map((k) => ({ value: k, label: intl.formatMessage(KIND_LABEL[k]) }))}
            />
          )}
        </form.AppField>
      ) : null}
      {withMode ? (
        <form.AppField name="mode">
          {() => (
            <RadioField
              legend={intl.formatMessage(am.entryMode)}
              name="entry-mode"
              options={modes.map((mode) => ({ value: mode, label: intl.formatMessage(MODE_LABEL[mode]) }))}
            />
          )}
        </form.AppField>
      ) : null}
      {TIMED.includes(kind) ? (
        <>
          <form.AppField
            name="time"
            validators={{
              onDynamic: ({ value, fieldApi }) =>
                entryOf(m, draftOf({ ...fieldApi.form.state.values, time: value }))
                  ? undefined
                  : intl.formatMessage(am.entryTimeRequired),
            }}
          >
            {(field) => (
              // The kit has no time field yet: the native one, in the kit's Field (T7).
              <field.CustomField label={intl.formatMessage(am.entryTime)} hint={intl.formatMessage(am.entryTimeHint)}>
                {(p) => (
                  <Input
                    {...p}
                    type="time"
                    className="w-40"
                    value={field.state.value}
                    onBlur={() => {
                      field.handleBlur()
                    }}
                    onChange={(e) => {
                      field.handleChange(e.target.value)
                    }}
                  />
                )}
              </field.CustomField>
            )}
          </form.AppField>
          {items.length ? (
            <form.AppField name="itemId">
              {(field) => (
                // The agenda's items, a list that can be long: a Combobox (redesign E02 T6c). None chosen is the item
                // in progress at that time (the server's default), shown as the placeholder; Clear goes back to it.
                <field.ComboboxField
                  label={intl.formatMessage(am.entryItem)}
                  options={items.map((i) => ({ value: i.id, label: itemTitle(intl, i) }))}
                  placeholder={intl.formatMessage(am.entryItemThen)}
                  searchLabel={intl.formatMessage(am.searchItems)}
                  emptyText={intl.formatMessage(am.noItemsFound)}
                  clearable
                />
              )}
            </form.AppField>
          ) : null}
        </>
      ) : null}
    </>
  )
}

/** The reason: required with [required], at most 500 characters. */
function reasonCheck(intl: ReturnType<typeof useIntl>, required: () => boolean) {
  return ({ value }: { value: string }) =>
    required() && !value.trim()
      ? intl.formatMessage(am.REASON_REQUIRED)
      : value.trim().length > MAX_REASON
        ? intl.formatMessage(am.LENGTH)
        : undefined
}

/**
 * An entry at another time (flow X1's "at another time…"), or, once the meeting is held, a correction with its reason
 * (flow X2): the arrival, departure, apologies or absence missed in the room.
 */
export function EntryDialog({
  meeting: m,
  person,
  kinds,
  items,
  correcting,
  record,
  onDone,
  onClose,
}: {
  meeting: MeetingResponse
  person: Person
  kinds: Kind[]
  items: readonly AgendaItem[]
  correcting: boolean
  record: (person: Person, entry: Entry) => Promise<unknown>
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm<EntryValues>({
    defaultValues: {
      kind: kinds[0] ?? 'ARRIVED',
      mode: modesFor(m.mode)[0] ?? '',
      time: defaultTime(m),
      itemId: '',
      reason: '',
      eventId: '',
      again: false,
    },
  })

  return (
    <FormDialog
      side
      large
      form={form}
      title={intl.formatMessage(correcting ? amv.correctionTitle : amv.laterTitle, { name: person.name })}
      description={intl.formatMessage(correcting ? am.correctionHint : am.laterHint)}
      submitLabel={intl.formatMessage(am.entrySubmit)}
      cancelLabel={intl.formatMessage(am.cancel)}
      onSubmit={async (value) => {
        const entry = entryOf(m, draftOf(value))
        if (!entry) return { fields: { time: intl.formatMessage(am.entryTimeRequired) } }
        const text = value.reason.trim()
        try {
          await record(person, { ...entry, ...(text ? { reason: text } : {}) })
          onDone()
          onClose()
          return undefined
        } catch (problem) {
          return attendanceRefusal(intl, problem, person.name)
        }
      }}
      onClose={onClose}
    >
      <EntryFields meeting={m} kinds={kinds} items={items} form={form} />
      {correcting ? (
        <form.AppField name="reason" validators={{ onDynamic: reasonCheck(intl, () => true) }}>
          {() => <NoteField label={intl.formatMessage(am.correctionReason)} required />}
        </form.AppField>
      ) : null}
    </FormDialog>
  )
}

/**
 * "Correct an entry for R. Das" (flow X2): which entry is wrong, what is wrong (required), and optionally the right entry,
 * recorded at once. The wrong entry is voided (`…/events/{eid}/void` with the person's row version as `If-Match`) and
 * stays in the history, struck through, with who corrected it, when and why; the right one is then recorded with the
 * version the void answered.
 */
export function CorrectDialog({
  meeting: m,
  person,
  events,
  items,
  correcting,
  voidEntry,
  record,
  onDone,
  onClose,
}: {
  meeting: MeetingResponse
  person: Person
  events: AttendanceEvent[]
  items: readonly AgendaItem[]
  correcting: boolean
  voidEntry: (person: Person, eventId: string, reason: string) => Promise<{ person: Person }>
  record: (person: Person, entry: Entry, version?: number | null) => Promise<unknown>
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const ctx = { items, timeZone: m.timeZone }
  /** The right entry a correction starts from: the wrong one's kind, way, time and item. */
  const rightOf = (e: AttendanceEvent | undefined): Pick<EntryValues, 'kind' | 'mode' | 'time' | 'itemId'> => ({
    kind: e && RIGHT_KINDS.includes(e.kind) ? e.kind : 'ARRIVED',
    mode: e?.mode ?? modesFor(m.mode)[0] ?? '',
    time: e ? localTime(e.at, m.timeZone) : defaultTime(m),
    itemId: e?.itemId ?? '',
  })
  const form = useAppForm<EntryValues>({
    defaultValues: { ...rightOf(events[0]), reason: '', eventId: events[0]?.id ?? '', again: false },
  })
  const again = useSelector(form.store, (s) => s.values.again)
  // Once the wrong entry is voided, a retry records only the right one, at the version the void answered.
  const voided = useRef<{ eventId: string; version: number | null | undefined }>(undefined)

  return (
    <FormDialog
      side
      large
      form={form}
      title={intl.formatMessage(amv.correctTitle, { name: person.name })}
      description={intl.formatMessage(am.correctHint)}
      submitLabel={intl.formatMessage(am.correctSubmit)}
      cancelLabel={intl.formatMessage(am.cancel)}
      onSubmit={async (value) => {
        const chosen = events.find((e) => e.id === value.eventId)
        const text = value.reason.trim()
        const entry = value.again ? entryOf(m, draftOf(value)) : undefined
        if (value.again && !entry) return { fields: { time: intl.formatMessage(am.entryTimeRequired) } }
        if (!chosen) return undefined
        let version = voided.current?.eventId === chosen.id ? voided.current.version : undefined
        if (voided.current?.eventId !== chosen.id) {
          try {
            version = (await voidEntry(person, chosen.id, text)).person.version
            voided.current = { eventId: chosen.id, version }
          } catch (problem) {
            return attendanceRefusal(intl, problem, person.name)
          }
        }
        if (entry) {
          try {
            await record(person, { ...entry, ...(correcting ? { reason: text } : {}) }, version)
          } catch (problem) {
            return intl.formatMessage(amv.voidedNotRecorded, { problem: attendanceRefusal(intl, problem, person.name) })
          }
        }
        onDone()
        onClose()
        return undefined
      }}
      onClose={onClose}
    >
      <form.AppField name="eventId">
        {(field) => (
          // The person's entries, a list that grows through the meeting: a Combobox (redesign E02 T6c).
          <field.ComboboxField
            label={intl.formatMessage(am.correctEntry)}
            options={events.map((e) => ({ value: e.id, label: eventWords(intl, e, ctx) }))}
            searchLabel={intl.formatMessage(am.searchEntries)}
            emptyText={intl.formatMessage(am.noEntries)}
            onChoose={(option) => {
              const right = rightOf(events.find((x) => x.id === option?.value))
              form.setFieldValue('kind', right.kind)
              form.setFieldValue('mode', right.mode)
              form.setFieldValue('time', right.time)
              form.setFieldValue('itemId', right.itemId)
            }}
          />
        )}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: reasonCheck(intl, () => true) }}>
        {() => (
          <NoteField
            label={intl.formatMessage(am.correctWhat)}
            hint={intl.formatMessage(amv.correctWhatHint, { name: person.name })}
            required
          />
        )}
      </form.AppField>
      <form.AppField name="again">
        {(field) => (
          <Label className="cursor-pointer gap-3 text-base font-normal">
            <Checkbox
              checked={field.state.value}
              onCheckedChange={(checked) => {
                field.handleChange(checked)
              }}
            />
            {intl.formatMessage(am.correctAgain)}
          </Label>
        )}
      </form.AppField>
      {again ? <EntryFields meeting={m} kinds={RIGHT_KINDS} items={items} form={form} /> : null}
    </FormDialog>
  )
}
