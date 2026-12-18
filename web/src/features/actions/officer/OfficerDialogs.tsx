import { useSelector } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { getForumActionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import {
  cancelAction,
  changeActionOwner,
  decideActionDue,
  discardAction,
  holdActionFromReport,
  issueAction,
  overrideActionRag,
  postActionUpdate,
  reopenAction,
} from '@/api/generated/sdk.gen'
import type { ActionResponse } from '@/api/generated/types.gen'
import { useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { confidenceWord, day, ownerWords, type CancelKind, type Confidence, type How } from '../words'
import { ActionForm } from './ActionForm'
import { problemOf, useActionSend } from './send'
import { ao } from './messages'
import { ownerChoice, ownerInput, type OwnerChoice } from './owner'
import { OwnerPicker } from './OwnerPicker'
import { ifMatch, ownerUserId, todayIso } from './shared'

/** The officers' dialogs, opened from the action page's toolbar. */
export type OfficerKind =
  'edit' | 'issue' | 'discard' | 'decideDue' | 'owner' | 'colour' | 'cancel' | 'reopen' | 'hold' | 'behalf'

/** What an officer's change reports: the action as it is now (when the answer is one) and the sentence to announce. */
export type OfficerDone = (next: ActionResponse | undefined, said: string) => void

const REASON_MAX = 500
const TEXT_MAX = 4000
const HOWS: readonly How[] = ['PHONE', 'EMAIL', 'IN_PERSON', 'MEETING']
const CONFIDENCES: readonly Confidence[] = ['ON_TRACK', 'AT_RISK', 'OFF_TRACK']

/**
 * The officers' dialogs on the action page (flow AN, design §1.3–§1.10, §1.12), opened from the page's toolbar, each
 * offered only when the server's `can` allows it: edit, send a draft to its owner or discard it, answer a date request,
 * change the owner, set the colour by hand, record an update the owner gave by phone, cancel (with "risk accepted" for the
 * chair, or recorded for the chair), reopen, and keep the action out of the next report. A recused officer gets none of
 * them (ADR-0062): the server's `can` is false for them.
 */
export function OfficerDialog({
  kind,
  action: a,
  onClose,
  onDone,
  onStale,
}: {
  kind: OfficerKind
  action: ActionResponse
  onClose: () => void
  onDone: OfficerDone
  onStale: () => void
}) {
  const props = { action: a, onClose, onDone, onStale }
  switch (kind) {
    case 'edit':
      return <ActionForm action={a} canSend={a.can.issue} onClose={onClose} onSaved={onDone} />
    case 'issue':
      return <IssueDialog {...props} />
    case 'discard':
      return <DiscardDialog {...props} />
    case 'decideDue':
      return <DecideDialog {...props} />
    case 'owner':
      return <OwnerDialog {...props} />
    case 'colour':
      return <ColourDialog {...props} />
    case 'cancel':
      return <CancelDialog {...props} />
    case 'reopen':
      return <ReopenDialog {...props} />
    case 'hold':
      return <HoldDialog {...props} />
    case 'behalf':
      return <BehalfDialog {...props} />
  }
}

interface DialogProps {
  action: ActionResponse
  onClose: () => void
  onDone: OfficerDone
  onStale: () => void
}

/** The officers' form checks (design §3 words): a blank text, or no choice, says [message]. */
function needs(message: string) {
  return ({ value }: { value: unknown }) =>
    value === undefined || value === null || (typeof value === 'string' && value.trim() === '') ? message : undefined
}

/** Send a draft to its owner: it gets its reference; the owner is told by email, without its title. */
function IssueDialog({ action: a, onClose, onDone, onStale }: DialogProps) {
  const s = useActionSend({ onStale })
  const { intl } = s
  return (
    <FormDialog
      title={intl.formatMessage(ao.issueTitle)}
      description={intl.formatMessage(ao.issueExplain, { owner: ownerWords(intl, a.owner) ?? '' })}
      submitLabel={intl.formatMessage(ao.issueSend)}
      onClose={onClose}
      // The owner, the date and the people involved are not on this dialog: their problems are said in the alert.
      onSubmit={() =>
        s.run(['owner', 'dueDate', 'contributors'], async (headers) => {
          const next = await issueAction({
            path: { actionId: a.id },
            headers: { ...headers, ...ifMatch(a) },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(ao.issued, { reference: next.data.reference ?? '' }))
        })
      }
    >
      <p className="text-base font-medium">{a.title}</p>
    </FormDialog>
  )
}

/** Discard a draft: kept, never numbered. */
function DiscardDialog({ action: a, onClose, onDone, onStale }: DialogProps) {
  const s = useActionSend({ onStale })
  const { intl } = s
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      form={form}
      destructive
      title={intl.formatMessage(ao.discardTitle)}
      description={intl.formatMessage(ao.discardExplain)}
      submitLabel={intl.formatMessage(ao.discard)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['reason'], async (headers) => {
          const next = await discardAction({
            path: { actionId: a.id },
            headers: { ...headers, ...ifMatch(a) },
            body: value.reason.trim() ? { reason: value.reason.trim() } : {},
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(ao.discarded))
        })
      }
    >
      <form.AppField name="reason">
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(ao.discardWhy)}
            optionalLabel={intl.formatMessage(ao.optional)}
            rows={3}
            maxLength={REASON_MAX}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Answer the owner's request for a new date (design §1.7): agree or decline, with a note for the owner. */
function DecideDialog({ action: a, onClose, onDone, onStale }: DialogProps) {
  const s = useActionSend({ onStale })
  const { intl } = s
  const form = useAppForm<{ decision: 'AGREE' | 'DECLINE'; note: string }>({
    defaultValues: { decision: 'AGREE', note: '' },
  })
  const request = a.pendingRequest
  if (!request) return null
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(ao.decideTitle)}
      submitLabel={intl.formatMessage(ao.decideSend)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['decision', 'note'], async (headers) => {
          const next = await decideActionDue({
            path: { actionId: a.id, requestId: request.id },
            headers: { ...headers, ...ifMatch(a) },
            body: { decision: value.decision, ...(value.note.trim() ? { note: value.note.trim() } : {}) },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(value.decision === 'AGREE' ? ao.agreed : ao.declined))
        })
      }
    >
      <p className="text-base">
        {intl.formatMessage(ao.decideAsked, {
          name: request.requestedBy.name,
          date: day(intl, request.newDate),
          current: a.dueDate ? day(intl, a.dueDate) : '',
          reason: request.reason,
        })}
      </p>
      <form.AppField name="decision">
        {(field) => (
          <field.RadioField
            look="boxed"
            label={intl.formatMessage(ao.decideTitle)}
            labelClassName="sr-only"
            options={[
              { value: 'AGREE', label: intl.formatMessage(ao.decideAgree) },
              { value: 'DECLINE', label: intl.formatMessage(ao.decideDecline) },
            ]}
          />
        )}
      </form.AppField>
      <form.AppField name="note">
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(ao.decideNote)}
            optionalLabel={intl.formatMessage(ao.optional)}
            rows={3}
            maxLength={REASON_MAX}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Change the owner (design §1.3): a person or a position, with a reason; both are told. */
function OwnerDialog({ action: a, onClose, onDone, onStale }: DialogProps) {
  const s = useActionSend({ onStale })
  const { intl } = s
  const form = useAppForm<{ owner: OwnerChoice; reason: string }>({
    defaultValues: { owner: { kind: ownerChoice(a.owner).kind }, reason: '' },
  })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(ao.ownerTitle)}
      description={intl.formatMessage(ao.ownerExplain)}
      submitLabel={intl.formatMessage(ao.ownerSend)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['owner', 'reason'], async (headers) => {
          const next = await changeActionOwner({
            path: { actionId: a.id },
            headers: { ...headers, ...ifMatch(a) },
            body: { owner: ownerInput(value.owner) ?? null, reason: value.reason.trim() },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(ao.ownerChanged))
        })
      }
    >
      <p className="text-sm">{intl.formatMessage(ao.ownerNow, { owner: ownerWords(intl, a.owner) ?? '' })}</p>
      <form.AppField
        name="owner"
        validators={{
          onDynamic: ({ value }) => (value.picked ? undefined : intl.formatMessage(ao.fieldRequiredOwner)),
        }}
      >
        {(field) => (
          <OwnerPicker
            value={field.state.value}
            onChange={(next) => {
              field.handleChange(next)
            }}
            error={problemOf(intl, field.state.meta.errors)}
            name="newOwner"
          />
        )}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredReason)) }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(ao.reason)} required rows={3} maxLength={REASON_MAX} />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Set the colour by hand (design §1.5): red, amber or green, why, and until when (else until the next update). */
