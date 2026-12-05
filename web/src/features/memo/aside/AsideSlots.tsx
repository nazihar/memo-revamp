import { useState } from 'react'
import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { Button } from '@/components/ui/button'
import type { DecisionKind } from '../decide/decision-kinds'
import { mm } from '../memo-messages'
import type { PageModel } from '../page/memo-page-state'
import { RouteEditor } from '../RouteEditor'
import { ApprovalsCard } from './ApprovalsCard'
import { cm } from './aside-messages'
import { BackWithYouCard } from './BackWithYouCard'
import { DecisionBar, type Decided } from './DecisionBar'
import type { NextTaskOffer } from '../next/useNextTask'
import { DecisionCard } from './DecisionCard'
import { OpinionCard } from './OpinionCard'
import { RouteProgress } from './RouteProgress'
import { CardFrame } from './state-card'
import { WaitingCard } from './WaitingCard'

/*
 * The right column's first two slots and the phone's decision bar (redesign E05 T11, design §4.4, §4.5, §6), so the
 * memo page fills each slot with one line.
 */

interface SlotProps {
  view: MemoView
  model: PageModel
  me: string | undefined
}

/** The readers whose card holds a task's decisions. */
const DECIDING = new Set<PageModel['firstCard']>(['decision', 'opinion', 'answer'])

/**
 * The state's card (§3's last column): Your decision, Your opinion or answer, Waiting for approval, Back with you,
 * Approvals; for an ended memo "Approvers · Stopped at step {n}" and for a discarded draft "Planned approvers", both
 * the route itself. On a phone ([bar]) the decisions are in the bottom bar, not in the card.
 */
export function FirstCard({
  view,
  model,
  me,
  bar,
  onAction,
  onDecided,
  nextTask,
}: SlotProps & {
  bar: boolean
  onAction: (kind: DecisionKind) => void
  onDecided: Decided
  nextTask?: NextTaskOffer | undefined
}) {
  switch (model.firstCard) {
    case 'decision':
      return <DecisionCard view={view} me={me} bar={bar} onDecided={onDecided} nextTask={nextTask} />
    case 'opinion':
    case 'answer':
      return <OpinionCard view={view} me={me} bar={bar} onDecided={onDecided} nextTask={nextTask} />
    case 'waiting':
      return <WaitingCard view={view} onAction={onAction} />
    case 'backWithYou':
      return <BackWithYouCard view={view} onAction={onAction} />
    case 'approvals':
      return <ApprovalsCard view={view} />
    case 'stopped':
    case 'planned':
      return <RouteProgress view={view} me={me} />
    default:
      return null
  }
}

/**
 * Approvers (`RouteProgress`), second in the right column; first when there is no state's card. Not again where the
 * first card already is the route (ended, discarded) or the approvals (approved, closed: the `Approved` board's stamps
 * name every approver). A returned memo the reader may change offers Edit, which opens the route editor in place, and
 * "Who approves this?" before resubmitting (design §15).
 */
export function Approvers({
  view,
  model,
  me,
  onSaved,
  onProblem,
  onPreview,
}: SlotProps & {
  onSaved: (saved: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
  onPreview: () => void
}) {
  const intl = useIntl()
  const [editing, setEditing] = useState(false)
  if (model.firstCard === 'approvals' || model.firstCard === 'stopped' || model.firstCard === 'planned') return null
  const editable = view.allowedActions.includes('EDIT_ROUTE')
  const preview = view.allowedActions.includes('RESUBMIT') ? (
    <div>
      <Button variant="outline" onClick={onPreview}>
        {intl.formatMessage(mm.doaPreview)}
      </Button>
    </div>
  ) : null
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
        {preview}
      </CardFrame>
    )
  }
  return (
    <RouteProgress
      view={view}
      me={me}
      {...(editable
        ? {
            end: (
              <Button
                variant="ghost"
                aria-label={intl.formatMessage(cm.editRouteLabel)}
                onClick={() => {
                  setEditing(true)
                }}
              >
                {intl.formatMessage(cm.editRoute)}
              </Button>
            ),
          }
        : {})}
    >
      {preview}
    </RouteProgress>
  )
}

/** The phone's bottom bar with the reader's decisions (§4.5), while the memo waits for them. */
export function PhoneDecisionBar({
  view,
  model,
  onDecided,
  nextTask,
}: Omit<SlotProps, 'me'> & { onDecided: Decided; nextTask?: NextTaskOffer | undefined }) {
  if (!DECIDING.has(model.firstCard)) return null
  return <DecisionBar view={view} layout="bar" onDecided={onDecided} nextTask={nextTask} />
}
