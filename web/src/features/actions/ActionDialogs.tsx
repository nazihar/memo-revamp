import { useSelector } from '@tanstack/react-form'
import { useIntl } from 'react-intl'
import {
  changeActionDue,
  markActionDone,
  postActionUpdate,
  requestActionDue,
  verifyAction,
} from '@/api/generated/sdk.gen'
import type { ActionResponse } from '@/api/generated/types.gen'
import { useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useTerms } from '@/features/terms/terms'
import { EvidenceFiles, type Attached } from './Evidence'
import { am } from './messages'
import { DoneSummary } from './officer/DoneSummary'
import { Choice, ChoiceGroup } from './officer/Frame'
import { problemOf, useActionSend } from './officer/send'
import { ao } from './officer/messages'
import { actionRefusal, fieldProblems } from './problems'
import { confidenceWord, day, type Confidence } from './words'

export type ActionDialogKind = 'update' | 'requestDue' | 'changeDue' | 'done' | 'verify'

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
    fieldWords: (problem) => fieldProblems(intl, terms, problem),
    refusalWords: (problem) => actionRefusal(intl, terms, problem),
  })
  /** "This is needed." for a blank text. */
  const needed = ({ value }: { value: string }) => (value.trim() ? undefined : intl.formatMessage(am.fieldRequired))
  return { ...s, needed }
}

/** AL2: "What has happened?", "How is it going?" for the owner, and files. */
function UpdateDialog({ action, onClose, onDone, onStale }: DialogProps) {
  const s = useSend(onStale)
  const { intl } = s
  const form = useAppForm<{ text: string; confidence: Confidence | ''; fileIds: Attached[] }>({
    defaultValues: { text: '', confidence: action.confidence ?? '', fileIds: [] },
  })
  return (
    <FormDialog
      form={form}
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
      <form.AppField name="text" validators={{ onDynamic: s.needed }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(am.updateText)} required rows={6} maxLength={TEXT_MAX} />
        )}
      </form.AppField>
      {action.can.confidence ? (
        <form.AppField name="confidence">
          {(field) => (
            <ChoiceGroup
              label={intl.formatMessage(am.updateHow)}
              describedBy="action-confidence-hint"
              value={field.state.value || undefined}
              onValueChange={(next) => {
                field.handleChange(next)
              }}
              error={problemOf(intl, field.state.meta.errors)}
              after={
                <p id="action-confidence-hint" className="text-xs text-muted-foreground">
                  {intl.formatMessage(am.updateHowHint)}
                </p>
              }
            >
              {CONFIDENCES.map((c) => (
                <Choice key={c} value={c}>
                  {confidenceWord(intl, c)}
                </Choice>
              ))}
            </ChoiceGroup>
          )}
        </form.AppField>
      ) : null}
      <form.AppField name="fileIds">
        {(field) => (
          <div data-slot="field" data-invalid={field.state.meta.errors.length ? '' : undefined}>
            <EvidenceFiles
              actionId={action.id}
              files={field.state.value}
              onChange={(files) => {
                field.handleChange(files)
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
      <form.AppField name="newDate" validators={{ onDynamic: s.needed }}>
        {(field) => <field.DateField label={intl.formatMessage(am.dueNew)} required />}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: s.needed }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(am.dueWhy)} required rows={3} maxLength={REASON_MAX} />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** AL4: "What was done" and the evidence; then it goes to the verifier, never to the owner. */
function DoneDialog({ action, onClose, onDone, onStale }: DialogProps) {
  const s = useSend(onStale)
  const { intl, terms } = s
  const form = useAppForm({ defaultValues: { note: '', fileIds: [] as Attached[] } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.doneTitle)}
      description={intl.formatMessage(am.doneHint)}
      submitLabel={intl.formatMessage(am.doneSend)}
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
          onDone(next.data, intl.formatMessage(am.doneSent, terms))
        })
      }
    >
      <form.AppField name="note" validators={{ onDynamic: s.needed }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(am.doneWhat)} required rows={5} maxLength={NOTE_MAX} />
        )}
      </form.AppField>
      {action.evidenceRequired ? (
        <p className="text-base font-medium">{intl.formatMessage(am.evidenceRequired, terms)}</p>
      ) : null}
      <form.AppField
        name="fileIds"
        validators={{
          // The committee type's rule, said before sending (the server's 422 EVIDENCE_REQUIRED says the same).
          onDynamic: ({ value }) =>
            action.evidenceRequired && !value.length ? intl.formatMessage(am.fieldEvidenceRequired, terms) : undefined,
        }}
      >
        {(field) => (
          <div data-slot="field" data-invalid={field.state.meta.errors.length ? '' : undefined}>
            <EvidenceFiles
              actionId={action.id}
              files={field.state.value}
              onChange={(files) => {
                field.handleChange(files)
              }}
              label={intl.formatMessage(am.evidence)}
              error={problemOf(intl, field.state.meta.errors)}
            />
          </div>
        )}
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
          <ChoiceGroup
            label={intl.formatMessage(am.verifyChoice)}
            value={field.state.value}
            onValueChange={(next) => {
              field.handleChange(next)
            }}
          >
            <Choice value="CLOSE">{intl.formatMessage(am.verifyClose)}</Choice>
            <Choice value="SEND_BACK">{intl.formatMessage(am.verifySendBack)}</Choice>
          </ChoiceGroup>
        )}
      </form.AppField>
      <form.AppField
        name="remark"
        validators={{
          onDynamic: ({ value, fieldApi }) =>
            fieldApi.form.getFieldValue('decision') === 'SEND_BACK' && !value.trim()
              ? intl.formatMessage(am.fieldRemarkRequired)
              : undefined,
        }}
      >
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(am.verifyRemark)}
            hint={intl.formatMessage(am.verifyRemarkHint)}
            required={decision === 'SEND_BACK'}
            optionalLabel={intl.formatMessage(am.optional)}
            rows={3}
            maxLength={NOTE_MAX}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
