import { X } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import {
  askForMinutesComments,
  changeMinutesDeadline,
  circulateMinutes,
  endMinutesCirculation,
  makeMinutesDraft,
  regenerateMinutesItem,
  reviewMinutes,
  sendMinutesForReview,
  withdrawMinutes,
} from '@/api/generated/sdk.gen'
import type { MinutesCopySetResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { useMinutesWrite } from './data'
import { mn, mnv } from './messages'
import { fieldProblems, ifMatch, itemName, reasonOf, copyLabel, refusal, type Minutes, type MinutesItem } from './words'

const MAX_NOTE = 1_000

/** How a chair agreed outside the app (flow AE1). */
const HOW = ['EMAIL', 'PHONE', 'IN_PERSON', 'OTHER'] as const
type How = (typeof HOW)[number]

/** Each dialog says what happened when it worked ([onDone] with the words), or shows the refusal in words. */
interface StepProps {
  page: Minutes
  onDone: (said: string) => void
  onClose: () => void
}

/** Tomorrow as `YYYY-MM-DD` in the viewer's calendar (the earliest deadline the server accepts). */
function tomorrow(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** A refused write: the server's field errors under their fields (the rest in the "Not done" alert), else in words. */
function refused(intl: ReturnType<typeof useIntl>, problem: unknown): Refusal {
  const fields = fieldProblems(intl, problem)
  return Object.keys(fields).length ? { fields } : refusal(intl, problem)
}

/** "Make the draft" over an existing one: "All your edits will be replaced" (flow AD3). */
export function RemakeDialog({ page, onDone, onClose }: StepProps) {
  const intl = useIntl()
  const write = useMinutesWrite()
  return (
    <FormDialog
      large
      destructive
      title={intl.formatMessage(mn.remakeAllTitle)}
      description={intl.formatMessage(mn.remakeAllWarning)}
      submitLabel={intl.formatMessage(mn.remakeAllConfirm)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={async () => {
        try {
          const body = { replaceEdits: true }
          await write(['remake', body], (key) =>
            makeMinutesDraft({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
          )
          onDone(intl.formatMessage(mn.making))
          return undefined
        } catch (problem) {
          return refusal(intl, problem)
        }
      }}
    />
  )
}

/** "Fill item 5 again from the decision and notes" ("Your edits to item 5 will be replaced"), or "Restore item 6". */
export function FillDialog({
  page,
  item,
  restore,
  onDone,
  onClose,
}: StepProps & { item: MinutesItem; restore: boolean }) {
  const intl = useIntl()
  const write = useMinutesWrite()
  return (
    <FormDialog
      large
      title={
        restore
          ? intl.formatMessage(mnv.restore, { number: item.number })
          : intl.formatMessage(mnv.fillTitle, { number: item.number })
      }
      description={restore ? undefined : intl.formatMessage(mn.fillWarning)}
      submitLabel={
        restore
          ? intl.formatMessage(mnv.restore, { number: item.number })
          : intl.formatMessage(mnv.fillAgainNamed, { number: item.number })
      }
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={async () => {
        try {
          const body = { restore }
          await write(['fill', item.itemId, body], (key) =>
            regenerateMinutesItem({
              path: { meetingId: page.meetingId, itemId: item.itemId },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
          )
          onDone(intl.formatMessage(mnv.filling, { number: item.number }))
          return undefined
        } catch (problem) {
          return refusal(intl, problem)
        }
      }}
    >
      <p className="text-base">{itemName(intl, item)}</p>
    </FormDialog>
  )
}

/** "Send to the chair" (flow AD5); with no chair or vice-chair able to review, offers circulating with a reason. */
export function SendDialog({ page, onDone, onClose, onNoReviewer }: StepProps & { onNoReviewer: () => void }) {
  const intl = useIntl()
  const write = useMinutesWrite()
  return (
    <FormDialog
      large
      title={intl.formatMessage(mn.sendTitle)}
      description={intl.formatMessage(mn.sendLead)}
      submitLabel={intl.formatMessage(mn.send)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={async () => {
        try {
          const headers = ifMatch(page)
          await write(['send', headers], (key) =>
            sendMinutesForReview({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key, ...headers },
              throwOnError: true,
            }),
          )
          onDone(intl.formatMessage(mn.sent))
          return undefined
        } catch (problem) {
          if (reasonOf(problem) === 'NO_REVIEWER') {
            onNoReviewer()
            return undefined
          }
          return refusal(intl, problem)
        }
      }}
    />
  )
}

/** "Circulate for comments" (flow AF): the deadline (optional) and, when nobody could review, why. */
export function CirculateDialog({ page, noReviewer, onDone, onClose }: StepProps & { noReviewer: boolean }) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const form = useAppForm({ defaultValues: { commentsUntil: '', reason: '' } })
  return (
    <FormDialog
      large
      form={form}
      title={intl.formatMessage(noReviewer ? mn.noReviewerTitle : mn.circulateTitle)}
      description={intl.formatMessage(noReviewer ? mn.noReviewer : mn.circulateLead)}
      submitLabel={intl.formatMessage(mn.circulate)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={async ({ commentsUntil, reason }) => {
        try {
          const headers = ifMatch(page)
          const body = {
            ...(commentsUntil ? { commentsUntil } : {}),
            ...(noReviewer ? { reason: reason.trim() } : {}),
          }
          await write(['circulate', body, headers], (key) =>
            circulateMinutes({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key, ...headers },
              body,
              throwOnError: true,
            }),
          )
          onDone(intl.formatMessage(mn.circulated))
          return undefined
        } catch (problem) {
          return refused(intl, problem)
        }
      }}
    >
      <form.AppField name="commentsUntil">
        {(field) => (
          <field.DateField
            label={intl.formatMessage(mn.deadline)}
            hint={intl.formatMessage(mn.deadlineHint)}
            optionalLabel={intl.formatMessage(mn.optional)}
            min={tomorrow()}
          />
        )}
      </form.AppField>
      {noReviewer ? (
        <form.AppField
          name="reason"
          validators={{
            onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(mn.reasonRequired)),
          }}
        >
          {(field) => (
            <field.TextareaField label={intl.formatMessage(mn.whyNoReview)} required rows={3} maxLength={MAX_NOTE} />
          )}
        </form.AppField>
      ) : null}
    </FormDialog>
  )
}

/** A secretary records the chair's agreement given outside the app: how, and a note (flow AE1). */
export function OnBehalfDialog({ page, onDone, onClose }: StepProps) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const groupId = useId()
  const form = useAppForm<{ how: How; comment: string }>({ defaultValues: { how: 'EMAIL', comment: '' } })
  return (
    <FormDialog
      large
      form={form}
      title={intl.formatMessage(mn.recordAgreementTitle)}
      description={page.reviewer ? intl.formatMessage(mnv.withReviewer, { name: page.reviewer.name }) : undefined}
      submitLabel={intl.formatMessage(mn.record)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={async ({ how, comment }) => {
        try {
          const headers = ifMatch(page)
          const body = { decision: 'AGREE' as const, how, ...(comment.trim() ? { comment: comment.trim() } : {}) }
          await write(['behalf', body, headers], (key) =>
            reviewMinutes({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key, ...headers },
              body,
              throwOnError: true,
            }),
          )
          onDone(intl.formatMessage(mn.agreementRecorded))
          return undefined
        } catch (problem) {
          return refused(intl, problem)
        }
      }}
    >
      {/* A radio set is named by its legend, so it is a plain form field, not a labelled `Field`. */}
      <form.Field name="how">
        {(field) => (
          <fieldset className="flex flex-col gap-2" aria-labelledby={groupId}>
            <legend id={groupId} className="text-sm font-medium">
              {intl.formatMessage(mn.howAgreed)}
            </legend>
            <RadioGroup
              aria-labelledby={groupId}
              value={field.state.value}
              onValueChange={(value) => {
                const next = HOW.find((h) => h === value)
                if (next) field.handleChange(next)
              }}
            >
              {HOW.map((h) => (
                <label key={h} className="flex items-center gap-3 py-1 text-base">
                  <RadioGroupItem value={h} />
                  {intl.formatMessage(mn[h])}
                </label>
              ))}
            </RadioGroup>
          </fieldset>
        )}
      </form.Field>
      <form.AppField name="comment">
        {(field) => (
          <field.TextField
            label={intl.formatMessage(mn.agreementNote)}
            hint={intl.formatMessage(mn.agreementNoteHint)}
            optionalLabel={intl.formatMessage(mn.optional)}
            maxLength={MAX_NOTE}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** "Take back to draft…" and "End the comment period now…": each with a reason (flow AF4). */
export function ReasonDialog({ page, kind, onDone, onClose }: StepProps & { kind: 'withdraw' | 'end' }) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const withdraw = kind === 'withdraw'
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      large
      form={form}
      destructive={withdraw}
      title={intl.formatMessage(withdraw ? mn.withdrawTitle : mn.endTitle)}
      description={intl.formatMessage(withdraw ? mn.withdrawLead : mn.endLead)}
      submitLabel={intl.formatMessage(withdraw ? mn.withdrawConfirm : mn.endConfirm)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={async ({ reason }) => {
        try {
          const headers = ifMatch(page)
          const body = { reason: reason.trim() }
          const options = (key: string) => ({
            path: { meetingId: page.meetingId },
            headers: { 'Idempotency-Key': key, ...headers },
            body,
            throwOnError: true as const,
          })
          await write([kind, body, headers], (key) =>
            withdraw ? withdrawMinutes(options(key)) : endMinutesCirculation(options(key)),
          )
          onDone(intl.formatMessage(withdraw ? mn.withdrawn : mn.ended))
          return undefined
        } catch (problem) {
          return refused(intl, problem)
        }
      }}
    >
      <form.AppField
        name="reason"
        validators={{ onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(mn.reasonRequired)) }}
      >
        {(field) => (
          <field.TextareaField label={intl.formatMessage(mn.reason)} required rows={3} maxLength={MAX_NOTE} />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** "Change the deadline" of circulated minutes (tomorrow at the earliest). */
export function DeadlineDialog({ page, onDone, onClose }: StepProps) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const form = useAppForm({ defaultValues: { commentsUntil: page.commentsUntil?.slice(0, 10) ?? '' } })
  return (
    <FormDialog
      large
      form={form}
      title={intl.formatMessage(mn.changeDeadlineTitle)}
      submitLabel={intl.formatMessage(mn.save)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={async ({ commentsUntil }) => {
        try {
          const headers = ifMatch(page)
          const body = { commentsUntil }
          await write(['deadline', body, headers], (key) =>
            changeMinutesDeadline({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key, ...headers },
              body,
              throwOnError: true,
            }),
          )
          onDone(intl.formatMessage(mn.deadlineChanged))
          return undefined
        } catch (problem) {
          return refused(intl, problem)
        }
      }}
    >
      <form.AppField
        name="commentsUntil"
        validators={{ onDynamic: ({ value }) => (value ? undefined : intl.formatMessage(mn.dateRange)) }}
      >
        {(field) => <field.DateField label={intl.formatMessage(mn.deadline)} required min={tomorrow()} />}
      </form.AppField>
    </FormDialog>
  )
}

/** "Ask someone else for comments…" (flow AF4): people (1 to 20) and the items they read. */
export function AskDialog({ page, items, onDone, onClose }: StepProps & { items: MinutesItem[] }) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const form = useAppForm({
    defaultValues: { picked: undefined as Picked | undefined, userIds: [] as Picked[], itemIds: [] as string[] },
  })
  return (
    <FormDialog
      side
      large
      form={form}
      title={intl.formatMessage(mn.askTitle)}
      description={intl.formatMessage(mn.askLead)}
      submitLabel={intl.formatMessage(mn.askSend)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={async ({ userIds, itemIds }) => {
        try {
          const chosen = new Set(itemIds)
          const body = {
            userIds: userIds.map((p) => p.id),
            itemIds: items.filter((i) => chosen.has(i.itemId)).map((i) => i.itemId),
          }
          await write(['ask', body], (key) =>
            askForMinutesComments({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
          )
          onDone(intl.formatMessage(mn.asked))
          return undefined
        } catch (problem) {
          return refused(intl, problem)
        }
      }}
    >
      <form.AppField
        name="userIds"
        validators={{ onDynamic: ({ value }) => (value.length ? undefined : intl.formatMessage(mn.askNobody)) }}
      >
        {(people) => (
          <people.CustomField label={intl.formatMessage(mn.askPerson)}>
            {(p) => (
              <form.Field name="picked">
                {(picked) => (
                  <>
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <PeoplePicker
                          id={p.id}
                          kind="user"
                          value={picked.state.value}
                          onChange={(next) => {
                            picked.handleChange(next)
                          }}
                          invalid={p['aria-invalid']}
                          describedBy={p['aria-describedby']}
                        />
                      </div>
                      <Button
                        variant="outline"
                        disabled={!picked.state.value}
                        onClick={() => {
                          const person = picked.state.value
                          if (person && !people.state.value.some((q) => q.id === person.id)) {
                            people.handleChange([...people.state.value, person])
                          }
                          picked.handleChange(undefined)
                        }}
                      >
                        {intl.formatMessage(mn.askAdd)}
                      </Button>
                    </div>
                    {people.state.value.length ? (
                      <ul aria-label={intl.formatMessage(mn.askPeopleList)} className="flex flex-wrap gap-2">
                        {people.state.value.map((q) => (
                          <li key={q.id} className="flex items-center gap-1 rounded-full border ps-3">
                            {q.label}
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={intl.formatMessage(mnv.removePerson, { name: q.label })}
                              onClick={() => {
                                people.handleChange(people.state.value.filter((r) => r.id !== q.id))
                              }}
                            >
                              <X aria-hidden="true" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </>
                )}
              </form.Field>
            )}
          </people.CustomField>
        )}
      </form.AppField>
      <form.AppField
        name="itemIds"
        validators={{ onDynamic: ({ value }) => (value.length ? undefined : intl.formatMessage(mn.askNoItem)) }}
      >
        {(field) => (
          <field.CheckboxGroupField
            legend={intl.formatMessage(mn.askItems)}
            options={items.map((i) => ({ value: i.itemId, label: itemName(intl, i) }))}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** "See the copy for…" (flow AD4): each distinct copy with who reads it and what it leaves out; shows the one chosen. */
export function CopyForDialog({
  copies,
  onShow,
  onClose,
}: {
  copies: MinutesCopySetResponse[]
  onShow: (copy: MinutesCopySetResponse) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const groupId = useId()
  const form = useAppForm({ defaultValues: { setKey: copies[0]?.setKey ?? '' } })
  return (
    <FormDialog
      large
      form={form}
      title={intl.formatMessage(mn.seeCopyFor)}
      submitLabel={intl.formatMessage(mn.showCopy)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={({ setKey }) => {
        const copy = copies.find((c) => c.setKey === setKey)
        if (copy) onShow(copy)
        return Promise.resolve(undefined)
      }}
    >
      <form.Field name="setKey">
        {(field) => (
          <fieldset className="flex flex-col gap-1" aria-labelledby={groupId}>
            <legend id={groupId} className="text-sm font-medium">
              {intl.formatMessage(mn.copyChoose)}
            </legend>
            <RadioGroup
              aria-labelledby={groupId}
              value={field.state.value}
              onValueChange={(value) => {
                field.handleChange(String(value))
              }}
            >
              {copies.map((c) => (
                <label key={c.setKey} className="flex items-center gap-3 py-1 text-base">
                  <RadioGroupItem value={c.setKey} />
                  {copyLabel(intl, c)}
                </label>
              ))}
            </RadioGroup>
          </fieldset>
        )}
      </form.Field>
    </FormDialog>
  )
}
