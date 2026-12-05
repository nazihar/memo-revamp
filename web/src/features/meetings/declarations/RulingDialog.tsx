import { useIntl } from 'react-intl'
import { ruleOnDeclaration, withdrawDeclaration } from '@/api/generated/sdk.gen'
import type { DeclarationResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { NoteField } from './fields'
import { atMost } from './validators'
import { dm, dmv } from './messages'
import { om, omv } from './officer-messages'
import { HOWS, officerRefusal, when, type How } from './officers'
import { fieldCode } from './words'

const MAX_NOTE = 500
const MAX_REASON = 500

type Outcome = 'LEAVE' | 'TAKE_PART'

/** The rulings that change [state] (E04 §1.2): from a pending request either; otherwise the other way only. */
function outcomesFor(state: DeclarationResponse['state']): Outcome[] {
  if (state === 'AWAITING_RULING') return ['LEAVE', 'TAKE_PART']
  if (state === 'RECUSED') return ['TAKE_PART']
  if (state === 'TAKING_PART') return ['LEAVE']
  return []
}

const refreshing = (problem: unknown) =>
  isProblem(problem) && (problem.status === 409 || problem.status === 412 || problem.status === 404)

/**
 * The chair's decision on a declaration (flow T3). [onBehalf] false: the person who rules (the chair, or the vice-chair
 * when the chair declared or is recused) decides with an optional note — "They should leave the room" or "They may take
 * part". [onBehalf] true: a secretary records the decision the chair gave by email, by phone or in person, saying how.
 * The change carries the declaration's version as If-Match. A short form, so a centred 560 px dialog (redesign E09 design
 * §3.2; a bottom sheet on phones).
 */
export function RulingDialog({
  declaration: d,
  item,
  meetingDate,
  timeZone,
  onBehalf,
  ruler,
  chairDeclared,
  refresh,
  onDone,
  onClose,
}: {
  declaration: DeclarationResponse
  item: string
  meetingDate: string
  timeZone: string
  onBehalf: boolean
  /** Who rules, when known: named when a secretary records the decision. */
  ruler?: string | undefined
  /** The declarant is the chair: the vice-chair decides. */
  chairDeclared: boolean
  refresh: () => Promise<void>
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const outcomes = outcomesFor(d.state)
  const form = useAppForm<{ outcome: Outcome | ''; how: How | ''; note: string }>({
    defaultValues: {
      outcome: (outcomes.length === 1 ? outcomes[0] : undefined) ?? '',
      how: '',
      note: '',
    },
  })
  const name = d.user.name

  const send = async (
    chosen: Outcome | '' | undefined,
    value: { how: How | ''; note: string },
  ): Promise<Refusal | undefined> => {
    if (!chosen) return { fields: { outcome: intl.formatMessage(om.decisionRequired) } }
    const note = value.note.trim()
    try {
      await ruleOnDeclaration({
        path: { meetingId: d.meetingId, declarationId: d.id },
        headers: { 'If-Match': `"${String(d.version)}"` },
        body: {
          outcome: chosen,
          ...(note ? { note } : {}),
          ...(onBehalf ? { onBehalf: true, ...(value.how ? { how: value.how } : {}) } : {}),
        },
        throwOnError: true,
      })
      toast.show(intl.formatMessage(omv.ruledDone, { name, outcome: chosen }), 'success')
      await refresh()
      onDone()
      return undefined
    } catch (problem) {
      if (fieldCode(problem, 'note')) return { fields: { note: intl.formatMessage(om.rulingNoteLength) } }
      if (fieldCode(problem, 'how')) return { fields: { how: intl.formatMessage(om.givenHowRequired) } }
      if (refreshing(problem)) await refresh()
      return officerRefusal(intl, problem)
    }
  }

  const facts = (
    <div className="flex flex-col gap-2 text-base">
      <p className="font-medium">{intl.formatMessage(omv.rulingWho, { name, item })}</p>
      <blockquote dir="auto" className="whitespace-pre-line border-s-4 ps-3 text-lg">
        {intl.formatMessage(dmv.nature, { nature: d.nature })}
      </blockquote>
      <p className="text-muted-foreground">
        {intl.formatMessage(omv.declaredOn, { date: when(intl, d.declaredAt, timeZone) })}
      </p>
      {d.state === 'AWAITING_RULING' ? <p>{intl.formatMessage(omv.asks, { name })}</p> : null}
      {chairDeclared ? <p>{intl.formatMessage(om.chairDeclared)}</p> : null}
      {onBehalf && ruler ? <p>{intl.formatMessage(omv.rulerIs, { name: ruler })}</p> : null}
    </div>
  )
  const noteField = (
    <form.AppField name="note" validators={{ onDynamic: atMost(MAX_NOTE, intl.formatMessage(om.rulingNoteLength)) }}>
      {() => <NoteField label={intl.formatMessage(om.rulingNote)} optionalLabel={intl.formatMessage(om.optional)} />}
    </form.AppField>
  )
  const label = (o: Outcome) => intl.formatMessage(o === 'LEAVE' ? om.ruleLeave : om.ruleTakePart)

  if (onBehalf) {
    return (
      <FormDialog
        large
        size="list"
        form={form}
        title={intl.formatMessage(omv.recordRulingTitle, { name, item })}
        description={intl.formatMessage(om.recordRulingExplain)}
        submitLabel={intl.formatMessage(om.recordSubmit)}
        cancelLabel={intl.formatMessage(dm.cancel)}
        onSubmit={(value) => send(value.outcome, value)}
        onClose={onClose}
      >
        {facts}
        <form.AppField
          name="outcome"
          validators={{ onDynamic: ({ value }) => (value ? undefined : intl.formatMessage(om.decisionRequired)) }}
        >
          {(field) => (
            <field.RadioField
              size="room"
              inline
              listClassName="gap-x-4 gap-y-3"
              label={intl.formatMessage(om.decisionLegend)}
              options={outcomes.map((o) => ({ value: o, label: label(o) }))}
            />
          )}
        </form.AppField>
        <form.AppField
          name="how"
          validators={{ onDynamic: ({ value }) => (value ? undefined : intl.formatMessage(om.givenHowRequired)) }}
        >
          {(field) => (
            <field.RadioField
              size="room"
              inline
              listClassName="gap-x-4 gap-y-3"
              label={intl.formatMessage(om.givenHow)}
              options={HOWS.map((h) => ({ value: h, label: intl.formatMessage(om[`how${h}`]) }))}
            />
          )}
        </form.AppField>
        {noteField}
      </FormDialog>
    )
  }

  // The person who rules: one button per decision, the one that keeps the papers withheld first.
  const [primary, secondary] = outcomes.length === 2 ? (['TAKE_PART', 'LEAVE'] as const) : [outcomes[0], undefined]
  return (
    <FormDialog
      large
      size="list"
      form={form}
      title={intl.formatMessage(omv.rulingTitle, { date: meetingDate })}
      submitLabel={primary ? label(primary) : intl.formatMessage(dm.close)}
      cancelLabel={intl.formatMessage(dm.cancel)}
      {...(secondary
        ? {
            secondary: {
              label: label(secondary),
              onSubmit: (value: { how: How | ''; note: string }) => send(secondary, value),
            },
          }
        : {})}
      onSubmit={(value) => send(primary, value)}
      onClose={onClose}
    >
      {facts}
      {noteField}
    </FormDialog>
  )
}

/**
 * An officer withdrawing someone's declaration (flow T1, the row's Withdraw): a reason is required; the declarant, the
 * secretaries and the chair are told, and it is in the minutes. Once the meeting is held only a secretary may, as a
 * correction of the record.
 */
export function WithdrawForDialog({
  declaration: d,
  item,
  refresh,
  onDone,
  onClose,
}: {
  declaration: DeclarationResponse
  item: string
  refresh: () => Promise<void>
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const form = useAppForm({ defaultValues: { reason: '' } })
  const name = d.user.name

  return (
    <FormDialog
      large
      destructive
      form={form}
      title={intl.formatMessage(omv.withdrawTitle, { name, item })}
      description={intl.formatMessage(omv.withdrawExplain, { name })}
      submitLabel={intl.formatMessage(dm.withdrawSubmit)}
      cancelLabel={intl.formatMessage(dm.cancel)}
      onSubmit={async (value) => {
        try {
          await withdrawDeclaration({
            path: { meetingId: d.meetingId, declarationId: d.id },
            headers: { 'If-Match': `"${String(d.version)}"` },
            body: { reason: value.reason.trim() },
            throwOnError: true,
          })
          toast.show(intl.formatMessage(omv.withdrawn, { name }), 'success')
          await refresh()
          onDone()
          return undefined
        } catch (problem) {
          const code = fieldCode(problem, 'reason')
          if (code) {
            return {
              fields: { reason: intl.formatMessage(code === 'LENGTH' ? dm.reasonLength : dm.reasonRequired) },
            }
          }
          if (refreshing(problem)) await refresh()
          return officerRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField
        name="reason"
        validators={{
          onDynamic: ({ value }) =>
            !value.trim()
              ? intl.formatMessage(dm.reasonRequired)
              : value.trim().length > MAX_REASON
                ? intl.formatMessage(dm.reasonLength)
                : undefined,
        }}
      >
        {() => <NoteField label={intl.formatMessage(om.withdrawReason)} required rows={3} />}
      </form.AppField>
    </FormDialog>
  )
}
