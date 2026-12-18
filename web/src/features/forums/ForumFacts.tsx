import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { listMyForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ForumPolicyResponse, ForumResponse } from '@/api/generated/types.gen'
import { ao } from '@/features/actions/officer/messages'
import { useActionTotals } from '@/features/actions/officer/tracker-query'
import { quorumSentence } from '@/features/forum-types/quorum-words'
import { ruleOf } from '@/features/forum-types/settings'
import { mms, mmv } from '@/features/meetings/messages'
import { meetingName } from '@/features/meetings/shared'
import { whenIn } from '@/features/meetings/time'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { ForumTab } from './forum-tabs'
import { fm, fmv } from './messages'
import { useNextMeeting } from './next-meeting'
import { openPapersOptions } from './papers'
import { attributeNames, formatDay } from './shared'
import { ageInDays } from './submissions'

/**
 * The strip under the committee's title (2026-12-15): what most people come for. The next meeting (a link), the
 * viewer's seat, the quorum today (its rule in a tooltip), and for the officers the papers waiting for triage, then the
 * open actions; the last two open their tab. It reads what the page loads anyway (the meetings list's first page, the
 * viewer's committees, the policy, the papers queue, the action tracker), so it costs no request of its own.
 */
export function ForumFacts({
  forum,
  policy,
  officer,
  tracker,
  onTab,
}: {
  forum: ForumResponse
  /** The policy today. */
  policy?: ForumPolicyResponse
  officer: boolean
  /** The viewer sees the action tracker. */
  tracker: boolean
  onTab: (tab: ForumTab) => void
}) {
  const intl = useIntl()
  return (
    <dl
      aria-label={intl.formatMessage(fm.summary)}
      className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:flex [&>*:last-child:nth-child(odd)]:col-span-2"
    >
      <NextMeeting forum={forum} />
      <Seat forum={forum} />
      {policy ? (
        <Fact
          label={intl.formatMessage(fm.quorumTodayLabel)}
          title={quorumSentence(intl, ruleOf(policy.quorum), attributeNames(policy))}
        >
          {intl.formatMessage(fmv.quorumValue, {
            needed: policy.quorumNeeded,
            basis: policy.quorumBasis,
            who: policy.quorum.basis === 'SEATS' ? 'seats' : policy.quorum.counts === 'ALL' ? 'all' : 'voting',
          })}
        </Fact>
      ) : null}
      {officer ? (
        <Papers
          forum={forum}
          onOpen={() => {
            onTab('submissions')
          }}
        />
      ) : null}
      {tracker ? (
        <Actions
          forum={forum}
          onOpen={() => {
            onTab('actions')
          }}
        />
      ) : null}
    </dl>
  )
}

/** The open actions, from the tracker's first page (shared with the Actions tab); "overdue" counts the off-track too. */
function Actions({ forum, onOpen }: { forum: ForumResponse; onOpen: () => void }) {
  const intl = useIntl()
  const totals = useActionTotals(forum.id)
  if (!totals) return null
  return (
    <Fact
      label={intl.formatMessage(ao.tab)}
      sub={totals.overdue ? intl.formatMessage(fmv.actionsOverdue, { count: totals.overdue }) : undefined}
      subTone={totals.overdue ? 'danger' : undefined}
    >
      <TabLink onClick={onOpen}>{intl.formatMessage(fmv.actionsOpen, { count: totals.open })}</TabLink>
    </Fact>
  )
}

function Fact({
  label,
  sub,
  subTone,
  title,
  children,
}: {
  label: string
  sub?: string
  subTone?: 'danger' | 'warn'
  title?: string
  children: ReactNode
}) {
  return (
    <div
      className="flex min-w-0 flex-col gap-0.5 bg-card px-3 py-2.5 last:odd:col-span-2 sm:flex-1 sm:px-4 sm:py-3"
      title={title}
    >
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col gap-0.5">
        <div className="text-sm font-medium">{children}</div>
        {sub ? (
          <span
            className={cn(
              'text-xs',
              subTone === 'danger'
                ? 'text-status-danger-fg'
                : subTone === 'warn'
                  ? 'text-status-warn-fg'
                  : 'text-muted-foreground',
            )}
          >
            {sub}
          </span>
        ) : null}
      </dd>
    </div>
  )
}

