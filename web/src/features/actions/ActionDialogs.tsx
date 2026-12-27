import { useSelector } from '@tanstack/react-form'
import { useRef } from 'react'
import { useIntl } from 'react-intl'
import {
  changeActionDue,
  markActionDone,
  postActionUpdate,
  requestActionDue,
  verifyAction,
} from '@/api/generated/sdk.gen'
import type { ActionResponse } from '@/api/generated/types.gen'
import { uploadsMessages } from '@/components/page/files-upload-messages'
import { all, atMost, notBefore, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useTerms } from '@/features/terms/terms'
import { EvidenceFiles, type Attached } from './Evidence'
import { am } from './messages'
import { om } from './open/messages'
import { givenToOneself } from './open/where-from'
import { DoneSummary } from './officer/DoneSummary'
import { problemOf, useActionSend } from './officer/send'
import { ao } from './officer/messages'
import { todayIso } from './officer/shared'
import { actionRefusal, fieldProblems } from './problems'
import { confidenceWord, day, type Confidence } from './words'

export type ActionDialogKind = 'update' | 'requestDue' | 'changeDue' | 'done' | 'verify' | 'sendBack'

/** What a dialog reports when its change went through: the action as it is now and the sentence to announce. */
export type Done = (next: ActionResponse, said: string) => void

const TEXT_MAX = 4000
const NOTE_MAX = 2000
const REASON_MAX = 500
const CONFIDENCES: readonly Confidence[] = ['ON_TRACK', 'AT_RISK', 'OFF_TRACK']

/**
 * The action page's dialogs (flows AL2–AL4, and the verifier's from flow AM): one FormDialog each (redesign E02 T6c, on
 * TanStack Form), with its fields' problems in words at the field and a refusal in words in the "Not done" alert above
 * the buttons. A change sends the action's version (If-Match) and one idempotency key per dialog, so a double click acts
 * once; a lost race reloads the action ([onStale]).
 */
export function ActionDialog({
  kind,
  action,
  onClose,
  onDone,
  onStale,
}: {
  kind: ActionDialogKind
  action: ActionResponse
  onClose: () => void
  onDone: Done
  onStale: () => void
}) {
  const props = { action, onClose, onDone, onStale }
  switch (kind) {
    case 'update':
      return <UpdateDialog {...props} />
    case 'requestDue':
      return <DueDialog {...props} direct={false} />
    case 'changeDue':
      return <DueDialog {...props} direct />
    case 'done':
      return <DoneDialog {...props} />
    case 'verify':
      return <VerifyDialog {...props} />
    case 'sendBack':
      return <SendBackDialog {...props} />
  }
}

interface DialogProps {
  action: ActionResponse
  onClose: () => void
  onDone: Done
  onStale: () => void
}

/** The owner's words for a refusal: a field's problem at its field, anything else in the alert. */
function useSend(onStale: () => void) {
  const intl = useIntl()
  const terms = useTerms()
  const s = useActionSend({
    onStale,
    fieldWords: (problem) => fieldProblems(intl, problem),
    refusalWords: (problem) => actionRefusal(intl, terms, problem),
  })
  return s
}

