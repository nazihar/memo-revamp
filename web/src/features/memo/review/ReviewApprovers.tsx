import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { listMemoApprovalsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView, SubmissionResponse } from '@/api/generated/types.gen'
import { ProgressTimeline } from '../progress/ProgressTimeline'
import type { Timeline } from '../progress/progress-model'
import { rvm } from './review-messages'

/**
 * **The approvals so far** (the `Memo` board, 2026-12-14): the round as one timeline in the Overview of a reader who is
 * not its author while it is in review. Who submitted it, each decision with its remark and how its decider signed in,
 * the step that has it now ("Waiting for you since …" for its holder), the steps to come, and the earlier rounds folded.
 * Decisions since the reader's last visit are marked New. It takes the place of the right column's Approvers and of
 * the History tab.
 */
export function ReviewApprovers({
  view,
  me,
  timeline,
  papers,
}: {
  view: MemoView
  me: string | undefined
  timeline: Timeline
  papers: SubmissionResponse[] | undefined
}) {
  const intl = useIntl()
  const stamps = useQuery(listMemoApprovalsOptions({ path: { id: view.id } }))
  return (
    <ProgressTimeline
      view={view}
      me={me}
      timeline={timeline}
      papers={papers}
      stamps={stamps.data}
      heading={{ title: intl.formatMessage(rvm.approvalsSoFar) }}
    />
  )
}
