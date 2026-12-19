import { useState } from 'react'
import { useIntl } from 'react-intl'
import { agreeAgenda, commentOnAgenda, decideLateItem, decideLatePaper } from '@/api/generated/sdk.gen'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { RadioField } from '@/components/ui/radio-field'
import { all, atMost, FormRefusal, required, useAppForm, useFormSubmit } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { newIdempotencyKey } from '@/lib/idempotency'
import { waitingForChair, type Waiting } from './draft'
import { ap, apv, purposeLabels } from './messages'
import { useAgenda } from './useAgenda'

/** "Record the chair's agreement" (flow O2): the secretary records an agreement given outside the app, and how. */
export function RecordAgreementDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const { meeting, change, announce } = useAgenda()
  const form = useAppForm({ defaultValues: { note: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(ap.recordAgreementTitle)}
      description={intl.formatMessage(ap.recordAgreementLead)}
      submitLabel={intl.formatMessage(ap.recordAgreementSubmit)}
      cancelLabel={intl.formatMessage(ap.cancel)}
      onClose={onClose}
      onSubmit={async ({ note }) => {
        const out = await change((headers) =>
          agreeAgenda({
            path: { meetingId: meeting.id },
            headers,
            body: { onBehalf: true, note: note.trim() },
            throwOnError: true,
          }),
        )
        if (out.draft) {
          announce(intl.formatMessage(ap.agreementRecorded))
          onClose()
          return undefined
        }
        return Object.keys(out.fields).length ? { fields: out.fields } : out.refusal
      }}
    >
      <form.AppField name="note" validators={{ onDynamic: all(required, atMost(500)) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(ap.howGivenField)}
            hint={intl.formatMessage(ap.howGivenHint)}
            required
            dir="auto"
            rows={2}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/**
 * The chair's side (flow Q1): while the first publication waits for the agreement, "Agree the agenda"; at any time a
 * comment to the secretaries. The secretaries read the chair's comments here too.
 *
 * The comment is the kit's form (owner feedback 2026-12-19): "Send comments" checks it (required, at most 2,000
 * characters), then re-checks as the chair types; a refusal of the comment or of "Agree the agenda" shows in the kit's
 * "Not done" alert above the buttons.
 */
export function ChairPanel() {
  const intl = useIntl()
  const { draft, meeting, change, announce } = useAgenda()
  const form = useAppForm({ defaultValues: { text: '' } })
  const { ref, submit, busy, notDone } = useFormSubmit(form)
  const [agreeRefusal, setAgreeRefusal] = useState<string>()
  const [confirming, setConfirming] = useState(false)
  const awaiting = draft.chairAgreementRequired && !draft.chairAgreement && draft.currentRevision === 0
  if (!draft.canAgree && !draft.chairComments.length) return null

  const send = async ({ text }: { text: string }) => {
    setAgreeRefusal(undefined)
    const out = await change(() =>
      commentOnAgenda({
        path: { meetingId: meeting.id },
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: { text: text.trim() },
        throwOnError: true,
      }),
    )
    if (out.draft) {
      form.reset()
      announce(intl.formatMessage(ap.commentSent))
      return undefined
    }
    return out.fields.text ? { fields: { text: out.fields.text } } : out.refusal
  }

  const agree = async () => {
    setAgreeRefusal(undefined)
    const out = await change((headers) =>
      agreeAgenda({ path: { meetingId: meeting.id }, headers, body: {}, throwOnError: true }),
    )
    if (out.draft) announce(intl.formatMessage(ap.agreedDone))
    else setAgreeRefusal(out.refusal)
  }
  // The refusal of the last thing tried: the comment's, or the agreement's.
  const refusals = agreeRefusal ? [agreeRefusal] : notDone

  return (
    <section aria-labelledby="agenda-chair" className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5">
      <h2 id="agenda-chair" className="text-base font-semibold">
        {draft.canAgree && awaiting ? intl.formatMessage(ap.chairWaiting) : intl.formatMessage(ap.chairComments)}
      </h2>
      {draft.chairComments.length ? (
        <ul className="flex flex-col gap-2">
          {draft.chairComments.map((c) => (
            <li key={c.id} className="rounded-md bg-muted/40 p-2 text-sm">
              <p className="text-muted-foreground">
                {intl.formatMessage(apv.commentBy, {
                  name: c.by?.name ?? '',
                  when: intl.formatDate(c.at, { dateStyle: 'medium', timeStyle: 'short' }),
                })}
              </p>
              <p dir="auto" className="whitespace-pre-line">
                {c.text}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      {draft.canAgree ? (
        <form
          ref={ref}
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit(send)
          }}
        >
          <form.AppField name="text" validators={{ onDynamic: all(required, atMost(2000)) }}>
            {(field) => (
              <field.TextareaField label={intl.formatMessage(ap.commentField)} required dir="auto" rows={3} />
            )}
          </form.AppField>
          <FormRefusal sentences={refusals} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" disabled={busy}>
              {intl.formatMessage(ap.sendComments)}
            </Button>
            {awaiting ? (
              <Button
                variant="approve"
                onClick={() => {
                  setConfirming(true)
                }}
              >
                {intl.formatMessage(ap.agreeAgenda)}
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}
      {confirming ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirming(false)
          }}
          title={intl.formatMessage(ap.agreeTitle)}
          description={intl.formatMessage(ap.agreeText)}
          confirmLabel={intl.formatMessage(ap.agreeAgenda)}
          cancelLabel={intl.formatMessage(ap.notYet)}
          tone="approve"
          onConfirm={() => void agree()}
        />
      ) : null}
    </section>
  )
}

/**
 * Late papers waiting for the chair (flow Q2): the person who decides for the item (the server's `decides`: the chair,
 * or the vice-chair when the chair is recused, E04 §1.7) agrees or says "Not this meeting"; a secretary records the
 * chair's answer on their behalf, with how it was given.
 */
export function LatePapers() {
  const intl = useIntl()
  const { draft } = useAgenda()
  const waiting = waitingForChair(draft)
  const deciding = waiting.some((w) => w.item.decides)
  if (!waiting.length || (!deciding && !draft.canEdit)) return null
  return (
    <section
      aria-labelledby="agenda-late"
      className="flex flex-col gap-3 rounded-lg border border-status-warn-fg/40 bg-card px-4 py-3.5"
    >
      <h2 id="agenda-late" className="text-base font-semibold">
        {intl.formatMessage(deciding ? ap.lateForYou : ap.lateWaiting)}
      </h2>
      <ul className="flex flex-col gap-3">
        {waiting.map((w) => (
          <LatePaper key={w.paper?.id ?? w.item.id} waiting={w} />
        ))}
      </ul>
    </section>
  )
}

function LatePaper({ waiting }: { waiting: Waiting }) {
  const intl = useIntl()
  const { draft, meeting, change, announce } = useAgenda()
  const [dialog, setDialog] = useState<'decline' | 'record'>()
  const [refusal, setRefusal] = useState<string>()
  const { item, paper } = waiting
  const title = paper ? intl.formatMessage(apv.paperOfItem, { paper: paper.title, item: item.title }) : item.title
  const facts = [
    item.memoReference,
    item.purpose ? intl.formatMessage(purposeLabels[item.purpose]) : undefined,
    paper?.pages ? intl.formatMessage(apv.pages, { count: paper.pages }) : undefined,
  ].filter(Boolean)

  // A refusal of the dialog's answer shows in the dialog; of the row's buttons, under them in the kit's alert.
  const decide = async (agree: boolean, onBehalf: boolean, note?: string): Promise<string | undefined> => {
    setRefusal(undefined)
    const body = { agree, onBehalf, ...(note ? { note } : {}) }
    const out = await change((headers) =>
      paper
        ? decideLatePaper({ path: { meetingId: meeting.id, paperId: paper.id }, headers, body, throwOnError: true })
        : decideLateItem({ path: { meetingId: meeting.id, itemId: item.id }, headers, body, throwOnError: true }),
    )
    if (out.draft) {
      announce(intl.formatMessage(agree ? apv.lateAgreed : apv.lateDeclined, { title }))
      return undefined
    }
    if (!onBehalf) setRefusal(out.refusal)
    return Object.keys(out.fields).length ? Object.values(out.fields).join(' ') : out.refusal
  }

  return (
    <li className="flex flex-col gap-2">
      <p dir="auto" className="font-medium">
        {title}
      </p>
      {facts.length ? <p className="text-sm text-muted-foreground">{facts.join(' · ')}</p> : null}
      {draft.paperDeadline ? (
        <p className="text-sm">
          {intl.formatMessage(apv.dueOn, {
            date: intl.formatDate(`${draft.paperDeadline}T12:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' }),
          })}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {item.decides ? (
          <>
            {/* Not this meeting in the red of Declined, Agree to include it green (owner feedback 2026-12-19). */}
            <Button
              variant="reject"
              onClick={() => {
                setDialog('decline')
              }}
            >
              {intl.formatMessage(ap.notThisMeeting)}
            </Button>
            <Button variant="approve" onClick={() => void decide(true, false)}>
              {intl.formatMessage(ap.agreeInclude)}
            </Button>
          </>
        ) : draft.canEdit ? (
          <Button
            variant="outline"
            onClick={() => {
              setDialog('record')
            }}
          >
            {intl.formatMessage(ap.recordAnswer)}
          </Button>
        ) : null}
      </div>
      <FormRefusal sentences={refusal ? [refusal] : []} />
      {dialog === 'decline' ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(undefined)
          }}
          title={intl.formatMessage(apv.declineTitle, { title })}
          description={intl.formatMessage(paper ? ap.declinePaperText : ap.declineText)}
          confirmLabel={intl.formatMessage(ap.notThisMeeting)}
          cancelLabel={intl.formatMessage(ap.cancel)}
          onConfirm={() => void decide(false, false)}
        />
      ) : null}
      {dialog === 'record' ? (
        <RecordAnswerDialog
          title={title}
          declineText={intl.formatMessage(paper ? ap.declinePaperText : ap.declineText)}
          onDecide={decide}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
    </li>
  )
}

function RecordAnswerDialog({
  title,
  declineText,
  onDecide,
  onClose,
}: {
  title: string
  declineText: string
  onDecide: (agree: boolean, onBehalf: boolean, note?: string) => Promise<string | undefined>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { agree: true, note: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(apv.recordAnswerTitle, { title })}
      description={intl.formatMessage(ap.recordAnswerLead)}
      submitLabel={intl.formatMessage(ap.recordAnswerSubmit)}
      cancelLabel={intl.formatMessage(ap.cancel)}
      onClose={onClose}
      onSubmit={async ({ agree, note }) => {
        const refused = await onDecide(agree, true, note.trim())
        if (!refused) onClose()
        return refused
      }}
    >
      <form.AppField name="agree">
        {(field) => (
          <RadioField
            label={intl.formatMessage(ap.chairAnswer)}
            value={field.state.value ? 'agree' : 'decline'}
            onValueChange={(next) => {
              field.handleChange(next === 'agree')
            }}
            itemClassName="py-1"
            options={[
              {
                value: 'agree',
                label: <span className="font-medium">{intl.formatMessage(ap.agreeInclude)}</span>,
              },
              {
                value: 'decline',
                label: <span className="font-medium">{intl.formatMessage(ap.notThisMeeting)}</span>,
                detail: declineText,
              },
            ]}
          />
        )}
      </form.AppField>
      <form.AppField name="note" validators={{ onDynamic: all(required, atMost(500)) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(ap.howGivenField)}
            hint={intl.formatMessage(ap.howGivenHint)}
            required
            dir="auto"
            rows={2}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