/** AL2: "What has happened?", "How is it going?" for the owner, and files: a side sheet (E09 decision 4). */
function UpdateDialog({ action, onClose, onDone, onStale }: DialogProps) {
  const s = useSend(onStale)
  const { intl } = s
  const uploading = useRef(false)
  const form = useAppForm<{ text: string; confidence: Confidence | ''; fileIds: Attached[] }>({
    defaultValues: { text: '', confidence: action.confidence ?? '', fileIds: [] },
  })
  return (
    <FormDialog
      form={form}
      side
      title={intl.formatMessage(am.updateTitle)}
      submitLabel={intl.formatMessage(am.updateSend)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['text', 'confidence', 'fileIds'], async (headers) => {
          const next = await postActionUpdate({
            path: { actionId: action.id },
            headers: { ...headers, 'If-Match': `"${String(action.version)}"` },
            body: {
              text: value.text.trim(),
              ...(action.can.confidence && value.confidence ? { confidence: value.confidence } : {}),
              ...(value.fileIds.length ? { fileIds: value.fileIds.map((f) => f.fileId) } : {}),
            },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(am.updatePosted))
        })
      }
    >
      <form.AppField name="text" validators={{ onDynamic: all(required, atMost(TEXT_MAX)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(am.updateText)} required rows={6} />}
      </form.AppField>
      {action.can.confidence ? (
        <form.AppField name="confidence">
          {(field) => (
            <field.RadioField
              look="boxed"
              label={intl.formatMessage(am.updateHow)}
              hint={intl.formatMessage(am.updateHowHint)}
              options={CONFIDENCES.map((c) => ({ value: c, label: confidenceWord(intl, c) }))}
            />
          )}
        </form.AppField>
      ) : null}
      <form.AppField
        name="fileIds"
        validators={{ onDynamic: () => (uploading.current ? uploadsMessages.wait : undefined) }}
      >
        {(field) => (
          <div data-slot="field" data-invalid={field.state.meta.errors.length ? '' : undefined}>
            <EvidenceFiles
              actionId={action.id}
              files={field.state.value}
              onChange={(change) => {
                field.handleChange(change)
              }}
              onBusy={(busy) => {
                uploading.current = busy
                // Everything is in: "still being added" is no longer true, so the field is checked again.
                if (!busy && field.state.meta.errors.length) field.handleChange((now) => now)
              }}
              label={intl.formatMessage(am.attach)}
              error={problemOf(intl, field.state.meta.errors)}
            />
          </div>
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** AL3: a new date and why; asked for (the secretary or chair agrees) or, under OWNER_WITH_REASON, changed at once. */
function DueDialog({ action, onClose, onDone, onStale, direct }: DialogProps & { direct: boolean }) {
  const s = useSend(onStale)
  const { intl, terms } = s
  const form = useAppForm({ defaultValues: { newDate: '', reason: '' } })
  const current = action.dueDate ? day(intl, action.dueDate) : ''
  // An officer changes the date at once; an owner under OWNER_WITH_REASON changes it and the secretaries are told.
  const explain = direct
    ? action.can.changeOwner
      ? intl.formatMessage(ao.dueOfficer)
      : action.can.requestDue
        ? undefined
        : intl.formatMessage(am.dueOwnerChanges, terms)
    : action.dueChange === 'CHAIR_AGREES'
      ? intl.formatMessage(am.dueChairAgrees, { date: current })
      : intl.formatMessage(am.dueSecretaryAgrees, { ...terms, date: current })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(direct ? am.dueChangeTitle : am.dueTitle)}
      description={explain}
      submitLabel={intl.formatMessage(direct ? am.dueChangeSend : am.dueSend)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['newDate', 'reason'], async (headers) => {
          const options = {
            path: { actionId: action.id },
            headers: { ...headers, 'If-Match': `"${String(action.version)}"` },
            body: { newDate: value.newDate, reason: value.reason.trim() },
            throwOnError: true as const,
          }
          const next = direct ? await changeActionDue(options) : await requestActionDue(options)
          onDone(next.data, intl.formatMessage(direct ? am.dueChanged : am.dueRequested))
        })
      }
    >
      <form.AppField name="newDate" validators={{ onDynamic: all(required, notBefore(todayIso)) }}>
        {(field) => <field.DateField label={intl.formatMessage(am.dueNew)} required min={todayIso()} />}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(REASON_MAX)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(am.dueWhy)} required rows={3} />}
      </form.AppField>
    </FormDialog>
  )
}

/**
 * AL4: "What was done" and the evidence, in a side sheet (E09 decision 4); then it goes to the verifier, never to the
 * owner.
 */