function ColourDialog({ action: a, onClose, onDone, onStale }: DialogProps) {
  const s = useActionSend({ onStale })
  const { intl } = s
  const form = useAppForm({
    defaultValues: {
      rag: (a.rag.override?.rag ?? '') as 'RED' | 'AMBER' | 'GREEN' | '',
      reason: '',
      until: '',
    },
  })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(ao.colourTitle)}
      description={intl.formatMessage(ao.colourExplain)}
      submitLabel={intl.formatMessage(ao.colourSend)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['rag', 'reason', 'until'], async (headers) => {
          const next = await overrideActionRag({
            path: { actionId: a.id },
            headers: { ...headers, ...ifMatch(a) },
            body: {
              rag: value.rag || 'RED',
              reason: value.reason.trim(),
              ...(value.until ? { until: value.until } : {}),
            },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(ao.colourSet))
        })
      }
    >
      <form.AppField name="rag" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredRag)) }}>
        {(field) => (
          <field.RadioField
            look="boxed"
            label={intl.formatMessage(ao.colourChoice)}
            options={(['RED', 'AMBER', 'GREEN'] as const).map((c) => ({
              value: c,
              label: intl.formatMessage(ao[`colour${c}`]),
            }))}
          />
        )}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredReason)) }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(ao.reason)} required rows={3} maxLength={REASON_MAX} />
        )}
      </form.AppField>
      <form.AppField name="until">
        {(field) => (
          <field.DateField
            label={intl.formatMessage(ao.colourUntil)}
            hint={intl.formatMessage(ao.colourUntilHint)}
            optionalLabel={intl.formatMessage(ao.optional)}
            min={todayIso()}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

const KINDS: readonly Exclude<CancelKind, 'DISCARDED'>[] = [
  'NO_LONGER_NEEDED',
  'SUPERSEDED',
  'DUPLICATE',
  'RISK_ACCEPTED',
]

/**
 * Cancel (design §1.10, flow AN): no longer needed, replaced by another action (which one), a duplicate, or the risk
 * accepted by the chair. The chair accepts the risk themself (`acceptRisk`); a secretary records it for the chair, with
 * how the chair told them.
 */
function CancelDialog({ action: a, onClose, onDone, onStale }: DialogProps) {
  const s = useActionSend({ onStale })
  const { intl } = s
  const form = useAppForm<{ kind: (typeof KINDS)[number] | ''; reason: string; how: How | ''; supersededBy: string }>({
    defaultValues: { kind: '', reason: '', how: '', supersededBy: '' },
  })
  const kind = useSelector(form.store, (state) => state.values.kind)
  const others = useQuery({
    ...getForumActionsOptions({
      path: { forumId: a.forumId },
      query: { status: ['OPEN', 'IN_PROGRESS', 'DONE_PENDING', 'CLOSED'], sort: 'REFERENCE', limit: 100 },
    }),
    enabled: kind === 'SUPERSEDED',
  })
  const forChair = kind === 'RISK_ACCEPTED' && !a.can.acceptRisk
  const choices = (others.data?.items ?? []).filter((x) => x.id !== a.id && x.reference)
  return (
    <FormDialog
      form={form}
      destructive
      title={intl.formatMessage(ao.cancelTitle)}
      description={intl.formatMessage(ao.cancelExplain)}
      submitLabel={intl.formatMessage(ao.cancelSend)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['kind', 'reason', 'how', 'supersededBy'], async (headers) => {
          const next = await cancelAction({
            path: { actionId: a.id },
            headers: { ...headers, ...ifMatch(a) },
            body: {
              kind: value.kind || 'NO_LONGER_NEEDED',
              reason: value.reason.trim(),
              ...(forChair && value.how ? { how: value.how } : {}),
              ...(value.kind === 'SUPERSEDED' ? { supersededBy: value.supersededBy } : {}),
            },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(ao.cancelled))
        })
      }
    >
      <form.AppField name="kind" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredKind)) }}>
        {(field) => (
          <field.RadioField
            look="boxed"
            label={intl.formatMessage(ao.cancelWhy)}
            options={KINDS.map((k) => ({ value: k, label: intl.formatMessage(ao[`cancel${k}`]) }))}
          />
        )}
      </form.AppField>
      {kind === 'SUPERSEDED' ? (
        <form.AppField name="supersededBy" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldSupersededBy)) }}>
          {(field) => (
            // The committee's actions, a growing list: a Combobox (redesign E02 T6c, design §5).
            <field.ComboboxField
              label={intl.formatMessage(ao.cancelReplacedBy)}
              required
              placeholder={intl.formatMessage(ao.cancelChoose)}
              options={choices.map((x) => ({
                value: x.id,
                label: intl.formatMessage(ao.cancelOption, { reference: x.reference ?? '', title: x.title }),
              }))}
              searchLabel={intl.formatMessage(ao.cancelSearch)}
              emptyText={intl.formatMessage(ao.cancelNone)}
            />
          )}
        </form.AppField>
      ) : null}
      {forChair ? (
        <form.AppField name="how" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredHowChair)) }}>
          {(field) => (
            <field.RadioField
              look="boxed"
              label={intl.formatMessage(ao.cancelHowChair)}
              before={<p className="text-sm text-muted-foreground">{intl.formatMessage(ao.cancelRiskForChair)}</p>}
              options={HOWS.map((h) => ({ value: h, label: intl.formatMessage(ao[`behalfHow${h}`]) }))}
            />
          )}
        </form.AppField>
      ) : null}
      <form.AppField name="reason" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredReason)) }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(ao.cancelReason)} required rows={3} maxLength={REASON_MAX} />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Reopen within 90 days (design §1.10): why, and the new due date. */
