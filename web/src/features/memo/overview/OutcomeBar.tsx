import { Undo2 } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { Alert } from '@/components/ui/alert'
import type { OutcomeModel } from '../page/memo-page-state'
import { whoOf, type OutcomeFacts } from './outcome-facts'
import { om } from './overview-messages'

/**
 * The outcome bar (redesign E05 T12, design §4.2): amber, under the header of a memo returned to its author, for every
 * reader but the author (whose page leads with Why it came back, `returned/ReturnedParts`). The sentence with the date,
 * who returned it and at which step ("at step {n} of {m}", from `progress`). An ended memo's page leads with How it
 * ended instead (`ended/HowItEnded`).
 */
export function OutcomeBar({
  view,
  model,
  facts,
  me,
}: {
  view: MemoView
  model: OutcomeModel
  facts: OutcomeFacts | undefined
  me: string | undefined
}) {
  const intl = useIntl()
  if (view.status !== 'RETURNED') return null
  const ending = facts?.ending
  const at = ending?.action.occurredAt ?? view.updatedAt
  const date = intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' })
  const who = ending ? whoOf(intl, ending, me) : undefined
  const by =
    !ending || !who
      ? undefined
      : ending.step
        ? intl.formatMessage(om.byAtStep, { who, step: ending.step.ordinal, steps: ending.step.of })
        : intl.formatMessage(om.by, { who })
  return (
    <Alert
      role="status"
      data-outcome={model.tone}
      className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-status-warn-border bg-status-warn-bg px-4 py-3 text-[0.8125rem] text-status-warn-fg"
    >
      <span className="inline-flex items-center gap-2 font-semibold">
        <Undo2 aria-hidden="true" className="size-4 shrink-0" />
        {intl.formatMessage(model.toYou ? om.returnedToYou : om.returnedToAuthor, { date })}
      </span>
      {by ? <span>{by}</span> : null}
      {model.toYou ? <span>{intl.formatMessage(om.returnedNext)}</span> : null}
    </Alert>
  )
}
