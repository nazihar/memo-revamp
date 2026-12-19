import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CalendarDays, Clock3, FileText, Gavel, LockKeyhole, Paperclip, Undo2, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getAgendaDraftOptions,
  getForumOptions,
  getForumPolicyOptions,
  getForumSubmissionOptions,
  getMeetingOptions,
  getMemoOptions,
  listMemoAttachmentsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { AgendaDraftResponse, AgendaItemResponse, AttachmentView, MemoView } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { useSession } from '@/features/auth/session'
import { meetingName } from '@/features/meetings/shared'
import { CardFrame } from '@/features/memo/aside/state-card'
import { RouteProgress } from '@/features/memo/aside/RouteProgress'
import { FilePreviewDialog } from '@/features/memo/FilePreviewDialog'
import { fileSize } from '@/features/memo/file-size'
import { detailText } from '@/features/memo/memo-details'
import { useTerms, type TermValues } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { fmt } from './messages'
import { useNextMeeting } from './next-meeting'
import { ppm, ppt, ppv } from './paper-page-messages'
import { outcomeLabels, pm } from './papers-messages'
import { paperTone, type Submission } from './papers'
import { PaperTimeline } from './PaperTimeline'
import { formatDay } from './shared'
import { sm, smt, smv } from './submission-messages'
import { actionsFor, ageInDays, seesPapers, triages, waitingTooLong, type TriageAction } from './submissions'
import { TriageDialog } from './TriageDialogs'
import { PageTitle } from '@/components/page/PageHeader'

/**
 * `/committees/$forumId/submissions/$submissionId`: one paper, where the committee's notifications and its Papers list
 * lead (the `Paper` board, 2026-12-16). Its author, its presenter, readers of its memo and the committee's officers open
 * it; secretaries and administrators triage it here.
 *
 * The memo's subject is the title, with the status and Late or Waiting too long beside it. A banner says where the paper
 * stands and what happens next; the cover sheet (with Edit) and the meeting pack follow; the right column holds the memo,
 * its route (the memo page's Approvers card, the committee's step among the others) and the paper so far. Triage is in
 * the header (Accept and Return for more information, the rest under ⋯), and in a bar at the foot of a phone's screen.
 */