function ReopenDialog({ action: a, onClose, onDone, onStale }: DialogProps) {
  const s = useActionSend({ onStale })
  const { intl } = s
  const form = useAppForm({ defaultValues: { reason: '', dueDate: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(ao.reopenTitle)}
      description={intl.formatMessage(ao.reopenExplain)}
      submitLabel={intl.formatMessage(ao.reopenSend)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['reason', 'dueDate'], async (headers) => {
          const next = await reopenAction({
            path: { actionId: a.id },
            headers: { ...headers, ...ifMatch(a) },
            body: { reason: value.reason.trim(), dueDate: value.dueDate },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(ao.reopened))
        })
      }
    >
      <form.AppField name="reason" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredReason)) }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(ao.reopenWhy)} required rows={3} maxLength={REASON_MAX} />
        )}
      </form.AppField>
      <form.AppField name="dueDate" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredDue)) }}>
        {(field) => <field.DateField label={intl.formatMessage(ao.reopenDue)} required min={todayIso()} />}
      </form.AppField>
    </FormDialog>
  )
}

/** Keep it out of the next meeting's action taken report (design §1.12 held back), with why. */
function HoldDialog({ action: a, onClose, onDone, onStale }: DialogProps) {
  const s = useActionSend({ onStale })
  const { intl } = s
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(ao.holdTitle)}
      description={intl.formatMessage(ao.holdExplain)}
      submitLabel={intl.formatMessage(ao.holdSend)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['reason'], async (headers) => {
          const held = await holdActionFromReport({
            path: { actionId: a.id },
            headers,
            body: { reason: value.reason.trim() },
            throwOnError: true,
          })
          const meeting = held.data.meetingLabel ?? intl.formatDate(held.data.meetingStartsAt, { dateStyle: 'long' })
          onDone(undefined, intl.formatMessage(ao.held, { meeting }))
        })
      }
    >
      <form.AppField name="reason" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredReason)) }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(ao.holdWhy)} required rows={3} maxLength={REASON_MAX} />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/**
 * An update the owner gave by phone, email, in person or at a meeting (principle 3), recorded for them: a side sheet,
 * as the owner's own update is (E09 decision 4).
 */
