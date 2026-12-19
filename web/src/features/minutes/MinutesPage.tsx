import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Check, CircleCheck, Clock3, FilePen, Gavel, Lock, MessageSquareText, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingOptions, listMinutesApprovalsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { StateBanner } from '@/components/page/StateBanner'
import type { StateTone } from '@/components/page/state-tones'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Badge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CardFrame } from '@/features/memo/aside/state-card'
import { StatusBadge } from '@/features/meetings/StatusBadge'
import { meetingName } from '@/features/meetings/shared'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { ApprovedPanel } from './ApprovedPanel'
import { CommentsPanel } from './CommentsPanel'
import { notForMe, useMinutes, useMinutesItems } from './data'
import { DeskDialogs, DeskStatus, MinutesToolbar } from './desk'
import { useMinutesDesk, type Desk } from './use-desk'
import { DraftCard, Row } from './DraftCard'
import { mn, mnv } from './messages'
import { YourComments } from './ReaderCard'
import { ReviewCard } from './ReviewCard'
import { day, meetingWords, weekday, type Minutes, type Stage } from './words'
import { PageTitle } from '@/components/page/PageHeader'

const TONES: Record<Stage, Tone> = {
  DRAFT: 'neutral',
  CHAIR_REVIEW: 'info',
  CIRCULATED: 'info',
  AWAITING_CHAIR: 'info',
  APPROVED: 'ok',
}
const ICONS: Partial<Record<Stage, LucideIcon>> = {
  CHAIR_REVIEW: Clock3,
  CIRCULATED: Clock3,
  AWAITING_CHAIR: Clock3,
  APPROVED: CircleCheck,
}

/**
 * `/meetings/$meetingId/minutes` (Phase 4 E06 T11, flows AD–AG; the address the minutes' notifications open; the
 * `Minutes` boards, 2026-12-17, in the kit of the paper, the meeting and the resolution): "Back to BRC 3/2026", the title
 * "Minutes of BRC 3/2026" with the stage, and under it the committee, the day it was held and how the minutes are
 * approved; the viewer's actions at the header's end (in a bar at the foot on phones); a banner that says where the
 * minutes stand; the work of the stage in cards (the chair's review, the secretaries' draft and comments, a reader's
 * comments, the record and its corrections); and beside them the steps and "About these minutes". Someone who does not
 * read the minutes now keeps the title, with a locked empty state that says when they will.
 */