export function SubmissionPage({ forumId, submissionId }: { forumId: string; submissionId: string }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const me = useSession().data?.user?.id
  const paper = useQuery(getForumSubmissionOptions({ path: { forumId, id: submissionId } }))
  // Officers only; anyone else gets 404 here and simply sees no triage actions.
  const forum = useQuery({ ...getForumOptions({ path: { forumId } }), retry: false })
  const officer = forum.data ? seesPapers(forum.data) : false
  const triager = forum.data ? triages(forum.data) : false
  const policy = useQuery({ ...getForumPolicyOptions({ path: { forumId } }), enabled: officer })
  const memoId = paper.data?.memo?.id
  const memo = useQuery({ ...getMemoOptions({ path: { id: memoId ?? '' } }), enabled: Boolean(memoId), retry: false })
  const [open, setOpen] = useState<TriageAction>()

  // Officers go back to the committee's papers; the memo's people to the memo; anyone else to the committees.
  const back =
    officer && paper.data ? (
      <BackLink to={`/committees/${forumId}`} search={{ tab: 'submissions' }}>
        {intl.formatMessage(smv.back, { name: paper.data.forumName })}
      </BackLink>
    ) : memoId ? (
      <BackLink to={`/memos/${memoId}`}>{intl.formatMessage(ppm.backToMemo)}</BackLink>
    ) : (
      <BackLink to="/committees">{intl.formatMessage(fmt.back, terms)}</BackLink>
    )

  if (paper.isPending) return <LoadingState />
  if (paper.isError) {
    return (
      <>
        {back}
        {pageStateFor(paper.error, {
          onRetry: () => void paper.refetch(),
          missing: {
            title: intl.formatMessage(sm.notFound),
            description: intl.formatMessage(smt.notFoundHint, terms),
            actions: <Button render={<Link to="/committees" />}>{intl.formatMessage(fmt.goTo, terms)}</Button>,
          },
        })}
      </>
    )
  }
  const s = paper.data
  const view = memo.data
  const author =
    view?.readingAs === 'INITIATOR' || view?.readingAs === 'COAUTHOR' || (me !== undefined && s.submittedBy.id === me)
  const actions = triager ? actionsFor(s) : []
  const canAccept = actions.includes('accept')
  const more = actions.filter((a) => a === 'defer' || a === 'refer' || a === 'cover')

  const labels: Record<TriageAction, string> = {
    accept: intl.formatMessage(sm.accept),
    defer: intl.formatMessage(sm.defer),
    return: intl.formatMessage(sm.returnIt),
    decline: intl.formatMessage(sm.decline),
    refer: intl.formatMessage(smt.refer, terms),
    cover: intl.formatMessage(sm.coverSheet),
  }
  const name = s.memo?.reference ?? s.memo?.subject ?? intl.formatMessage(pm.restricted)
  // ⋯: Defer, Refer and Edit cover sheet, then Decline in red; on phones Return for more information leads it.
  const moreMenu =
    actions.length > 0 ? (
      <ResponsiveMenu label={intl.formatMessage(ppv.more, { name })} size="icon" outline>
        {phone && actions.includes('return') ? (
          <ResponsiveMenuItem
            onSelect={() => {
              setOpen('return')
            }}
          >
            {labels.return}
          </ResponsiveMenuItem>
        ) : null}
        {more.map((action) => (
          <ResponsiveMenuItem
            key={action}
            onSelect={() => {
              setOpen(action)
            }}
          >
            {labels[action]}
          </ResponsiveMenuItem>
        ))}
        {actions.includes('decline') ? (
          <>
            <ResponsiveMenuSeparator />
            <ResponsiveMenuItem
              destructive
              onSelect={() => {
                setOpen('decline')
              }}
            >
              {labels.decline}
            </ResponsiveMenuItem>
          </>
        ) : null}
      </ResponsiveMenu>
    ) : null

  return (
    <section
      aria-labelledby="paper-title"
      className={cn('flex flex-col gap-5', phone && actions.length > 0 && 'pb-20')}
    >
      <Header submission={s} back={back} late={<LateBadge submission={s} officer={officer} />}>
        {!phone && actions.length > 0 ? (
          <div role="toolbar" aria-label={intl.formatMessage(ppm.triage)} className="flex shrink-0 flex-wrap gap-2">
            {canAccept ? (
              <Button
                // Accept green, Return amber: the colours of the states they lead to (owner feedback 2026-12-19).
                variant="approve"
                onClick={() => {
                  setOpen('accept')
                }}
              >
                {labels.accept}
              </Button>
            ) : null}
            {actions.includes('return') ? (
              <Button
                variant="return"
                onClick={() => {
                  setOpen('return')
                }}
              >
                {labels.return}
              </Button>
            ) : null}
            {moreMenu}
          </div>
        ) : null}
      </Header>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex max-w-[780px] min-w-0 flex-[999_1_520px] flex-col gap-4">
          <Banner submission={s} officer={officer} triager={triager} author={author} />
          <CoverSheet
            submission={s}
            onEdit={
              actions.includes('cover')
                ? () => {
                    setOpen('cover')
                  }
                : undefined
            }
          />
          {view ? <Pack memo={view} submission={s} triager={triager} /> : null}
        </div>
        <aside
          aria-label={intl.formatMessage(ppm.theMemo)}
          className="flex max-w-[360px] min-w-0 flex-[1_1_300px] flex-col gap-4 max-sm:max-w-none"
        >
          <MemoCard submission={s} memo={view} />
          {view ? <RouteProgress view={view} me={me} /> : null}
          <CardFrame id="paper-so-far" title={intl.formatMessage(ppm.soFar)}>
            <PaperTimeline submission={s} dateAbove className="gap-3" />
            {s.previousId ? (
              <Link
                to="/committees/$forumId/submissions/$submissionId"
                params={{ forumId: s.forumId, submissionId: s.previousId }}
                className="w-fit text-sm underline underline-offset-4"
              >
                {intl.formatMessage(ppm.earlier)}
              </Link>
            ) : null}
          </CardFrame>
        </aside>
      </div>

      {phone && actions.length > 0 ? (
        <div
          role="toolbar"
          aria-label={intl.formatMessage(ppm.triage)}
          // Fixed to the bottom like the memo's decision bar; index.css keeps what the browser scrolls to above it.
          data-slot="decision-bar"
          className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
        >
          {canAccept ? (
            <Button
              variant="approve"
              className="flex-1"
              onClick={() => {
                setOpen('accept')
              }}
            >
              {labels.accept}
            </Button>
          ) : s.meetingId ? (
            <Button
              variant="outline"
              className="flex-1"
              render={<Link to="/meetings/$meetingId" params={{ meetingId: s.meetingId }} />}
            >
              {intl.formatMessage(ppm.openMeeting)}
            </Button>
          ) : (
            <span className="flex-1" />
          )}
          {moreMenu}
        </div>
      ) : null}

      {open ? (
        <TriageDialog
          action={open}
          submission={s}
          policy={policy.data?.submissionPolicy}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/** The memo's subject as the title, the status and flags beside it, and under it the number, committee, purpose, sender. */
function Header({
  submission: s,
  back,
  late,
  children,
}: {
  submission: Submission
  back: ReactNode
  late: ReactNode
  children?: ReactNode
}) {
  const intl = useIntl()
  const meta = [
    s.memo?.reference ? (
      <span key="ref" dir="ltr" className="font-mono text-text-2">
        {s.memo.reference}
      </span>
    ) : null,
    <span key="for">{intl.formatMessage(ppv.paperFor, { name: s.forumName })}</span>,
    <span key="purpose">{intl.formatMessage(pm[s.purpose])}</span>,
    <span key="from">{intl.formatMessage(ppv.from, { name: s.submittedBy.name })}</span>,
  ].filter(Boolean)
  return (
    <div className="flex flex-col gap-2">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <PageTitle id="paper-title" dir="auto">
              {s.memo?.subject ?? intl.formatMessage(pm.restricted)}
            </PageTitle>
            <Badge tone={paperTone[s.status]}>{intl.formatMessage(pm[s.status])}</Badge>
            {late}
            {waitingTooLong(s) ? <Badge tone="warn">{intl.formatMessage(sm.waitingLong)}</Badge> : null}
            {s.waits ? null : <Badge tone="muted">{intl.formatMessage(sm.forInformation)}</Badge>}
          </div>
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-meta text-muted-foreground">
            {meta.map((part, i) => (
              <span key={i} className="contents">
                {i > 0 ? <span aria-hidden="true" className="before:content-['·']" /> : null}
                {part}
              </span>
            ))}
          </p>
        </div>
        {children}
      </div>
    </div>
  )
}

/** The next meeting and its agenda draft (the paper deadline), for the officers while the paper waits for triage. */
function useNextDraft(forumId: string, enabled: boolean) {
  const { next } = useNextMeeting(forumId, enabled)
  const draft = useQuery({
    ...getAgendaDraftOptions({ path: { meetingId: next?.id ?? '' } }),
    enabled: enabled && Boolean(next),
    retry: false,
  })
  return { next, draft: draft.data }
}

/** "Late" beside the status: the next meeting's papers were due before today and the paper still waits for triage. */
function LateBadge({ submission: s, officer }: { submission: Submission; officer: boolean }) {
  const intl = useIntl()
  const { draft } = useNextDraft(s.forumId, officer && s.status === 'QUEUED')
  return draft?.deadlinePassed ? <Badge tone="warn">{intl.formatMessage(ppm.late)}</Badge> : null
}

type Tone = 'info' | 'warn' | 'ok' | 'danger' | 'neutral'
const BOX: Record<Tone, string> = {
  info: 'border-info-border bg-info-bg',
  warn: 'border-status-warn-border bg-status-warn-bg',
  ok: 'border-status-ok-border bg-status-ok-bg',
  danger: 'border-status-danger-border bg-status-danger-bg',
  neutral: 'border-border bg-sidebar',
}
const TEXT: Record<Tone, string> = {
  info: 'text-info-fg',
  warn: 'text-status-warn-fg',
  ok: 'text-status-ok-fg',
  danger: 'text-status-danger-fg',
  neutral: 'text-text-2',
}
const EDGE: Record<Tone, string> = {
  info: 'border-info-border',
  warn: 'border-status-warn-border',
  ok: 'border-status-ok-border',
  danger: 'border-status-danger-border',
  neutral: 'border-border',
}

interface BannerModel {
  tone: Tone
  icon: LucideIcon
  title: string
  lines: string[]
  quote?: string
  extra?: string
  link?: { to: 'meeting' | 'memo'; id: string }
}

/** Where the paper stands and what happens next, in the reader's words (the `Paper` board's banner). */
function Banner({
  submission: s,
  officer,
  triager,
  author,
}: {
  submission: Submission
  officer: boolean
  triager: boolean
  author: boolean
}) {
  const intl = useIntl()
  const terms = useTerms()
  const { next, draft } = useNextDraft(s.forumId, officer && s.status === 'QUEUED')
  // The meeting it is on: its name, and the item's number on the agenda for those who see the draft.
  const meeting = useQuery({
    ...getMeetingOptions({ path: { meetingId: s.meetingId ?? '' } }),
    enabled: Boolean(s.meetingId),
    retry: false,
  })
  const placed = useQuery({
    ...getAgendaDraftOptions({ path: { meetingId: s.meetingId ?? '' } }),
    enabled: officer && Boolean(s.meetingId) && s.status === 'ACCEPTED',
    retry: false,
  })
  const model = bannerModel(intl, terms, s, {
    triager,
    author,
    next: next ? { name: meetingName(next), startsAt: next.startsAt } : undefined,
    draft,
    meeting: meeting.data ? { name: meetingName(meeting.data), startsAt: meeting.data.startsAt } : undefined,
    item: placed.data ? itemNumber(placed.data, s.id) : undefined,
  })
  const Icon = model.icon
  return (
    <section
      aria-label={intl.formatMessage(ppm.whereItStands)}
      className={cn('flex flex-col gap-3 rounded-lg border px-4 py-3.5 max-sm:p-3', BOX[model.tone])}
    >
      <div className="flex flex-wrap items-start gap-3.5 max-sm:gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-md border bg-card max-sm:size-8',
            EDGE[model.tone],
            TEXT[model.tone],
          )}
        >
          <Icon className="size-[18px] max-sm:size-4" />
        </span>
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
          <p className="text-base leading-[22px] font-semibold max-sm:text-sm max-sm:leading-5">{model.title}</p>
          {model.lines.length ? <p className="text-sm text-text-2">{model.lines.join(' ')}</p> : null}
        </div>
        {model.link ? (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:w-full"
            render={
              model.link.to === 'meeting' ? (
                <Link to="/meetings/$meetingId" params={{ meetingId: model.link.id }} />
              ) : (
                <Link to="/memos/$memoId" params={{ memoId: model.link.id }} />
              )
            }
          >
            {intl.formatMessage(model.link.to === 'meeting' ? ppm.openMeeting : ppm.openMemo)}
          </Button>
        ) : null}
      </div>
      {model.quote ? (
        <blockquote
          dir="auto"
          className={cn(
            'rounded-md border bg-card px-3.5 py-2.5 text-sm leading-[22px] whitespace-pre-line text-foreground max-sm:px-3',
            EDGE[model.tone],
          )}
        >
          {model.quote}
        </blockquote>
      ) : null}
      {model.extra ? (
        <p className="rounded-md border border-status-warn-border bg-card px-3.5 py-2.5 text-meta max-sm:px-3">
          {model.extra}
        </p>
      ) : null}
    </section>
  )
}

/** The number of the agenda item that carries the paper ("4", "4.1"), when it is on this draft. */
function itemNumber(draft: AgendaDraftResponse, submissionId: string): string | undefined {
  const find = (items: AgendaItemResponse[]): AgendaItemResponse | undefined => {
    for (const item of items) {
      if (item.submissionId === submissionId) return item
      const sub = find(item.subItems)
      if (sub) return sub
    }
    return undefined
  }
  for (const section of draft.sections) {
    const item = find(section.items)
    if (item) return item.number ?? undefined
  }
  return undefined
}

/** The banner's words for the paper's status and its reader. */
function bannerModel(
  intl: IntlShape,
  terms: TermValues,
  s: Submission,
  facts: {
    triager: boolean
    author: boolean
    next?: { name: string; startsAt: string }
    draft?: Pick<AgendaDraftResponse, 'deadlinePassed' | 'paperDeadline' | 'lateMode'>
    meeting?: { name: string; startsAt: string }
    item?: string
  },
): BannerModel {
  const day = (instant: string) => intl.formatDate(instant, { dateStyle: 'medium' })
  const by = (at: string | null | undefined) =>
    s.triagedBy && at ? intl.formatMessage(ppv.byOn, { name: s.triagedBy.name, date: day(at) }) : undefined
  const lines = (...words: (string | undefined)[]) => words.filter((w): w is string => Boolean(w))
  switch (s.status) {
    case 'QUEUED': {
      if (facts.author) {
        return {
          tone: 'info',
          icon: Clock3,
          title: intl.formatMessage(ppt.withSecretary, terms),
          lines: [
            intl.formatMessage(ppv.sentOn, { date: day(s.submittedAt) }),
            intl.formatMessage(ppt.queuedAuthor, terms),
          ],
        }
      }
      const sent = intl.formatMessage(ppv.sent, { date: day(s.submittedAt), days: ageInDays(s.submittedAt) })
      const next = facts.next
        ? intl.formatMessage(ppv.nextMeeting, { name: facts.next.name, date: day(facts.next.startsAt) })
        : undefined
      const late =
        facts.draft?.deadlinePassed && facts.draft.paperDeadline
          ? `${intl.formatMessage(ppv.lateFor, { date: formatDay(intl, facts.draft.paperDeadline) })} ${intl.formatMessage(
              ppm[`late${facts.draft.lateMode}`],
            )}`
          : undefined
      if (waitingTooLong(s)) {
        return {
          tone: 'warn',
          icon: Clock3,
          title: intl.formatMessage(ppm.waitingTooLong),
          lines: lines(
            sent,
            s.remindedAt ? intl.formatMessage(ppv.reminded, { date: day(s.remindedAt) }) : undefined,
            next,
          ),
          extra: late,
        }
      }
      return {
        tone: 'info',
        icon: Clock3,
        title: intl.formatMessage(facts.triager ? ppm.waitingForYou : ppm.waitingForSecretary),
        lines: lines(sent, next),
        extra: late,
      }
    }
    case 'ACCEPTED': {
      const accepted =
        s.triagedBy && s.triagedAt
          ? intl.formatMessage(ppv.acceptedBy, { name: s.triagedBy.name, date: day(s.triagedAt) })
          : undefined
      if (s.meetingId) {
        const on = facts.meeting
          ? { name: facts.meeting.name, date: day(facts.meeting.startsAt) }
          : { name: s.forumName, date: s.meetingDate ? formatDay(intl, s.meetingDate) : '' }
        return {
          tone: 'ok',
          icon: CalendarDays,
          title: intl.formatMessage(ppv.onAgenda, on),
          lines: lines(
            facts.item ? intl.formatMessage(ppv.item, { number: facts.item }) : undefined,
            accepted,
            intl.formatMessage(ppm.membersRead),
          ),
          link: { to: 'meeting', id: s.meetingId },
        }
      }
      return {
        tone: 'ok',
        icon: CalendarDays,
        title: intl.formatMessage(ppm.accepted),
        lines: lines(accepted, intl.formatMessage(ppm.waitsInTray)),
      }
    }
    case 'DEFERRED':
      return {
        tone: 'neutral',
        icon: CalendarDays,
        title: s.targetDate
          ? intl.formatMessage(ppv.deferredTo, { date: formatDay(intl, s.targetDate) })
          : intl.formatMessage(ppm.deferredLater),
        quote: s.reason ?? undefined,
        lines: lines(by(s.triagedAt), intl.formatMessage(ppt.keepsWaiting, terms)),
      }
    case 'DECIDED': {
      const outcome = s.outcome ? intl.formatMessage(outcomeLabels[s.outcome]) : ''
      return {
        tone: 'ok',
        icon: Gavel,
        title: intl.formatMessage(ppv.decided, { date: day(s.decidedAt ?? s.submittedAt), outcome }),
        lines: lines(
          facts.meeting ? intl.formatMessage(ppv.decidedAt, { name: facts.meeting.name }) : undefined,
          s.waits ? intl.formatMessage(ppm.movedOn) : undefined,
        ),
        link: s.meetingId ? { to: 'meeting', id: s.meetingId } : undefined,
      }
    }
    case 'RETURNED':
      return {
        tone: 'warn',
        icon: Undo2,
        title: facts.author
          ? intl.formatMessage(ppm.returnedToYou)
          : intl.formatMessage(ppv.returnedTo, { name: s.submittedBy.name }),
        quote: s.reason ?? undefined,
        lines: lines(by(s.triagedAt), intl.formatMessage(facts.author ? ppm.returnedLineAuthor : ppm.returnedLine)),
        link: facts.author && s.memo ? { to: 'memo', id: s.memo.id } : undefined,
      }
    case 'DECLINED':
      return {
        tone: 'danger',
        icon: Undo2,
        title: intl.formatMessage(ppm.declined),
        quote: s.reason ?? undefined,
        lines: lines(by(s.triagedAt), intl.formatMessage(ppm.declinedLine)),
      }
    case 'REFERRED':
      return {
        tone: 'neutral',
        icon: Undo2,
        title: intl.formatMessage(ppt.referred, terms),
        quote: s.reason ?? undefined,
        lines: lines(by(s.triagedAt), intl.formatMessage(ppt.referredLine, terms)),
      }
    case 'WITHDRAWN':
      return {
        tone: 'neutral',
        icon: Undo2,
        title: intl.formatMessage(ppm.withdrawn),
        lines: [intl.formatMessage(ppt.withdrawnLine, terms)],
      }
  }
}

/** The cover sheet: what the meeting sees about the paper, with Edit for those who triage it. */
function CoverSheet({ submission: s, onEdit }: { submission: Submission; onEdit?: () => void }) {
  const intl = useIntl()
  return (
    <CardFrame
      id="paper-cover"
      title={intl.formatMessage(ppm.cover)}
      sub={intl.formatMessage(ppm.coverLead)}
      end={
        onEdit ? (
          <Button variant="outline" size="sm" onClick={onEdit}>
            {intl.formatMessage(ppm.edit)}
          </Button>
        ) : undefined
      }
    >
      <dl className="flex flex-col divide-y divide-border/60 text-sm">
        <Row label={intl.formatMessage(sm.purpose)}>{intl.formatMessage(pm[s.purpose])}</Row>
        {s.resolutionSought ? (
          <Row label={intl.formatMessage(sm.resolutionSought)}>
            <span dir="auto" className="leading-[22px] whitespace-pre-wrap">
              {s.resolutionSought}
            </span>
          </Row>
        ) : null}
        {s.presenter ? <Row label={intl.formatMessage(sm.presenter)}>{s.presenter.name}</Row> : null}
        {s.targetDate ? <Row label={intl.formatMessage(ppm.targetMeeting)}>{formatDay(intl, s.targetDate)}</Row> : null}
      </dl>
    </CardFrame>
  )
}

/** A row of a card's list: the term in a column from 640 px (always, when narrow), above its value on phones. */
function Row({ label, narrow = false, children }: { label: string; narrow?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'grid gap-1 py-2.5 first:pt-0 last:pb-0',
        narrow ? 'grid-cols-[108px_1fr] gap-2.5' : 'sm:grid-cols-[170px_1fr] sm:gap-3',
      )}
    >
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

/** What members get with the item: the memo's document, then its attachments, each opened from here. */
function Pack({ memo, submission: s, triager }: { memo: MemoView; submission: Submission; triager: boolean }) {
  const intl = useIntl()
  const attachments = useQuery({ ...listMemoAttachmentsOptions({ path: { id: memo.id } }), retry: false })
  const [preview, setPreview] = useState<AttachmentView>()
  const done = s.status === 'DECIDED' || (s.status === 'ACCEPTED' && Boolean(s.meetingId))
  const open = s.status === 'QUEUED' || s.status === 'ACCEPTED' || s.status === 'DEFERRED'
  const files = attachments.data ?? []
  const empty = !memo.document && files.length === 0
  return (
    <CardFrame
      id="paper-pack"
      title={intl.formatMessage(ppm.pack)}
      sub={intl.formatMessage(done ? ppm.packLeadDone : ppm.packLead)}
    >
      {empty ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ppm.packEmpty)}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/60">
          {memo.document ? (
            <PackRow
              icon={FileText}
              name={memo.document.name}
              meta={intl.formatMessage(ppv.memoVersion, {
                version: memo.document.number,
                size: fileSize(intl, memo.document.sizeBytes),
              })}
              open={
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link to="/memos/$memoId/document" params={{ memoId: memo.id }} search={{ mode: 'view' }} />}
                >
                  {intl.formatMessage(ppm.open)}
                </Button>
              }
            />
          ) : null}
          {files.map((file) => (
            <PackRow
              key={file.id}
              icon={file.restricted ? LockKeyhole : Paperclip}
              name={file.restricted ? intl.formatMessage(pm.restricted) : (file.title ?? '')}
              meta={
                file.restricted
                  ? intl.formatMessage(ppm.restrictedFile)
                  : intl.formatMessage(ppv.attachmentSize, { size: fileSize(intl, file.sizeBytes) })
              }
              open={
                file.restricted || !file.fileId || !file.versionId ? null : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPreview(file)
                    }}
                  >
                    {intl.formatMessage(ppm.open)}
                  </Button>
                )
              }
            />
          ))}
        </ul>
      )}
      {triager && open && !empty ? (
        <p className="text-meta text-muted-foreground">{intl.formatMessage(ppm.packHint)}</p>
      ) : null}
      {preview?.fileId && preview.versionId ? (
        <FilePreviewDialog
          fileId={preview.fileId}
          versionId={preview.versionId}
          title={preview.title ?? ''}
          mediaType={preview.mediaType ?? ''}
          onClose={() => {
            setPreview(undefined)
          }}
        />
      ) : null}
    </CardFrame>
  )
}

