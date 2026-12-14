import { useIntl, type IntlShape } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { cn } from '@/lib/utils'
import { statusLabels } from '../memo-messages'
import { statusIcon } from '../memo-status'
import { whoOf, type Ending, type OutcomeFacts } from '../overview/outcome-facts'
import { om } from '../overview/overview-messages'
import type { OutcomeModel } from '../page/memo-page-state'
import { edm, edmv } from './ended-messages'

const TONE: Record<OutcomeModel['tone'], { box: string; quote: string; fg: string }> = {
  ok: {
    box: 'border-status-ok-border bg-status-ok-bg',
    quote: 'border-status-ok-border',
    fg: 'text-status-ok-fg',
  },
  danger: {
    box: 'border-status-danger-border bg-status-danger-bg',
    quote: 'border-status-danger-border',
    fg: 'text-status-danger-fg',
  },
  warn: {
    box: 'border-status-warn-border bg-status-warn-bg',
    quote: 'border-status-warn-border',
    fg: 'text-status-warn-fg',
  },
  neutral: { box: 'border-border bg-sidebar', quote: 'border-border', fg: 'text-text-2' },
}

const DAY_MS = 86_400_000

interface Words {
  title: string
  line: string
  /** The remark that ended it; `null` where one is expected and none was given. */
  remark?: string | null
  foot: string
}

function time(intl: IntlShape, at: string | null | undefined): string | undefined {
  return at ? intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' }) : undefined
}

const line = (parts: (string | undefined | false)[]) => parts.filter(Boolean).join(' · ')

/** "Step {n} of {m}" (or "While it waited at …"), the time and the document version of the action that ended it. */
function endingLine(intl: IntlShape, ending: Ending, waited: boolean): string {
  const { action, step } = ending
  return line([
    step ? intl.formatMessage(waited ? edmv.waitedAt : edmv.stepOf, { n: step.ordinal, m: step.of }) : undefined,
    time(intl, action.occurredAt),
    action.documentNumber ? intl.formatMessage(edmv.onVersion, { version: action.documentNumber }) : undefined,
  ])
}

/** The card's words for [view], or the status and its date alone while the history loads. */
function wordsOf(intl: IntlShape, view: MemoView, facts: OutcomeFacts | undefined, me: string | undefined): Words {
  const ending = facts?.ending
  const label = intl.formatMessage(statusLabels[view.status])
  const fallback = (foot: string): Words => ({
    title: label,
    line: time(intl, view.endedAt ?? view.updatedAt) ?? '',
    foot,
  })
  switch (view.status) {
    case 'APPROVED': {
      const approval = facts?.finalApproval ?? ending
      const foot = intl.formatMessage(edm.keptApproved)
      if (!approval) return fallback(foot)
      const done = view.progress.filter((p) => p.state === 'DONE').length
      const steps = view.progress[0]?.of ?? view.progress.length
      const version = approval.action.documentNumber ?? view.document?.number
      const days =
        view.submittedAt && view.endedAt
          ? Math.max(0, Math.floor((Date.parse(view.endedAt) - Date.parse(view.submittedAt)) / DAY_MS))
          : undefined
      return {
        title: intl.formatMessage(edmv.approvedBy, { who: whoOf(intl, approval, me) }),
        line: line([
          time(intl, view.endedAt ?? approval.action.occurredAt),
          version ? intl.formatMessage(edmv.onVersion, { version }) : undefined,
          steps > 0 && intl.formatMessage(edmv.approvers, { done, steps }),
          intl.formatMessage(edmv.rounds, { rounds: Math.max(1, view.round) }),
          days !== undefined && intl.formatMessage(edmv.days, { days }),
        ]),
        remark: approval.action.remark ?? undefined,
        foot,
      }
    }
    case 'CLOSED': {
      const closing = view.closing
      const approval = facts?.finalApproval
      const by = closing && !closing.automatic ? closing.by : undefined
      const who = by ? (me && by.id === me ? intl.formatMessage(om.whoYou, { name: by.name }) : by.name) : undefined
      return {
        title: who
          ? intl.formatMessage(edmv.closedBy, { who })
          : closing?.automatic
            ? intl.formatMessage(om.closedAutomatically)
            : label,
        line: line([
          time(intl, closing?.at ?? view.closedAt ?? view.endedAt),
          approval &&
            intl.formatMessage(edmv.approvedEarlier, {
              date: intl.formatDate(approval.action.occurredAt, { dateStyle: 'medium' }),
              who: whoOf(intl, approval, me),
            }),
        ]),
        remark: closing?.remark ?? undefined,
        foot: intl.formatMessage(om.closedNext),
      }
    }
    case 'REJECTED': {
      const foot = intl.formatMessage(edm.rejectedFoot)
      if (!ending) return fallback(foot)
      return {
        title: intl.formatMessage(edmv.rejectedBy, { who: whoOf(intl, ending, me) }),
        line: endingLine(intl, ending, false),
        remark: ending.action.remark ?? null,
        foot,
      }
    }
    case 'WITHDRAWN': {
      const foot = intl.formatMessage(edm.withdrawnFoot)
      if (!ending) return fallback(foot)
      // The step it waited at is not the withdrawer's position.
      return {
        title: intl.formatMessage(edmv.withdrawnBy, { who: whoOf(intl, { ...ending, position: undefined }, me) }),
        line: endingLine(intl, ending, true),
        remark: ending.action.remark ?? null,
        foot,
      }
    }
    case 'CANCELLED': {
      const foot = intl.formatMessage(edm.cancelledFoot)
      if (!ending) return fallback(foot)
      return {
        title: intl.formatMessage(edmv.cancelledBy, { who: whoOf(intl, ending, me, true) }),
        line: endingLine(intl, ending, true),
        remark: ending.action.remark ?? null,
        foot,
      }
    }
    case 'DISCARDED': {
      // Only the initiator discards a draft, and only they see it afterwards.
      const name = view.initiator?.name
      const who =
        name && me && view.initiator?.id === me
          ? intl.formatMessage(om.whoYou, { name })
          : (name ?? intl.formatMessage(om.you))
      return {
        title: intl.formatMessage(edmv.discardedBy, { who }),
        line: line([time(intl, view.endedAt ?? view.updatedAt), intl.formatMessage(edm.neverSubmittedLine)]),
        foot: intl.formatMessage(edm.discardedFoot),
      }
    }
    default:
      return fallback('')
  }
}