/** A fact that opens its tab: it reads as a link. */
function TabLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-start font-medium underline decoration-border-strong underline-offset-4 hover:decoration-foreground touch:min-h-11"
    >
      {children}
    </button>
  )
}

/** The first meeting not yet held that is not a draft; the same query as the Meetings tab's Upcoming list. */
function NextMeeting({ forum }: { forum: ForumResponse }) {
  const intl = useIntl()
  const { next, pending } = useNextMeeting(forum.id)
  if (!next) {
    return (
      <Fact label={intl.formatMessage(fm.colNextMeeting)}>
        {pending ? <Skeleton className="h-4 w-32" /> : intl.formatMessage(fm.noneScheduled)}
      </Fact>
    )
  }
  const { date, times } = whenIn(intl, next, next.timeZone)
  return (
    <Fact
      label={intl.formatMessage(fm.colNextMeeting)}
      sub={intl.formatMessage(fmv.meetingSub, { name: meetingName(next), mode: intl.formatMessage(mms[next.mode]) })}
    >
      <Link
        to="/meetings/$meetingId"
        params={{ meetingId: next.id }}
        className="underline decoration-border-strong underline-offset-4 hover:decoration-foreground"
      >
        {intl.formatMessage(mmv.dateAndTimes, { date, times })}
      </Link>
    </Fact>
  )
}

/** The viewer's seat from their own committees: "Member · votes", "2nd term, to 30 Jun 2027". */
function Seat({ forum }: { forum: ForumResponse }) {
  const intl = useIntl()
  const mine = useQuery(listMyForumsOptions())
  const seat = mine.data?.find((m) => m.forumId === forum.id && (m.state === 'IN_OFFICE' || m.state === 'UPCOMING'))
  if (!seat) {
    return (
      <Fact label={intl.formatMessage(fm.yourSeat)}>
        {mine.isPending ? <Skeleton className="h-4 w-32" /> : intl.formatMessage(fm.noSeat)}
      </Fact>
    )
  }
  const role = intl.formatMessage(fmv.mineRole, {
    role: intl.formatMessage(fm[seat.role]),
    votes: intl.formatMessage(seat.voting ? fm.votesYes : fm.votesNo),
  })
  const term =
    seat.state === 'UPCOMING'
      ? intl.formatMessage(fmv.mineStarts, { date: formatDay(intl, seat.startsOn) })
      : seat.termEndsOn
        ? intl.formatMessage(fmv.term, { n: seat.termNumber, date: formatDay(intl, seat.termEndsOn) })
        : intl.formatMessage(fmv.termOpen, { n: seat.termNumber })
  return (
    <Fact label={intl.formatMessage(fm.yourSeat)} sub={term}>
      {role}
    </Fact>
  )
}

/** The papers waiting for triage (the officers'); the same query as the Papers tab. */
function Papers({ forum, onOpen }: { forum: ForumResponse; onOpen: () => void }) {
  const intl = useIntl()
  const papers = useQuery(openPapersOptions(forum.id))
  const waiting = (papers.data ?? []).filter((s) => s.status === 'QUEUED')
  const oldest = waiting.length ? Math.max(...waiting.map((s) => ageInDays(s.submittedAt))) : 0
  return (
    <Fact
      label={intl.formatMessage(fm.papers)}
      sub={oldest ? intl.formatMessage(fmv.oldestWaiting, { days: oldest }) : undefined}
      subTone={oldest ? 'warn' : undefined}
    >
      {papers.isPending ? (
        <Skeleton className="h-4 w-32" />
      ) : (
        <TabLink onClick={onOpen}>{intl.formatMessage(fmv.papersWaiting, { count: waiting.length })}</TabLink>
      )}
    </Fact>
  )
}
