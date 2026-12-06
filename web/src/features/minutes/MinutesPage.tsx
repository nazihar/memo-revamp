import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useIntl } from 'react-intl'
import { getMeetingOptions } from '@/api/generated/@tanstack/react-query.gen'
import { BackLink } from '@/components/page/BackLink'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge, type Tone } from '@/components/ui/badge'
import { StatusBadge } from '@/features/meetings/StatusBadge'
import { cn } from '@/lib/utils'
import { ApprovedPanel } from './ApprovedPanel'
import { notForMe, useMinutes, useMinutesItems } from './data'
import { COLUMN } from './look'
import { mn, mnv } from './messages'
import { ReaderCard } from './ReaderCard'
import { ConfirmCard, ReviewCard } from './ReviewCard'
import { SecretaryPanel } from './SecretaryPanel'
import { day, meetingWords, type Minutes, type Stage } from './words'

const TONES: Record<Stage, Tone> = {
  DRAFT: 'neutral',
  CHAIR_REVIEW: 'warn',
  CIRCULATED: 'warn',
  AWAITING_CHAIR: 'warn',
  APPROVED: 'ok',
}

/**
 * `/meetings/$meetingId/minutes` (Phase 4 E06 T11, flows AD–AG; the address the minutes' notifications open; redesign
 * E09 T9, the `Minutes` boards): "Back to the meeting" above the title, the minutes as the viewer reads them per stage
 * in one column at the room's size — the steps, then the secretaries' drafting and circulation tools and the comments,
 * the chair's review, a reader's "Minutes to read", the chair's approval, and once approved the record and its
 * corrections, each a card. Someone who does not read the minutes now keeps the title and the meeting's state, with
 * "This copy is not available to you." under them.
 */
export function MinutesPage({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  const minutes = useMinutes(meetingId)
  const meeting = useQuery({ ...getMeetingOptions({ path: { meetingId } }), retry: false })
  const items = useMinutesItems(minutes.data, meetingId)
  const m = meeting.data
  const name = meetingWords(intl, m)
  const timeZone = m?.timeZone
  const date = m ? day(intl, m.startsAt, m.timeZone) : undefined
  const title = (
    <span id="minutes-title">
      {m ? intl.formatMessage(mnv.pageTitle, { meeting: name }) : intl.formatMessage(mn.title)}
    </span>
  )
  // The meeting is the way back; one the viewer cannot see has none.
  const back = meeting.isError ? null : (
    <BackLink to={`/meetings/${meetingId}`} className="mb-0 self-start">
      {intl.formatMessage(mn.backToMeeting)}
    </BackLink>
  )

  if (minutes.isPending) {
    return (
      <div className={COLUMN}>
        {back}
        <LoadingState />
      </div>
    )
  }
  if (minutes.isError) {
    if (!notForMe(minutes.error)) {
      return (
        <div className={COLUMN}>
          {back}
          <ErrorState error={minutes.error} onRetry={() => void minutes.refetch()} />
        </div>
      )
    }
    // Not for this viewer now (a member before circulation, the chair while drafting): the minutes' own stage is not
    // theirs to know, the meeting's state is.
    return (
      <section aria-labelledby="minutes-title" className={COLUMN}>
        {back}
        <PageHeader className="mb-0" title={title} status={m ? <StatusBadge meeting={m} /> : null} description={date} />
        <p className="rounded-lg border border-dashed px-4 py-12 text-center font-semibold">
          {intl.formatMessage(mn.copyMissing)}
        </p>
      </section>
    )
  }
  const page = minutes.data
  const access = page.viewerAccess
  const reading = (access === 'READER' || access === 'LINKED') && page.state !== 'APPROVED'
  return (
    <section aria-labelledby="minutes-title" className={COLUMN}>
      {back}
      <PageHeader
        className="mb-0"
        title={title}
        status={
          <Badge tone={TONES[page.state]}>
            {page.state === 'APPROVED' && page.approvedAt
              ? intl.formatMessage(mnv.approvedOn, { date: day(intl, page.approvedAt, timeZone) })
              : intl.formatMessage(mn[page.state])}
          </Badge>
        }
        description={
          date ? intl.formatMessage(mnv.lead, { date, mode: intl.formatMessage(mn[page.approval]) }) : undefined
        }
      />
      <Steps page={page} />
      {page.mayConfirm ? (
        <ConfirmCard page={page} meetingName={name} meetingDate={m?.startsAt} timeZone={timeZone} />
      ) : null}
      {access === 'REVIEWER' && page.mayReview ? <ReviewCard page={page} meetingName={name} /> : null}
      {reading && !page.mayConfirm ? (
        <ReaderCard page={page} meetingName={name} items={items} timeZone={timeZone} />
      ) : null}
      {access === 'MANAGER' && page.state !== 'APPROVED' ? (
        <SecretaryPanel page={page} items={items} meetingName={name} timeZone={timeZone} />
      ) : null}
      {page.state === 'APPROVED' ? (
        <ApprovedPanel page={page} items={items} meetingName={name} timeZone={timeZone} />
      ) : null}
    </section>
  )
}

/**
 * The steps (flow AD1): Draft, Chair's review, Circulated for comments, then "Approved at BRC 4/2026" (at the next
 * meeting) or "Comment period ended" (by circulation), and "Approved by the chair"; done ones ticked, the current one
 * marked for screen readers too. A row that wraps from 640 px, one under another on phones.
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
    <nav aria-label={intl.formatMessage(mn.steps)}>
      <ol className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-5">
        {labels.map((label, i) => {
          const done = i < now
          const current = i === now
          return (
            <li
              key={label}
              aria-current={current ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2 text-sm',
                current ? 'font-semibold' : done ? '' : 'text-muted-foreground',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-5.5 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                  done && 'border-status-ok-border bg-status-ok-bg text-status-ok-fg',
                  current && 'border-primary bg-primary text-primary-foreground',
                  !done && !current && 'bg-muted',
                )}
              >
                {done ? <Check className="size-3.5" /> : i + 1}
              </span>
              {label}
              <span className="sr-only">
                {done ? intl.formatMessage(mn.stepDone) : current ? intl.formatMessage(mn.stepNow) : ''}
              </span>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
