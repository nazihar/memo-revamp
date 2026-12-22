import { useRef } from 'react'
import { useIntl } from 'react-intl'
import { declareInterest } from '@/api/generated/sdk.gen'
import type { DeclarationRequest } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { all, atMost, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { newIdempotencyKey } from '@/lib/idempotency'
import { lineControl, noteControl } from './fields'
import { dm } from './messages'
import { om, omv } from './officer-messages'
import { HOWS, officerRefusal, type How } from './officers'
import { fieldCode, fieldWords } from './words'

const MAX_NATURE = 1_000
const MAX_NOTE = 200
const MAX_REASON = 500

export interface Choice {
  id: string
  name: string
}

interface RecordValues {
  onBehalfOf: string
  item: string
  nature: string
  how: How | ''
  howNote: string
  intent: 'LEAVE' | 'ASK_CHAIR' | 'STAY_NO_VOTE'
  reason: string
}

type Errors = Partial<Record<'onBehalfOf' | 'item' | 'nature' | 'how' | 'howNote' | 'reason', string>>

/**
 * "Record a declaration of interest" (flow T2): a secretary or the chair records a declaration someone made to them —
 * who, on which item, their interest, how it was made (at the meeting, in person, by email or by phone) with a note, and
 * what they will do. During the meeting "At the meeting" is chosen already; once the meeting is held the sheet says it
 * corrects the record and asks why. The same request keeps its Idempotency-Key; a changed one gets a new key. The fields
 * are the kit's form (E02 T6c): each check says its message under its field, and focus goes to the first.
 */
export function RecordSheet({
  meetingId,
  status,
  people,
  items,
  refresh,
  onDone,
  onClose,
}: {
  meetingId: string
  status: 'DRAFT' | 'SCHEDULED' | 'IN_PROGRESS' | 'HELD' | 'MINUTES_APPROVED' | 'CLOSED' | 'CANCELLED'
  people: Choice[]
  items: Choice[]
  refresh: () => Promise<void>
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const held = status === 'HELD'
  const form = useAppForm<RecordValues>({
    defaultValues: {
      onBehalfOf: '',
      item: '',
      nature: '',
      how: status === 'IN_PROGRESS' || held ? 'AT_MEETING' : '',
      howNote: '',
      intent: 'LEAVE',
      reason: '',
    },
  })
  const sent = useRef<{ key: string; body: string } | null>(null)

  const fromServer = (problem: unknown): Errors => {
    const found: Errors = {}
    const natureCode = fieldCode(problem, 'nature')
    if (natureCode) found.nature = fieldWords(intl, natureCode, MAX_NATURE)
    if (fieldCode(problem, 'onBehalfOf')) found.onBehalfOf = intl.formatMessage(om.NOT_IN_AUDIENCE)
    const howCode = fieldCode(problem, 'how')
    if (howCode) found.how = fieldWords(intl, howCode, 0)
    if (fieldCode(problem, 'howNote')) found.howNote = fieldWords(intl, 'LENGTH', MAX_NOTE)
    const reasonCode = fieldCode(problem, 'reason')
    if (reasonCode) found.reason = fieldWords(intl, reasonCode, MAX_REASON)
    return found
  }

  return (
    <FormDialog
      side
      form={form}
      title={intl.formatMessage(om.recordTitle)}
      description={intl.formatMessage(held ? om.correctionExplain : om.recordExplain)}
      submitLabel={intl.formatMessage(om.recordSubmit)}
      cancelLabel={intl.formatMessage(dm.cancel)}
      onSubmit={async (value) => {
        const body: DeclarationRequest = {
          nature: value.nature.trim(),
          intent: value.intent,
          onBehalfOf: value.onBehalfOf,
          ...(value.how ? { how: value.how } : {}),
          ...(value.howNote.trim() ? { howNote: value.howNote.trim() } : {}),
          ...(held ? { reason: value.reason.trim() } : {}),
        }
        const json = JSON.stringify({ item: value.item, ...body })
        if (sent.current?.body !== json) sent.current = { key: newIdempotencyKey(), body: json }
        try {
          await declareInterest({
            path: { meetingId, itemId: value.item },
            headers: { 'Idempotency-Key': sent.current.key },
            body,
            throwOnError: true,
          })
          const name = people.find((p) => p.id === value.onBehalfOf)?.name ?? ''
          toast.show(intl.formatMessage(omv.recorded, { name }), 'success')
          await refresh()
          onDone()
          return undefined
        } catch (problem) {
          const fields = fromServer(problem)
          if (Object.keys(fields).length) return { fields }
          if (isProblem(problem) && (problem.status === 409 || problem.status === 404)) await refresh()
          return officerRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      {held ? (
        <p
          role="note"
          className="rounded-md border border-status-warn-fg/40 bg-status-warn-bg p-3 font-medium text-status-warn-fg"
        >
          {intl.formatMessage(om.correctionTitle)}
        </p>
      ) : null}
      <form.AppField name="onBehalfOf" validators={{ onDynamic: required }}>
        {(field) => (
          // The meeting's people, a list that can be long: a Combobox (redesign E02 T6c).
          <field.ComboboxField
            label={intl.formatMessage(om.member)}
            required
            options={people.map((x) => ({ value: x.id, label: x.name }))}
            placeholder={intl.formatMessage(om.chooseMember)}
            searchLabel={intl.formatMessage(om.searchMembers)}
            emptyText={intl.formatMessage(om.noMembers)}
          />
        )}
      </form.AppField>
      <form.AppField name="item" validators={{ onDynamic: required }}>
        {(field) => (
          // The agenda's items: a Combobox (redesign E02 T6c).
          <field.ComboboxField
            label={intl.formatMessage(om.item)}
            required
            options={items.map((i) => ({ value: i.id, label: i.name }))}
            placeholder={intl.formatMessage(om.chooseItem)}
            searchLabel={intl.formatMessage(om.searchItems)}
            emptyText={intl.formatMessage(om.noItems)}
          />
        )}
      </form.AppField>
      <form.AppField name="nature" validators={{ onDynamic: all(required, atMost(MAX_NATURE)) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(om.theirInterest)}
            required
            rows={3}
            dir="auto"
            controlClassName={noteControl(3)}
          />
        )}
      </form.AppField>
      <form.AppField name="how" validators={{ onDynamic: required }}>
        {(field) => (
          <field.RadioField
            required
            inline
            listClassName="gap-x-4 gap-y-3"
            label={intl.formatMessage(om.how)}
            options={HOWS.map((h) => ({ value: h, label: intl.formatMessage(om[`how${h}`]) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="howNote" validators={{ onDynamic: atMost(MAX_NOTE) }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(om.note)}
            optional
            hint={intl.formatMessage(om.noteHint)}
            dir="auto"
            controlClassName={lineControl}
          />
        )}
      </form.AppField>
      <form.AppField name="intent">
        {(field) => (
          <field.RadioField
            inline
            listClassName="gap-x-4 gap-y-3"
            label={intl.formatMessage(om.theyWill)}
            options={[
              { value: 'LEAVE', label: intl.formatMessage(om.theyLeave) },
              { value: 'ASK_CHAIR', label: intl.formatMessage(om.theyAsk) },
              { value: 'STAY_NO_VOTE', label: intl.formatMessage(om.theyStay) },
            ]}
          />
        )}
      </form.AppField>
      {held ? (
        <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
          {(field) => (
            <field.TextareaField
              label={intl.formatMessage(om.reason)}
              required
              rows={2}
              dir="auto"
              controlClassName={noteControl()}
            />
          )}
        </form.AppField>
      ) : null}
    </FormDialog>
  )
}
