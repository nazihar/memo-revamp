import { useSelector } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useRef } from 'react'
import { useIntl } from 'react-intl'
import { getMinutesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { reviewMinutes } from '@/api/generated/sdk.gen'
import { UnsavedChangesGuard } from '@/components/page/FormPage'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/ui/confirm'
import { atMost, FormRefusal, required, useAppForm, useFormSubmit, type Refusal } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { CardFrame } from '@/features/memo/aside/state-card'
import { refreshMeetings } from '@/features/meetings/shared'
import { useMinutesWrite } from './data'
import { mn } from './messages'
import { fieldProblems, ifMatch, refusal, type Minutes } from './words'

const MAX_NOTE = 1_000

type Decision = 'AGREE' | 'RETURN'

/**
 * The chair's review (flow AE1; the `Minutes` boards, 2026-12-17): comments to the secretary, then "Send back with
 * comments" (a comment required) or "Ready to circulate". Reading the draft and suggesting changes in the document
 * (review mode: tracked changes the secretary accepts or rejects) are in the header. Sent back, the reviewer reads the
 * minutes no more: they go back to the meeting.
 *
 * The comment is the kit's form (owner feedback 2026-12-19): checked when a button is pressed, then on every change;
 * "Required." only for "Send back" (the hint says so, and the label carries no "(optional)"); a refusal in "Not done".
 */
export function ReviewCard({ page }: { page: Minutes }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const write = useMinutesWrite()
  const [confirm, confirmDialog] = useConfirm()
  const form = useAppForm({ defaultValues: { comment: '' } })
  const { ref, submit, busy, notDone } = useFormSubmit(form)
  const entered = useSelector(form.store, (st) => st.isDirty && !st.isDefaultValue)
  // The button pressed last: the comment is required only to send the draft back.
  const decision = useRef<Decision>('AGREE')

  const review =
    (chosen: Decision) =>
    async ({ comment }: { comment: string }): Promise<Refusal | undefined> => {
      try {
        const body = { decision: chosen, ...(comment.trim() ? { comment: comment.trim() } : {}) }
        const headers = ifMatch(page)
        const result = await write(
          { body, headers },
          (key) =>
            reviewMinutes({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key, ...headers },
              body,
              throwOnError: true,
            }),
          chosen === 'AGREE',
        )
        if (chosen === 'RETURN') {
          // 204: the draft is back with the secretary and the chair reads it no more.
          toast.show(intl.formatMessage(mn.sentBack), 'success')
          queryClient.removeQueries({ queryKey: getMinutesQueryKey({ path: { meetingId: page.meetingId } }) })
          await refreshMeetings(queryClient)
          await navigate({ to: '/meetings/$meetingId', params: { meetingId: page.meetingId } })
          return undefined
        }
        const after = (result.data as Minutes | undefined)?.state
        toast.show(intl.formatMessage(after === 'CIRCULATED' ? mn.agreedCirculated : mn.agreedChanges), 'success')
        return undefined
      } catch (problem) {
        const fields = fieldProblems(intl, problem)
        return fields.comment ? { fields: { comment: fields.comment } } : refusal(intl, problem)
      }
    }

  const send = (chosen: Decision) => {
    decision.current = chosen
    return submit(review(chosen))
  }

  return (
    <CardFrame id="minutes-review" title={intl.formatMessage(mn.yourReview)} sub={intl.formatMessage(mn.suggestHint)}>
      <form
        ref={ref}
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void send('RETURN')
        }}
      >
        <form.AppField
          name="comment"
          validators={{
            onDynamic: (field) =>
              (decision.current === 'RETURN' ? required(field) : undefined) ?? atMost(MAX_NOTE)(field),
          }}
        >
          {(field) => (
            <field.TextareaField
              label={intl.formatMessage(mn.commentsToSecretary)}
              hint={intl.formatMessage(mn.commentsHint)}
              rows={3}
            />
          )}
        </form.AppField>
        <FormRefusal sentences={notDone} />
        <div className="flex flex-wrap justify-end gap-2">
          {/* Send back amber, as Returned (owner feedback 2026-12-19). */}
          <Button type="submit" variant="return" disabled={busy}>
            {intl.formatMessage(mn.sendBack)}
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              confirm({
                title: intl.formatMessage(mn.readyToCirculateTitle),
                description: intl.formatMessage(mn.readyToCirculateText),
                confirmLabel: intl.formatMessage(mn.readyToCirculate),
                onConfirm: () => void send('AGREE'),
              })
            }}
          >
            {intl.formatMessage(mn.readyToCirculate)}
          </Button>
        </div>
        <UnsavedChangesGuard when={entered && !busy} />
      </form>
      {confirmDialog}
    </CardFrame>
  )
}