function PackRow({ icon: Icon, name, meta, open }: { icon: LucideIcon; name: string; meta: string; open: ReactNode }) {
  return (
    <li className="flex min-h-13 items-center gap-3 py-2 first:pt-0 last:pb-0">
      <span
        aria-hidden="true"
        className="flex size-8.5 shrink-0 items-center justify-center rounded-md bg-muted text-text-2"
      >
        <Icon className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span dir="auto" className="truncate text-sm font-medium">
          {name}
        </span>
        <span className="text-xs text-muted-foreground">{meta}</span>
      </span>
      {open}
    </li>
  )
}

/** The memo beside the paper: number, type, classification, who it is from, its first details, and a way to it. */
function MemoCard({ submission: s, memo }: { submission: Submission; memo?: MemoView }) {
  const intl = useIntl()
  return (
    <CardFrame
      id="paper-memo"
      title={intl.formatMessage(ppm.theMemo)}
      end={
        s.memo ? (
          <Button variant="outline" size="sm" render={<Link to="/memos/$memoId" params={{ memoId: s.memo.id }} />}>
            {intl.formatMessage(ppm.openMemo)}
          </Button>
        ) : undefined
      }
    >
      {!s.memo ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(pm.restrictedHint)}</p>
      ) : (
        <dl className="flex flex-col divide-y divide-border/60 text-sm">
          <Row narrow label={intl.formatMessage(ppm.number)}>
            {s.memo.reference ? (
              <span dir="ltr" className="font-mono text-meta">
                {s.memo.reference}
              </span>
            ) : (
              intl.formatMessage(ppm.notNumbered)
            )}
          </Row>
          {memo ? (
            <>
              <Row narrow label={intl.formatMessage(ppm.type)}>
                {memo.type.name}
              </Row>
              <Row narrow label={intl.formatMessage(ppm.classification)}>
                <Badge tone="muted">{memo.classification.name}</Badge>
              </Row>
              {memo.initiator ? (
                <Row narrow label={intl.formatMessage(ppm.from)}>
                  <span className="flex flex-col">
                    {memo.initiator.name}
                    {memo.originUnit ? (
                      <span className="text-xs text-muted-foreground">{memo.originUnit.name}</span>
                    ) : null}
                  </span>
                </Row>
              ) : null}
              {memo.details.slice(0, 3).map((detail) => (
                <Row narrow key={detail.key} label={detail.label}>
                  <span dir="auto" className="tabular-nums">
                    {detailText(intl, detail)}
                  </span>
                </Row>
              ))}
            </>
          ) : null}
        </dl>
      )}
    </CardFrame>
  )
}
