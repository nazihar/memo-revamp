import { Info } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import type { MemoView, SubmissionResponse } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { cm } from '../aside/aside-messages'
import { CardFrame } from '../aside/state-card'
import type { SinceReturn } from '../aside/steps'
import { mm } from '../memo-messages'
import { ProgressTimeline } from '../progress/ProgressTimeline'
import type { Timeline } from '../progress/progress-model'
import { RouteEditor } from '../RouteEditor'
import { rtm, rtmv } from './returned-messages'
import { ChangeMark } from './ReturnedParts'
import { firstHolder } from './since-return'

/**
 * **Approvers · Round {n}, as it went** (the `Returned` board): the returned round as the progress timeline, with Edit
 * (EDIT_ROUTE), which opens the route editor in its place, and under it what resubmitting does, with "Who approves
 * this?" (design §15). Marked Not changed while neither the details nor the approvers have changed since the return;
 * the server says only that one of them did (`changedSinceReturn`), so a change marks neither, and Back with you says it.
 */
export function ReturnedApprovers({
  view,
  me,
  timeline,
  papers,
  since,
  onSaved,
  onProblem,
  onPreview,
}: {
  view: MemoView
  me: string | undefined
  timeline: Timeline
  papers: SubmissionResponse[] | undefined
  since: SinceReturn | undefined
  onSaved: (saved: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
  onPreview: () => void
}) {
  const intl = useIntl()
  const [editing, setEditing] = useState(false)
  const editable = view.allowedActions.includes('EDIT_ROUTE')
  const resubmit = view.allowedActions.includes('RESUBMIT')
  if (editable && editing) {
    return (
      <CardFrame
        id="memo-route"
        title={intl.formatMessage(cm.approvers)}
        end={
          <Button
            variant="ghost"
            onClick={() => {
              setEditing(false)
            }}
          >
            {intl.formatMessage(cm.doneEditing)}
          </Button>
        }
      >
        <RouteEditor
          key={view.version}
          memo={view}
          onSaved={(saved) => {
            setEditing(false)
            onSaved(saved)
          }}
          onProblem={onProblem}
        />
      </CardFrame>
    )
  }
  const name = firstHolder(view)
  const values = { next: view.round + 1, round: view.round }
  const returning = timeline.steps.find((s) => s.step.state === 'RETURNED')
  return (
    <ProgressTimeline
      view={view}
      me={me}
      timeline={timeline}
      papers={papers}
      leadNote={returning ? { ordinal: returning.step.ordinal, text: intl.formatMessage(rtm.remarkAtTop) } : undefined}
      heading={{
        title: intl.formatMessage(cm.approvers),
        sub: intl.formatMessage(rtmv.roundAsItWent, { round: view.round }),
        mark: since && !since.details ? <ChangeMark changed={false} /> : undefined,
        end: editable ? (
          <Button
            variant="outline"
            size="sm"
            aria-label={intl.formatMessage(cm.editRouteLabel)}
            onClick={() => {
              setEditing(true)
            }}
          >
            {intl.formatMessage(cm.editRoute)}
          </Button>
        ) : undefined,
      }}
      footer={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-b-lg border-t bg-sidebar px-4 py-3">
          <Info aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <p className="min-w-0 flex-[1_1_16rem] text-[0.8125rem] text-text-2">
            {name
              ? intl.formatMessage(rtmv.whenResubmitted, { ...values, name })
              : intl.formatMessage(rtmv.whenResubmittedNoName, values)}
          </p>
          {resubmit ? (
            <Button variant="outline" size="sm" className="bg-card" onClick={onPreview}>
              {intl.formatMessage(mm.doaPreview)}
            </Button>
          ) : null}
        </div>
      }
    />
  )
}