function BehalfDialog({ action: a, onClose, onDone, onStale }: DialogProps) {
  const s = useActionSend({ onStale })
  const { intl } = s
  const form = useAppForm<{ text: string; how: How | ''; confidence: Confidence | '' }>({
    defaultValues: { text: '', how: '', confidence: a.confidence ?? '' },
  })
  const owner = ownerWords(intl, a.owner) ?? ''
  return (
    <FormDialog
      form={form}
      side
      title={intl.formatMessage(ao.behalfTitle, { owner })}
      description={intl.formatMessage(ao.behalfExplain)}
      submitLabel={intl.formatMessage(ao.behalfSend)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['text', 'how', 'confidence', 'onBehalfOf'], async (headers) => {
          const next = await postActionUpdate({
            path: { actionId: a.id },
            headers: { ...headers, ...ifMatch(a) },
            body: {
              text: value.text.trim(),
              onBehalfOf: ownerUserId(a) ?? null,
              ...(value.how ? { how: value.how } : {}),
              ...(value.confidence ? { confidence: value.confidence } : {}),
            },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(ao.behalfPosted))
        })
      }
    >
      <form.AppField name="text" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredReason)) }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(ao.behalfText)} required rows={5} maxLength={TEXT_MAX} />
        )}
      </form.AppField>
      <form.AppField name="how" validators={{ onDynamic: needs(intl.formatMessage(ao.fieldRequiredHow)) }}>
        {(field) => (
          <field.RadioField
            look="boxed"
            label={intl.formatMessage(ao.behalfHow)}
            options={HOWS.map((h) => ({ value: h, label: intl.formatMessage(ao[`behalfHow${h}`]) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="confidence">
        {(field) => (
          <field.RadioField
            look="boxed"
            label={intl.formatMessage(ao.behalfConfidence)}
            optionalLabel={intl.formatMessage(ao.optional)}
            options={CONFIDENCES.map((c) => ({ value: c, label: confidenceWord(intl, c) }))}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