/**
 * **How it ended** (the ended boards, 2026-12-13): above the tabs of an ended memo, in its tone (green approved, red
 * rejected, grey for the rest) with the header badge's icon. Who ended it and as which position, the step, when and on
 * which document version (approved: how many approvers, rounds and days it took), their remark quoted in full, and what
 * that means now. In place of the outcome bar and the lead cards (Final decision, Reason for …, Closing remark).
 */
export function HowItEnded({
  view,
  tone,
  facts,
  me,
}: {
  view: MemoView
  tone: OutcomeModel['tone']
  facts: OutcomeFacts | undefined
  me: string | undefined
}) {
  const intl = useIntl()
  const words = wordsOf(intl, view, facts, me)
  const t = TONE[tone]
  const Icon = statusIcon[view.status]
  return (
    <section
      aria-label={intl.formatMessage(edm.howItEnded)}
      data-outcome={tone}
      className={cn('flex flex-col gap-3 rounded-lg border px-4 py-3.5 max-sm:gap-2.5 max-sm:p-3', t.box)}
    >
      <div className="flex items-start gap-3.5 max-sm:gap-2.5">
        <span
          aria-hidden="true"
          className={cn('flex size-9 shrink-0 items-center justify-center rounded-md bg-card max-sm:size-8', t.fg)}
        >
          <Icon className="size-[18px] max-sm:size-4" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-[0.9375rem] leading-[22px] font-semibold max-sm:text-sm max-sm:leading-5">{words.title}</p>
          {words.line ? <p className={cn('text-[0.8125rem]', t.fg)}>{words.line}</p> : null}
        </div>
      </div>
      {words.remark ? (
        <blockquote
          dir="auto"
          className={cn(
            'rounded-md border bg-card px-3.5 py-2.5 text-[0.9375rem] leading-6 whitespace-pre-line text-foreground max-sm:px-3 max-sm:text-sm',
            t.quote,
          )}
        >
          {words.remark}
        </blockquote>
      ) : words.remark === null ? (
        <p className={cn('text-sm', t.fg)}>{intl.formatMessage(om.noReason)}</p>
      ) : null}
      {words.foot ? <p className="text-xs text-text-2">{words.foot}</p> : null}
    </section>
  )
}
