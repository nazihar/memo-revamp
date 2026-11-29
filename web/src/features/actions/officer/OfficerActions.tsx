import { useSelector } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { getForumActionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import {
  cancelAction,
  changeActionOwner,
  clearActionRag,
  decideActionDue,
  discardAction,
  holdActionFromReport,
  issueAction,
  overrideActionRag,
  postActionUpdate,
  reopenAction,
} from '@/api/generated/sdk.gen'
import type { ActionResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useTerms } from '@/features/terms/terms'
import { confidenceWord, day, ownerWords, type CancelKind, type Confidence, type How } from '../words'
import { ActionForm, Warnings } from './ActionForm'
import { Choice, ChoiceGroup } from './Frame'
import { problemOf, useActionSend } from './send'
import { ao } from './messages'
import { ownerChoice, ownerInput, type OwnerChoice } from './owner'
import { OwnerPicker } from './OwnerPicker'
import { officerRefusal } from './problems'
import { ifMatch, ownerUserId, todayIso } from './shared'

type Kind = 'edit' | 'issue' | 'discard' | 'decideDue' | 'owner' | 'colour' | 'cancel' | 'reopen' | 'hold' | 'behalf'

/** What an officer's change reports: the action as it is now (when the answer is one) and the sentence to announce. */
export type OfficerDone = (next: ActionResponse | undefined, said: string) => void

const REASON_MAX = 500
const TEXT_MAX = 4000
const HOWS: readonly How[] = ['PHONE', 'EMAIL', 'IN_PERSON', 'MEETING']
const CONFIDENCES: readonly Confidence[] = ['ON_TRACK', 'AT_RISK', 'OFF_TRACK']

/**
 * The officers' buttons on the action page (flow AN, design §1.3–§1.10, §1.12), each shown only when the server's
 * `can` allows it: edit, send a draft to its owner or discard it, answer a date request, change the owner, set the colour
 * by hand or take it away, record an update the owner gave by phone, cancel (with "risk accepted" for the chair, or
 * recorded for the chair), reopen, and keep the action out of the next report. A recused officer gets none of them
 * (ADR-0062): the server's `can` is false for them.
 */
export function OfficerActions({
  action: a,
  onDone,
  onStale,
  busy,
}: {
  action: ActionResponse
  onDone: OfficerDone
  onStale: () => void
  busy?: boolean
}) {
  const intl = useIntl()
  const terms = useTerms()
  const [open, setOpen] = useState<Kind>()
  const [clearing, setClearing] = useState(false)
  const headingId = useId()
  const can = a.can
  const offer = (when: boolean, key: Kind | 'clear', label: string) => (when ? [{ key, label }] : [])
  const buttons = [
    ...offer(can.issue, 'issue', intl.formatMessage(ao.issue)),
    ...offer(can.edit, 'edit', intl.formatMessage(ao.edit)),
    ...offer(can.discard, 'discard', intl.formatMessage(ao.discard)),
    ...offer(can.decideDue && a.pendingRequest != null, 'decideDue', intl.formatMessage(ao.decideDue)),
    ...offer(can.updateOnBehalf, 'behalf', intl.formatMessage(ao.onBehalf)),
    ...offer(can.changeOwner, 'owner', intl.formatMessage(ao.changeOwner)),
    ...offer(can.overrideRag, 'colour', intl.formatMessage(ao.setColour)),
    ...offer(can.overrideRag && a.rag.override != null, 'clear', intl.formatMessage(ao.clearColour)),
    // The server's rule: a secretary or forums.manage not recused, an issued action, and a meeting to come not yet holding it.
    ...offer(can.holdBack, 'hold', intl.formatMessage(ao.holdBack)),
    ...offer(can.cancel, 'cancel', intl.formatMessage(ao.cancelAction)),
    ...offer(can.reopen, 'reopen', intl.formatMessage(ao.reopen)),
  ]
  const officer = buttons.length > 0 || (a.warnings.length > 0 && (can.edit || can.issue))
  if (!officer) return null

  const clear = async () => {
    setClearing(true)
    try {
      const next = await clearActionRag({ path: { actionId: a.id }, headers: ifMatch(a), throwOnError: true })
      onDone(next.data, intl.formatMessage(ao.colourCleared))
    } catch (problem) {
      onDone(undefined, officerRefusal(intl, terms, problem))
      onStale()
    } finally {
      setClearing(false)
    }
  }
  const close = () => {
    setOpen(undefined)
  }
  const done: OfficerDone = (next, said) => {
    setOpen(undefined)
    onDone(next, said)
  }
  const props = { action: a, onClose: close, onDone: done, onStale }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-base font-semibold">
        {intl.formatMessage(ao.officerTitle, terms)}
      </h2>
      {a.warnings.length ? <Warnings action={a} title={intl.formatMessage(ao.warningsOnPage)} /> : null}
      {buttons.length ? (
        <div className="flex flex-wrap gap-2">
          {buttons.map((b) => (
            <Button
              key={b.key}
              variant={b.key === 'issue' ? 'default' : 'outline'}
              disabled={Boolean(busy) || (b.key === 'clear' && clearing)}
              onClick={() => {
                if (b.key === 'clear') void clear()
                else setOpen(b.key)
              }}
            >
              {b.label}
            </Button>
          ))}
        </div>
      ) : null}
      {open === 'edit' ? (
        <ActionForm
          action={a}
          canSend={can.issue}
          onClose={close}
          onSaved={(next, said) => {
            done(next, said)
          }}
        />
      ) : open === 'issue' ? (
        <IssueDialog {...props} />
      ) : open === 'discard' ? (
        <DiscardDialog {...props} />
      ) : open === 'decideDue' ? (
        <DecideDialog {...props} />
      ) : open === 'owner' ? (
        <OwnerDialog {...props} />
      ) : open === 'colour' ? (
        <ColourDialog {...props} />
      ) : open === 'cancel' ? (
        <CancelDialog {...props} />
      ) : open === 'reopen' ? (
        <ReopenDialog {...props} />
      ) : open === 'hold' ? (
        <HoldDialog {...props} />
      ) : open === 'behalf' ? (
        <BehalfDialog {...props} />
      ) : null}
    </section>
  )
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
          <ChoiceGroup
            label={intl.formatMessage(ao.decideTitle)}
            labelClassName="sr-only"
            value={field.state.value}
            onValueChange={(next) => {
              field.handleChange(next)
            }}
            error={problemOf(intl, field.state.meta.errors)}
          >
            <Choice value="AGREE">{intl.formatMessage(ao.decideAgree)}</Choice>
            <Choice value="DECLINE">{intl.formatMessage(ao.decideDecline)}</Choice>
          </ChoiceGroup>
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
          <ChoiceGroup
            label={intl.formatMessage(ao.colourChoice)}
            value={field.state.value || undefined}
            onValueChange={(next) => {
              field.handleChange(next)
            }}
            error={problemOf(intl, field.state.meta.errors)}
          >
            {(['RED', 'AMBER', 'GREEN'] as const).map((c) => (
              <Choice key={c} value={c}>
                {intl.formatMessage(ao[`colour${c}`])}
              </Choice>
            ))}
          </ChoiceGroup>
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
          <ChoiceGroup
            label={intl.formatMessage(ao.cancelWhy)}
            value={field.state.value || undefined}
            onValueChange={(next) => {
              field.handleChange(next)
            }}
            error={problemOf(intl, field.state.meta.errors)}
          >
            {KINDS.map((k) => (
              <Choice key={k} value={k}>
                {intl.formatMessage(ao[`cancel${k}`])}
              </Choice>
            ))}
          </ChoiceGroup>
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
            <ChoiceGroup
              label={intl.formatMessage(ao.cancelHowChair)}
              value={field.state.value || undefined}
              onValueChange={(next) => {
                field.handleChange(next)
              }}
              error={problemOf(intl, field.state.meta.errors)}
              before={<p className="text-sm text-muted-foreground">{intl.formatMessage(ao.cancelRiskForChair)}</p>}
            >
              {HOWS.map((h) => (
                <Choice key={h} value={h}>
                  {intl.formatMessage(ao[`behalfHow${h}`])}
                </Choice>
              ))}
            </ChoiceGroup>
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

/** An update the owner gave by phone, email, in person or at a meeting (principle 3), recorded for them. */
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
          <ChoiceGroup
            label={intl.formatMessage(ao.behalfHow)}
            value={field.state.value || undefined}
            onValueChange={(next) => {
              field.handleChange(next)
            }}
            error={problemOf(intl, field.state.meta.errors)}
          >
            {HOWS.map((h) => (
              <Choice key={h} value={h}>
                {intl.formatMessage(ao[`behalfHow${h}`])}
              </Choice>
            ))}
          </ChoiceGroup>
        )}
      </form.AppField>
      <form.AppField name="confidence">
        {(field) => (
          <ChoiceGroup
            label={
              <>
                {intl.formatMessage(ao.behalfConfidence)}
                <span className="ms-1 font-normal text-muted-foreground">{intl.formatMessage(ao.optional)}</span>
              </>
            }
            value={field.state.value || undefined}
            onValueChange={(next) => {
              field.handleChange(next)
            }}
            error={problemOf(intl, field.state.meta.errors)}
          >
            {CONFIDENCES.map((c) => (
              <Choice key={c} value={c}>
                {confidenceWord(intl, c)}
              </Choice>
            ))}
          </ChoiceGroup>
        )}
      </form.AppField>
    </FormDialog>
  )
}