export function MinutesPage({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  const phone = usePhone()
  const minutes = useMinutes(meetingId)
  const meeting = useQuery({ ...getMeetingOptions({ path: { meetingId } }), retry: false })
  const items = useMinutesItems(minutes.data, meetingId)
  const desk = useMinutesDesk(minutes.data, items)
  const m = meeting.data
  const name = meetingWords(intl, m)
  const timeZone = m?.timeZone
  const page = minutes.data
  const toolbar = page ? <MinutesToolbar page={page} desk={desk} meetingName={name} phone={phone} /> : null

  const header = (
    <Header
      meeting={m}
      meetingId={meetingId}
      back={!meeting.isError}
      page={page}
      badge={
        page ? (
          <Badge tone={TONES[page.state]} icon={ICONS[page.state]}>
            {intl.formatMessage(mn[page.state])}
          </Badge>
        ) : m && minutes.isError ? (
          <StatusBadge meeting={m} />
        ) : null
      }
    >
      {!phone ? toolbar : null}
    </Header>
  )

  if (minutes.isPending) {
    return (
      <div className="flex flex-col gap-5">
        {header}
        <LoadingState />
      </div>
    )
  }
  if (minutes.isError) {
    return (
      <section aria-labelledby="minutes-title" className="flex flex-col gap-5">
        {header}
        {notForMe(minutes.error) ? (
          // Not for this viewer now (a member before circulation, the chair while drafting).
          <EmptyState
            icon={Lock}
            title={intl.formatMessage(mn.notOpenTitle)}
            description={intl.formatMessage(mn.notOpenLine)}
          />
        ) : (
          <ErrorState error={minutes.error} onRetry={() => void minutes.refetch()} />
        )}
      </section>
    )
  }
  const p = minutes.data
  const manager = p.viewerAccess === 'MANAGER'
  const reader = (p.viewerAccess === 'READER' || p.viewerAccess === 'LINKED') && p.state !== 'APPROVED'
  return (
    <section aria-labelledby="minutes-title" className={cn('flex flex-col gap-5', phone && toolbar && 'pb-20')}>
      {header}
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex max-w-[780px] min-w-0 flex-[999_1_520px] flex-col gap-4">
          <Banner page={p} desk={desk} timeZone={timeZone} />
          <DeskStatus desk={desk} />
          {p.viewerAccess === 'REVIEWER' && p.mayReview ? <ReviewCard page={p} /> : null}
          {manager ? <DraftCard page={p} items={items} desk={desk} timeZone={timeZone} /> : null}
          {manager && (p.state === 'CIRCULATED' || p.state === 'AWAITING_CHAIR') ? (
            <CommentsPanel page={p} respond={p.state === 'CIRCULATED' && !p.viewerRecused} timeZone={timeZone} />
          ) : null}
          {reader && !p.mayConfirm ? <YourComments page={p} timeZone={timeZone} /> : null}
          {p.state === 'APPROVED' ? (
            <ApprovedPanel page={p} items={items} meetingName={name} timeZone={timeZone} />
          ) : null}
        </div>
        <aside
          aria-label={intl.formatMessage(mn.aboutAside)}
          className="flex max-w-[360px] min-w-0 flex-[1_1_300px] flex-col gap-4 max-sm:max-w-none"
        >
          <Steps page={p} />
          <About page={p} meeting={m} timeZone={timeZone} />
        </aside>
      </div>
      {phone ? toolbar : null}
      <DeskDialogs desk={desk} page={p} items={items} />
    </section>
  )
}

/** "Back to BRC 3/2026", the title with the stage, and the committee, the day and the approval route under it. */
function Header({
  meeting: m,
  meetingId,
  back,
  page,
  badge,
  children,
}: {
  meeting?: MeetingResponse
  meetingId: string
  /** A meeting the reader cannot see either has no way back. */
  back: boolean
  page?: Minutes
  badge: ReactNode
  children?: ReactNode
}) {
  const intl = useIntl()
  const label = m ? meetingName(m) : undefined
  const held = m?.startsAt ?? page?.heldAt
  const meta: ReactNode[] = [
    m?.forumName,
    held ? intl.formatMessage(mnv.heldOn, { date: day(intl, held, m?.timeZone) }) : null,
    page ? intl.formatMessage(mn[page.approval]) : null,
  ].filter(Boolean)
  return (
    <div className="flex flex-col gap-2">
      {back ? (
        <BackLink to={`/meetings/${meetingId}`} className="mb-0 w-fit">
          {label ? intl.formatMessage(mnv.backTo, { meeting: label }) : intl.formatMessage(mn.backToMeeting)}
        </BackLink>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <PageTitle id="minutes-title" dir="auto">
              {label ? intl.formatMessage(mnv.pageTitle, { meeting: label }) : intl.formatMessage(mn.title)}
            </PageTitle>
            {badge}
          </div>
          {meta.length ? (
            // Each part carries its dot in front; the dot that starts a line is clipped, so none dangles at a line's end.
            <p className="overflow-hidden text-meta text-muted-foreground">
              <span className="-ms-5 flex flex-wrap gap-y-1">
                {meta.map((part, i) => (
                  <span key={i} className="flex min-w-0">
                    <span aria-hidden="true" className="w-5 shrink-0 text-center before:content-['·']" />
                    <span className="min-w-0">{part}</span>
                  </span>
                ))}
              </span>
            </p>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  )
}

interface Standing {
  tone: StateTone
  icon: LucideIcon
  title: string
  lines: string[]
  quote?: string
  deadline?: boolean
}

/** Where the minutes stand, for this viewer: with whom, until when, what is theirs to do. */
function Banner({ page: p, desk, timeZone }: { page: Minutes; desk: Desk; timeZone?: string }) {
  const intl = useIntl()
  const approvals = useQuery({
    ...listMinutesApprovalsOptions({ path: { meetingId: p.meetingId } }),
    enabled: p.state === 'APPROVED',
    retry: false,
  })
  const s = standing(
    intl,
    p,
    desk,
    timeZone,
    approvals.data?.find((a) => a.kind !== 'CORRECTION'),
  )
  return (
    <StateBanner
      label={intl.formatMessage(mn.whereTheyStand)}
      tone={s.tone}
      icon={s.icon}
      title={s.title}
      lines={s.lines}
      action={
        s.deadline ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              desk.show({ kind: 'deadline' })
            }}
          >
            {intl.formatMessage(mn.changeDeadline)}
          </Button>
        ) : undefined
      }
    >
      {s.quote ? (
        <blockquote dir="auto" className="rounded-md border bg-card px-3.5 py-2.5 text-sm whitespace-pre-line">
          {intl.formatMessage(mnv.reviewComment, { comment: s.quote })}
        </blockquote>
      ) : null}
    </StateBanner>
  )
}

function standing(
  intl: ReturnType<typeof useIntl>,
  p: Minutes,
  desk: Desk,
  timeZone: string | undefined,
  approval: { at: string; by: { name: string }; role: 'CHAIR' | 'VICE_CHAIR' } | undefined,
): Standing {
  const ended = () => {
    const a = p.answers
    const approving = p.approvingMeeting
    if (approving) {
      return intl.formatMessage(mnv.approvedAt, {
        meeting: approving.label ?? day(intl, approving.startsAt, timeZone),
        date: day(intl, approving.startsAt, timeZone),
      })
    }
    return a ? intl.formatMessage(mnv.periodEnded, { ...a }) : ''
  }
  if (p.state === 'APPROVED') {
    const date = p.approvedAt ? day(intl, p.approvedAt, timeZone) : ''
    return {
      tone: 'ok',
      icon: CircleCheck,
      title: approval
        ? intl.formatMessage(mnv.approvedOnBy, {
            date,
            name: approval.by.name,
            role: intl.formatMessage(mn[approval.role]),
          })
        : intl.formatMessage(mnv.approvedOn, { date }),
      lines: [
        intl.formatMessage(mn.lockedLine),
        ...(p.correctedAt ? [intl.formatMessage(mnv.correctedOn, { date: day(intl, p.correctedAt, timeZone) })] : []),
      ],
    }
  }
  if (p.viewerAccess === 'MANAGER') {
    if (p.state === 'DRAFT') {
      const r = p.lastReview
      if (desk.working) return { tone: 'neutral', icon: FilePen, title: intl.formatMessage(mn.makingTitle), lines: [] }
      if (r?.decision === 'RETURN') {
        return {
          tone: 'warn',
          icon: MessageSquareText,
          title: intl.formatMessage(mnv.returned, { name: r.by.name, date: day(intl, r.at, timeZone) }),
          lines: [intl.formatMessage(mn.returnedLine)],
          quote: r.comment ?? undefined,
        }
      }
      if (r?.decision === 'AGREE' && p.agreed) {
        return {
          tone: 'ok',
          icon: CircleCheck,
          title: intl.formatMessage(mnv.agreed, { name: r.by.name, date: day(intl, r.at, timeZone) }),
          lines: [
            ...(r.onBehalfBy
              ? [
                  intl.formatMessage(mnv.agreedBehalf, {
                    by: r.onBehalfBy.name,
                    how: intl.formatMessage(mn[r.how ?? 'OTHER']),
                  }),
                ]
              : []),
            intl.formatMessage(mnv.agreedNext, { name: r.by.name }),
          ],
          quote: r.comment ?? undefined,
        }
      }
      if (!p.draft) {
        return {
          tone: 'neutral',
          icon: FilePen,
          title: intl.formatMessage(mn.noDraftTitle),
          lines: p.viewerRecused ? [] : [intl.formatMessage(mn.noDraft)],
        }
      }
      return {
        tone: 'neutral',
        icon: FilePen,
        title: intl.formatMessage(mn.draftingTitle),
        lines: [intl.formatMessage(mn.draftingLine)],
      }
    }
    if (p.state === 'CHAIR_REVIEW') {
      return {
        tone: 'info',
        icon: Clock3,
        title: p.reviewer
          ? intl.formatMessage(mnv.withReviewerTitle, { name: p.reviewer.name })
          : intl.formatMessage(mn.CHAIR_REVIEW),
        lines: [intl.formatMessage(mn.withReviewerLine)],
      }
    }
    if (p.state === 'CIRCULATED') {
      const a = p.answers
      return {
        tone: 'warn',
        icon: Clock3,
        title: p.commentsUntil
          ? intl.formatMessage(mnv.commentsByTitle, { date: weekday(intl, p.commentsUntil, timeZone) })
          : intl.formatMessage(mn.CIRCULATED),
        lines: [
          ...(p.circulatedAt && a
            ? [
                intl.formatMessage(mnv.circulatedAnswered, {
                  date: day(intl, p.circulatedAt, timeZone),
                  answered: a.readers - a.notYet,
                  readers: a.readers,
                }),
              ]
            : []),
          ...(p.linkedMeeting
            ? [
                intl.formatMessage(mnv.linkedTo, {
                  meeting: p.linkedMeeting.label ?? day(intl, p.linkedMeeting.startsAt, timeZone),
                }),
              ]
            : []),
        ],
        deadline: !p.viewerRecused,
      }
    }
    const approving = p.approvingMeeting
    return {
      tone: 'info',
      icon: Clock3,
      title: approving
        ? intl.formatMessage(mnv.approvingTitle, {
            meeting: approving.label ?? day(intl, approving.startsAt, timeZone),
            date: day(intl, approving.startsAt, timeZone),
          })
        : p.confirmer
          ? intl.formatMessage(mnv.waitingFor, { name: p.confirmer.name })
          : intl.formatMessage(mn.AWAITING_CHAIR),
      lines: approving
        ? p.confirmer
          ? [intl.formatMessage(mnv.amend, { name: p.confirmer.name })]
          : []
        : [ended()].filter(Boolean),
    }
  }
  if (p.viewerAccess === 'REVIEWER' && p.mayReview) {
    return {
      tone: 'warn',
      icon: Clock3,
      title: intl.formatMessage(mn.reviewYouTitle),
      lines: [intl.formatMessage(mn.reviewYouLine)],
    }
  }
  if (p.mayConfirm) {
    return {
      tone: 'warn',
      icon: Gavel,
      title: intl.formatMessage(mn.confirmTitle),
      lines: [ended(), `${intl.formatMessage(mn.approveLead)} ${intl.formatMessage(mn.approveStepUp)}`].filter(Boolean),
    }
  }
  if (p.viewerAccess === 'LINKED') {
    return {
      tone: 'info',
      icon: Clock3,
      title: intl.formatMessage(mn.linkedTitle),
      lines: [intl.formatMessage(mn.linkedLine)],
    }
  }
  if (p.state === 'CIRCULATED' && p.mayComment) {
    const none = p.answered
    return {
      tone: 'warn',
      icon: Clock3,
      title: p.commentsUntil
        ? intl.formatMessage(mnv.sendCommentsBy, { date: weekday(intl, p.commentsUntil, timeZone) })
        : intl.formatMessage(mn.CIRCULATED),
      lines: [
        none
          ? `${intl.formatMessage(mn.noCommentsSent)} ${intl.formatMessage(mn.laterSuggestion)}`
          : intl.formatMessage(mn.readerLine),
      ],
    }
  }
  if (p.state === 'AWAITING_CHAIR') {
    return {
      tone: 'info',
      icon: Clock3,
      title: intl.formatMessage(mn.periodEndedTitle),
      lines: [intl.formatMessage(mn.waitsForChair)],
    }
  }
  return { tone: 'info', icon: Clock3, title: intl.formatMessage(mn[p.state]), lines: [] }
}

/**
 * The steps (flow AD1): Draft, Chair's review, Circulated for comments, then "Approved at BRC 4/2026" (at the next
 * meeting) or "Comment period ended" (by circulation), and "Approved by the chair"; done ones ticked, the current one
 * marked for screen readers too. One under another, in a card beside the minutes' work.
 */
function Steps({ page }: { page: Minutes }) {
  const intl = useIntl()
  const approving = page.approvingMeeting
  const labels = [
    intl.formatMessage(mn.stepDraft),
    intl.formatMessage(mn.stepReview),
    intl.formatMessage(mn.stepCirculated),
    page.approval === 'AT_NEXT_MEETING'
      ? approving?.label
        ? intl.formatMessage(mnv.stepApprovedAt, { meeting: approving.label })
        : intl.formatMessage(mn.stepNextMeeting)
      : intl.formatMessage(mn.stepEnded),
    intl.formatMessage(mn.stepApproved),
  ]
  const at: Record<Stage, number> = { DRAFT: 0, CHAIR_REVIEW: 1, CIRCULATED: 2, AWAITING_CHAIR: 4, APPROVED: 5 }
  const now = at[page.state]
  return (
    <CardFrame id="minutes-steps" title={intl.formatMessage(mn.steps)}>
      <ol className="flex flex-col gap-2.5">
        {labels.map((label, i) => {
          const done = i < now
          const current = i === now
          return (
            <li
              key={label}
              aria-current={current ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2.5 text-sm',
                current ? 'font-semibold' : done ? '' : 'text-muted-foreground',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-5.5 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                  done && 'border-status-ok-border bg-status-ok-bg text-status-ok-fg',
                  current && 'border-primary bg-primary text-primary-foreground',
                  !done && !current && 'bg-background',
                )}
              >
                {done ? <Check className="size-3" /> : i + 1}
              </span>
              {label}
              <span className="sr-only">
                {done ? intl.formatMessage(mn.stepDone) : current ? intl.formatMessage(mn.stepNow) : ''}
              </span>
            </li>
          )
        })}
      </ol>
    </CardFrame>
  )
}

/** The meeting, the day it was held, how the minutes are approved, and the dates of the stage. */
function About({ page: p, meeting: m, timeZone }: { page: Minutes; meeting?: MeetingResponse; timeZone?: string }) {
  const intl = useIntl()
  const held = m?.startsAt ?? p.heldAt
  const approving = p.approvingMeeting
  return (
    <CardFrame id="minutes-about" title={intl.formatMessage(mn.about)}>
      <dl className="flex flex-col divide-y divide-border/60 text-sm">
        {m ? (
          <Row label={intl.formatMessage(mn.rowMeeting)}>
            <span className="flex flex-col">
              <Link
                to="/meetings/$meetingId"
                params={{ meetingId: p.meetingId }}
                className="w-fit underline underline-offset-4 hover:decoration-2"
              >
                {meetingName(m)}
              </Link>
              <span className="text-xs text-muted-foreground">{m.forumName}</span>
            </span>
          </Row>
        ) : null}
        {held ? <Row label={intl.formatMessage(mn.rowHeldOn)}>{day(intl, held, timeZone)}</Row> : null}
        <Row label={intl.formatMessage(mn.rowApproval)}>
          {intl.formatMessage(p.approval === 'AT_NEXT_MEETING' ? mn.approvalAtNext : mn.approvalByCirculation)}
        </Row>
        {p.state === 'CHAIR_REVIEW' && p.reviewer ? (
          <Row label={intl.formatMessage(mn.rowReviewer)}>{p.reviewer.name}</Row>
        ) : null}
        {p.circulatedAt && p.state !== 'DRAFT' && p.state !== 'CHAIR_REVIEW' ? (
          <Row label={intl.formatMessage(mn.rowCirculated)}>{day(intl, p.circulatedAt, timeZone)}</Row>
        ) : null}
        {p.state === 'CIRCULATED' && p.commentsUntil ? (
          <Row label={intl.formatMessage(mn.rowCommentsBy)}>{weekday(intl, p.commentsUntil, timeZone)}</Row>
        ) : null}
        {approving && p.state !== 'APPROVED' ? (
          <Row label={intl.formatMessage(mn.rowApprovingMeeting)}>
            {approving.label ?? day(intl, approving.startsAt, timeZone)}
          </Row>
        ) : null}
        {p.state === 'APPROVED' && p.approvedAt ? (
          <Row label={intl.formatMessage(mn.rowApproved)}>{day(intl, p.approvedAt, timeZone)}</Row>
        ) : null}
      </dl>
    </CardFrame>
  )
}
