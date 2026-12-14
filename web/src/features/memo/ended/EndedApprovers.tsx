import { useQuery } from '@tanstack/react-query'
import { Info } from 'lucide-react'
import { useIntl, type IntlShape } from 'react-intl'
import { listMemoApprovalsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView, SubmissionResponse } from '@/api/generated/types.gen'
import { cm } from '../aside/aside-messages'
import { statusIcon } from '../memo-status'
import type { OutcomeFacts } from '../overview/outcome-facts'
import { ProgressTimeline, type TimelineEnd } from '../progress/ProgressTimeline'
import type { Timeline } from '../progress/progress-model'
import { edm, edmv } from './ended-messages'

/** The row after the steps: who withdrew, cancelled or closed it. Rejected and approved end at a step. */
function endOf(
  intl: IntlShape,
  view: MemoView,
  facts: OutcomeFacts | undefined,
  me: string | undefined,
): TimelineEnd | undefined {
  const icon = statusIcon[view.status]
  const action = facts?.ending?.action
  const reason = action?.remark ? intl.formatMessage(edm.reasonAtTop) : undefined
  switch (view.status) {
    case 'WITHDRAWN':
      if (!action) return undefined
      return {
        icon,
        title:
          action.actor.id === me
            ? intl.formatMessage(edm.youWithdrew)
            : intl.formatMessage(edmv.theyWithdrew, { name: action.actor.name }),
        at: action.occurredAt,
        note: reason,
      }
    case 'CANCELLED':
      if (!action) return undefined
      return {
        icon,
        title: intl.formatMessage(edmv.theyCancelled, { name: action.actor.name }),
        at: action.occurredAt,
        note: reason,
      }
    case 'CLOSED': {
      const closing = view.closing
      if (!closing) return undefined
      const by = closing.automatic ? undefined : closing.by
      return {
        icon,
        title: by
          ? by.id === me
            ? intl.formatMessage(edm.youClosed)
            : intl.formatMessage(edmv.theyClosed, { name: by.name })
          : intl.formatMessage(edm.closedAutomatically),
        at: closing.at,
        note: closing.remark ? intl.formatMessage(edm.closingAtTop) : undefined,
      }
    }
    default:
      return undefined
  }
}

/**
 * **Approvals**, **Approvers** or **Planned approvers** (the ended boards, 2026-12-13): the last round as it went, in the
 * Overview of an ended memo. Each decision with how its decider signed in and whom they acted for (the stamps, ADR-0051),
 * the rejecting step in red with the steps it never reached, the step a withdrawn or cancelled memo waited at, and the
 * row that ended it. The step whose remark leads the page (rejected, the final approval) points there instead of
 * repeating it. Earlier rounds fold away under it; an approved or closed memo says what a stamp holds.
 */
export function EndedApprovers({
  view,
  me,
  timeline,
  papers,
  facts,
}: {
  view: MemoView
  me: string | undefined
  timeline: Timeline
  papers: SubmissionResponse[] | undefined
  facts: OutcomeFacts | undefined
}) {
  const intl = useIntl()
  const stamps = useQuery({
    ...listMemoApprovalsOptions({ path: { id: view.id } }),
    enabled: view.status !== 'DISCARDED',
  })
  const approved = view.status === 'APPROVED' || view.status === 'CLOSED'
  const title = approved ? cm.approvals : view.status === 'DISCARDED' ? cm.plannedApprovers : cm.approvers
  // The rejecting step, or the final approval, whose remark How it ended quotes.
  const leading =
    view.status === 'REJECTED'
      ? facts?.ending?.action.remark
        ? timeline.steps.find((s) => s.step.state === 'REJECTED')
        : undefined
      : view.status === 'APPROVED' && facts?.finalApproval?.action.remark
        ? timeline.steps.filter((s) => s.step.state === 'DONE').at(-1)
        : undefined
  return (
    <ProgressTimeline
      view={view}
      me={me}
      timeline={timeline}
      papers={papers}
      stamps={stamps.data}
      end={endOf(intl, view, facts, me)}
      leadNote={
        leading
          ? {
              ordinal: leading.step.ordinal,
              text: intl.formatMessage(view.status === 'REJECTED' ? edm.reasonAtTop : edm.decisionAtTop),
            }
          : undefined
      }
      heading={{
        title: intl.formatMessage(title),
        sub:
          view.status === 'DISCARDED'
            ? intl.formatMessage(edm.neverSubmitted)
            : intl.formatMessage(edmv.roundAsItWent, { round: Math.max(1, view.round) }),
      }}
      footer={
        approved ? (
          <div className="flex items-start gap-2 rounded-b-lg border-t bg-sidebar px-4 py-3">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <p className="min-w-0 flex-1 text-[0.8125rem] text-text-2">{intl.formatMessage(cm.approvalsFootnote)}</p>
          </div>
        ) : undefined
      }
    />
  )
}
