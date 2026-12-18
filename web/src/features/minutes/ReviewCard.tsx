import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { getMinutesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { reviewMinutes } from '@/api/generated/sdk.gen'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/toast-context'
import { CardFrame } from '@/features/memo/aside/state-card'
import { refreshMeetings } from '@/features/meetings/shared'
import { useMinutesWrite } from './data'
import { REFUSAL } from './look'
import { mn } from './messages'
import { fieldProblems, ifMatch, refusal, type Minutes } from './words'

const MAX_NOTE = 1_000

/**
 * The chair's review (flow AE1; the `Minutes` boards, 2026-12-17): comments to the secretary, then "Send back with
 * comments" (a comment required) or "Ready to circulate". Reading the draft and suggesting changes in the document
 * (review mode: tracked changes the secretary accepts or rejects) are in the header. Sent back, the reviewer reads the
 * minutes no more: they go back to the meeting.
 */
export function ReviewCard({ page }: { page: Minutes }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const write = useMinutesWrite()
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string>()
  const [refused, setRefused] = useState<string>()
  const [busy, setBusy] = useState(false)
  const commentRef = useRef<HTMLTextAreaElement>(null)

  const review = async (decision: 'AGREE' | 'RETURN') => {
    setError(undefined)
    setRefused(undefined)
    if (decision === 'RETURN' && !comment.trim()) {
      setError(intl.formatMessage(mn.sayWhat))
      commentRef.current?.focus()
      return
    }
    setBusy(true)
    try {
      const body = { decision, ...(comment.trim() ? { comment: comment.trim() } : {}) }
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
        decision === 'AGREE',
      )
      if (decision === 'RETURN') {
        // 204: the draft is back with the secretary and the chair reads it no more.
        toast.show(intl.formatMessage(mn.sentBack), 'success')
        queryClient.removeQueries({ queryKey: getMinutesQueryKey({ path: { meetingId: page.meetingId } }) })
        await refreshMeetings(queryClient)
        await navigate({ to: '/meetings/$meetingId', params: { meetingId: page.meetingId } })
        return
      }
      const after = (result.data as Minutes | undefined)?.state
      toast.show(intl.formatMessage(after === 'CIRCULATED' ? mn.agreedCirculated : mn.agreedChanges), 'success')
    } catch (problem) {
      const fields = fieldProblems(intl, problem)
      if (fields.comment) {
        setError(fields.comment)
        commentRef.current?.focus()
      } else setRefused(refusal(intl, problem))
    } finally {
      setBusy(false)
    }
  }

  return (
    <CardFrame id="minutes-review" title={intl.formatMessage(mn.yourReview)} sub={intl.formatMessage(mn.suggestHint)}>
      <Field
        label={intl.formatMessage(mn.commentsToSecretary)}
        optionalLabel={intl.formatMessage(mn.optional)}
        error={error}
      >
        {(p) => (
          <Textarea
            {...p}
            ref={commentRef}
            name="comment"
            rows={3}
            maxLength={MAX_NOTE}
            value={comment}
            onChange={(e) => {
              setComment(e.target.value)
            }}
          />
        )}
      </Field>
      {refused ? (
        <p role="alert" className={`${REFUSAL} text-sm`}>
          {refused}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void review('RETURN')}>
          {intl.formatMessage(mn.sendBack)}
        </Button>
        <Button disabled={busy} onClick={() => void review('AGREE')}>
          {intl.formatMessage(mn.readyToCirculate)}
        </Button>
      </div>
    </CardFrame>
  )
}
