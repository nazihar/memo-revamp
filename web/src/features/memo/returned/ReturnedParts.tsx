import { Paperclip, Plus, Send, Undo2 } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { cmv } from '../aside/aside-messages'
import { edm, edmv } from '../ended/ended-messages'
import { actionButtons } from '../memo-messages'
import type { Ending } from '../overview/outcome-facts'
import { om } from '../overview/overview-messages'
import { rtm, rtmv } from './returned-messages'
import { firstHolder, nothingChanged } from './since-return'
import type { SinceReturn } from '../aside/steps'

/**
 * Changed (green) or Not changed (grey) beside a part's heading (the `Returned` board). Drawn without the kit Badge's
 * `data-tone`: on the memo page that marks the one status badge in the header, which the journeys find.
 */
export function ChangeMark({ changed, yet = false }: { changed: boolean; yet?: boolean }) {
  const intl = useIntl()
  return (
    <span
      className={cn(
        'inline-flex min-h-5 w-fit shrink-0 items-center rounded-sm border px-1.5 text-[11px] font-medium',
        changed ? 'border-status-ok-border bg-status-ok-bg text-status-ok-fg' : 'border-border bg-muted text-text-2',
      )}
    >
      {intl.formatMessage(changed ? rtm.changed : yet ? rtm.notChangedYet : rtm.notChanged)}
    </span>
  )
}

/**
 * **Why it came back** (the `Returned` board): amber, under the header, in place of the outcome bar and What to
 * change. Who returned it and at which step, when, on which version, and their remark quoted in full.
 */
export function WhyItCameBack({ ending }: { ending: Ending | undefined }) {
  const intl = useIntl()
  if (!ending) return null
  const { action, position, step } = ending
  const title = position
    ? intl.formatMessage(rtmv.returnedToYou, { name: action.actor.name, position })
    : intl.formatMessage(rtmv.returnedToYouName, { name: action.actor.name })
  const line = [
    step ? intl.formatMessage(rtmv.stepOf, { n: step.ordinal, m: step.of }) : undefined,
    intl.formatDate(action.occurredAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    action.documentNumber ? intl.formatMessage(rtmv.onVersion, { version: action.documentNumber }) : undefined,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <section
      aria-label={intl.formatMessage(rtm.why)}
      className="flex flex-col gap-3 rounded-lg border border-status-warn-border bg-status-warn-bg px-4 py-3.5"
    >
      <div className="flex items-start gap-3.5">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-md bg-card text-status-warn-fg"
        >
          <Undo2 className="size-[18px]" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-[0.9375rem] leading-[22px] font-semibold">{title}</p>
          <p className="text-[0.8125rem] text-status-warn-fg">{line}</p>
        </div>
      </div>
      {action.remark ? (
        <blockquote
          dir="auto"
          className="rounded-md border border-status-warn-border bg-card px-3.5 py-2.5 text-[0.9375rem] leading-6 whitespace-pre-line text-foreground"
        >
          {action.remark}
        </blockquote>
      ) : (
        <p className="text-sm text-status-warn-fg">{intl.formatMessage(om.noReason)}</p>
      )}
    </section>
  )
}

/**
 * The attachments as one row of the Overview: how many, how many added since, and Add file while it is back with its
 * author (the `Returned` board); how many and Show files where it cannot change ([readOnly]: the ended boards, and the
 * `Memo` board for its approvers).
 */
export function AttachmentsRow({
  view,
  since,
  readOnly = false,
  onAdd,
}: {
  view: MemoView
  since: SinceReturn | undefined
  readOnly?: boolean
  onAdd: () => void
}) {
  const intl = useIntl()
  const id = useId()
  const added = since?.attachments ?? 0
  return (
    <section
      aria-labelledby={id}
      className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3 text-card-foreground"
    >
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-text-2"
      >
        <Paperclip className="size-4" />
      </span>
      <div className="flex min-w-0 flex-[1_1_12rem] flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <h2 id={id} className="text-sm font-semibold">
            {intl.formatMessage(rtm.attachments)}
          </h2>
          {since ? <ChangeMark changed={added > 0} /> : null}
        </span>
        <span className="text-xs text-muted-foreground">
          {readOnly
            ? intl.formatMessage(edmv.files, { count: view.counts.attachments })
            : intl.formatMessage(rtmv.attachmentsLine, { count: view.counts.attachments, added })}
        </span>
      </div>
      {readOnly ? (
        <Button variant="outline" onClick={onAdd}>
          {intl.formatMessage(edm.showFiles)}
        </Button>
      ) : view.allowedActions.includes('UPLOAD_DOCUMENT') ? (
        <Button variant="outline" onClick={onAdd}>
          <Plus aria-hidden="true" />
          {intl.formatMessage(rtm.addFile)}
        </Button>
      ) : null}
    </section>
  )
}

/**
 * The phone's bottom bar on the `Returned` board: Resubmit, and under it whether anything changed or whom round
 * {n} starts with. Withdraw is in the memo's menu.
 */
export function ResubmitBar({
  view,
  since,
  onResubmit,
}: {
  view: MemoView
  since: SinceReturn | undefined
  onResubmit: () => void
}) {
  const intl = useIntl()
  if (!view.allowedActions.includes('RESUBMIT')) return null
  const name = firstHolder(view)
  const note = nothingChanged(since)
    ? intl.formatMessage(rtm.nothingYet)
    : name
      ? intl.formatMessage(cmv.startsRound, { round: view.round + 1, name })
      : undefined
  return (
    <div
      // Fixed to the bottom as the decision bar is; index.css keeps what the browser scrolls to above it (WCAG 2.4.11).
      data-slot="decision-bar"
      className="fixed inset-x-0 bottom-0 z-10 flex flex-col gap-1.5 border-t bg-background px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <Button size="lg" variant="submit" className="w-full" onClick={onResubmit}>
        <Send aria-hidden="true" />
        {intl.formatMessage(actionButtons.resubmit)}
      </Button>
      {note ? <p className="text-center text-xs text-muted-foreground">{note}</p> : null}
    </div>
  )
}