function DoneDialog({ action, onClose, onDone, onStale }: DialogProps) {
  const s = useSend(onStale)
  const { intl, terms } = s
  const uploading = useRef(false)
  // The owner gave it to themselves: nobody else verifies it, so it closes.
  const own = givenToOneself(action)
  const form = useAppForm({ defaultValues: { note: '', fileIds: [] as Attached[] } })
  return (
    <FormDialog
      form={form}
      side
      title={intl.formatMessage(am.doneTitle)}
      {...(own ? {} : { description: intl.formatMessage(am.doneHint) })}
      submitLabel={intl.formatMessage(own ? om.doneAndClose : am.doneSend)}
      // The blue of Marked done (owner feedback 2026-12-19).
      tone="submit"
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['note', 'fileIds'], async (headers) => {
          const next = await markActionDone({
            path: { actionId: action.id },
            headers: { ...headers, 'If-Match': `"${String(action.version)}"` },
            body: {
              note: value.note.trim(),
              ...(value.fileIds.length ? { fileIds: value.fileIds.map((f) => f.fileId) } : {}),
            },
            throwOnError: true,
          })
          onDone(
            next.data,
            own
              ? intl.formatMessage(om.doneOwnSaid)
              : action.organiser
                ? intl.formatMessage(om.doneSaid, { name: action.organiser.name })
                : intl.formatMessage(am.doneSent, terms),
          )
        })
      }
    >
      <form.AppField name="note" validators={{ onDynamic: all(required, atMost(NOTE_MAX)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(am.doneWhat)} required rows={5} />}
      </form.AppField>
      {action.evidenceRequired ? (
        <p className="text-base font-medium">{intl.formatMessage(am.evidenceRequired, terms)}</p>
      ) : null}
      <form.AppField
        name="fileIds"
        validators={{
          // The committee type's rule, said before sending (the server's 422 EVIDENCE_REQUIRED says the same).
          onDynamic: (field) =>
            uploading.current ? uploadsMessages.wait : action.evidenceRequired ? required(field) : undefined,
        }}
      >
        {(field) => (
          <div data-slot="field" data-invalid={field.state.meta.errors.length ? '' : undefined}>
            <EvidenceFiles
              actionId={action.id}
              files={field.state.value}
              onChange={(change) => {
                field.handleChange(change)
              }}
              onBusy={(busy) => {
                uploading.current = busy
                // Everything is in: "still being added" is no longer true, so the field is checked again.
                if (!busy && field.state.meta.errors.length) field.handleChange((now) => now)
              }}
              label={intl.formatMessage(am.evidence)}
              error={problemOf(intl, field.state.meta.errors)}
            />
          </div>
        )}
      </form.AppField>
      {own ? (
        <p className="rounded-md border border-info-border bg-info-bg px-3 py-2.5 text-sm text-info-fg">
          {intl.formatMessage(om.doneOwnNote)}
        </p>
      ) : null}
    </FormDialog>
  )
}

/** Without a committee, whoever gave the action sends it back with what is missing (board `memo-meeting/actions` 4). */
function SendBackDialog({ action, onClose, onDone, onStale }: DialogProps) {
  const s = useSend(onStale)
  const { intl } = s
  const form = useAppForm({ defaultValues: { remark: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(om.sendBack)}
      submitLabel={intl.formatMessage(om.sendBack)}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['remark'], async (headers) => {
          const next = await verifyAction({
            path: { actionId: action.id },
            headers: { ...headers, 'If-Match': `"${String(action.version)}"` },
            body: { decision: 'SEND_BACK', remark: value.remark.trim() },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(am.verifySentBack))
        })
      }
    >
      <form.AppField name="remark" validators={{ onDynamic: all(required, atMost(NOTE_MAX)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(om.whatIsMissing)} required rows={3} />}
      </form.AppField>
    </FormDialog>
  )
}

/** The verifier's choice (flow AM1): what was done, its evidence and memos (T10), then close it, or send it back with what is missing. */
function VerifyDialog({ action, onClose, onDone, onStale }: DialogProps) {
  const s = useSend(onStale)
  const { intl } = s
  const form = useAppForm<{ decision: 'CLOSE' | 'SEND_BACK'; remark: string }>({
    defaultValues: { decision: 'CLOSE', remark: '' },
  })
  const decision = useSelector(form.store, (state) => state.values.decision)
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.verifyTitle)}
      submitLabel={intl.formatMessage(am.verifySend)}
      // Closing it green, sending it back amber (owner feedback 2026-12-19).
      tone={decision === 'CLOSE' ? 'approve' : 'return'}
      onClose={onClose}
      onSubmit={(value) =>
        s.run(['remark'], async (headers) => {
          const next = await verifyAction({
            path: { actionId: action.id },
            headers: { ...headers, 'If-Match': `"${String(action.version)}"` },
            body: { decision: value.decision, ...(value.remark.trim() ? { remark: value.remark.trim() } : {}) },
            throwOnError: true,
          })
          onDone(next.data, intl.formatMessage(value.decision === 'CLOSE' ? am.verifyClosed : am.verifySentBack))
        })
      }
    >
      <DoneSummary action={action} />
      <form.AppField name="decision">
        {(field) => (
          <field.RadioField
            look="boxed"
            label={intl.formatMessage(am.verifyChoice)}
            options={[
              { value: 'CLOSE', label: intl.formatMessage(am.verifyClose) },
              { value: 'SEND_BACK', label: intl.formatMessage(am.verifySendBack) },
            ]}
          />
        )}
      </form.AppField>
      <form.AppField
        name="remark"
        validators={{
          // Required only to send it back (owner feedback 2026-12-19: "Required." like every empty field).
          onDynamic: (field) =>
            (field.fieldApi.form.getFieldValue('decision') === 'SEND_BACK' ? required(field) : undefined) ??
            atMost(NOTE_MAX)(field),
        }}
      >
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(am.verifyRemark)}
            hint={intl.formatMessage(am.verifyRemarkHint)}
            required={decision === 'SEND_BACK'}
            optional
            rows={3}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
