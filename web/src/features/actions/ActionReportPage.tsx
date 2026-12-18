import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CircleCheck, FileText, Gavel, History, Lock, Printer, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getActionReportOptions, getMeetingOptions } from '@/api/generated/@tanstack/react-query.gen'
import type {
  ActionReportResponse,
  ActionReportRowResponse,
  ActionReportSectionResponse,
  ReportMemoResponse,
} from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { StateBanner } from '@/components/page/StateBanner'
import type { StateTone } from '@/components/page/state-tones'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { CardFrame } from '@/features/memo/aside/state-card'
import { statusLabels } from '@/features/memo/memo-messages'
import { statusIcon, statusTone } from '@/features/memo/memo-status'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { am } from './messages'
import { CloseAgreedDialog } from './officer/CloseAgreed'
import { ao } from './officer/messages'
import { RagBadge, RagKey } from './RagBadge'
import { cancelWord, dayOf, dueWords } from './words'

type MemoStatus = keyof typeof statusLabels

type Shown = 'TO_CLOSE' | 'OVERDUE' | 'OPEN' | 'CLOSED' | 'CANCELLED' | 'CORRECTIONS'

const HEADINGS: Record<Shown, (typeof am)[keyof typeof am]> = {
  TO_CLOSE: am.sectionTO_CLOSE,
  OVERDUE: am.sectionOVERDUE,
  OPEN: am.sectionOPEN,
  CLOSED: am.sectionCLOSED,
  CANCELLED: am.sectionCANCELLED,
  CORRECTIONS: am.sectionCORRECTIONS,
}

/** The line under a section's title: what the committee does with it. */
const LEADS: Partial<Record<Shown, (typeof am)[keyof typeof am]>> = {
  TO_CLOSE: am.sectionAsk,
  CLOSED: am.sectionNoting,
  CANCELLED: am.sectionNoting,
}

const shown = (s: ActionReportSectionResponse): s is ActionReportSectionResponse & { section: Shown } =>
  s.section in HEADINGS

/**
 * `/meetings/{id}/action-report`, the action taken report (flow AO, design §1.12; the `ActionReport` boards, 2026-12-17,
 * in the kit of the paper, the meeting, the minutes and the action): "Back to BRC 4/2026"; the title "Action taken report
 * for BRC 4/2026" with its revision ("Revision 1, not the latest" for an earlier one), and the committee, the meeting day
 * and when it was built under it; Print at the header's end and, for the meeting's verifier, "Close what the committee
 * agreed" (a dialog, flow AM2), in a bar at the foot on phones; a banner that says the report is fixed, what is the
 * officer's to close, or that this is an earlier revision; the sections in numbered cards (proposed to close, overdue,
 * open, closed and cancelled since the last meeting, corrections to earlier minutes), each reader's rows and counts by the
 * one rule; and beside them "About this report" (with the other revisions as links) and the key. "Print" opens the
 * reader's rows as a PDF (built on demand by the server).
 */
export function ActionReportPage({
  meetingId,
  revision,
  onRevision,
}: {
  meetingId: string
  revision?: number
  onRevision: (revision: number | undefined) => void
}) {
  const intl = useIntl()
  const phone = usePhone()
  const report = useQuery(getActionReportOptions({ path: { meetingId }, ...(revision ? { query: { revision } } : {}) }))
  const meeting = useQuery({ ...getMeetingOptions({ path: { meetingId } }), retry: false })
  const [closing, setClosing] = useState(false)
  // What the page last said (after the close dialog), and a count that moves focus to it each time.
  const [said, setSaid] = useState({ text: '', times: 0, closed: 0 })
  const saidRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (said.times > 0) saidRef.current?.focus()
  }, [said])

  if (report.isPending) return <LoadingState />
  if (report.isError) {
    return (
      <>
        <BackLink to={`/meetings/${meetingId}`} className="self-start print:hidden">
          {intl.formatMessage(am.reportBack)}
        </BackLink>
        {pageStateFor(report.error, {
          onRetry: () => void report.refetch(),
          missing: {
            title: intl.formatMessage(am.reportNone),
            description: intl.formatMessage(am.reportNoneHint),
            // "Back to the meeting" above is the way on; not the memo pages' Inbox and Search.
            actions: <></>,
          },
        })}
      </>
    )
  }
  const r = report.data
  const m = meeting.data
  const latest = Math.max(...r.revisions, r.revision)
  const earlier = r.revision !== latest
  const pdf = `/api/v1/meetings/${meetingId}/action-report/pdf${revision ? `?revision=${String(revision)}` : ''}`
  // The verifier at the meeting closes what the committee agreed: on the latest revision, while a row may be closed.
  const closable = !earlier && r.can.closeAgreed && r.sections.some((s) => s.rows.some((row) => row.canClose))
  const built = {
    date: intl.formatDate(r.builtAt, { dateStyle: 'medium' }),
    time: intl.formatTime(r.builtAt, { timeStyle: 'short' }),
  }
  const meetingDay = m ? intl.formatDate(m.startsAt, { dateStyle: 'medium', timeZone: m.timeZone }) : undefined
  const meta: ReactNode[] = [
    r.committee,
    meetingDay ? intl.formatMessage(am.reportMetaMeeting, { date: meetingDay }) : null,
    intl.formatMessage(am.reportMetaBuilt, built),
  ].filter(Boolean)

  const printLabel = (
    <>
      <Printer aria-hidden="true" />
      {intl.formatMessage(am.reportPrint)}
    </>
  )
  const close = (
    <Button
      size={phone ? 'room' : 'default'}
      className={phone ? 'flex-1' : undefined}
      onClick={() => {
        setClosing(true)
      }}
    >
      {intl.formatMessage(ao.closeAgreedTitle)}
    </Button>
  )
  const toolbar = (
    <div
      role="toolbar"
      aria-label={intl.formatMessage(am.reportActions)}
      {...(phone ? { 'data-slot': 'decision-bar' } : {})}
      className={
        phone
          ? 'fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] print:hidden'
          : 'flex shrink-0 flex-wrap items-center gap-2 print:hidden'
      }
    >
      {phone && closable ? (
        <>
          {close}
          <ResponsiveMenu label={intl.formatMessage(am.reportMoreActions)} outline>
            <ResponsiveMenuItem
              onSelect={() => {
                window.open(pdf, '_blank', 'noopener')
              }}
            >
              {intl.formatMessage(am.reportPrint)}
            </ResponsiveMenuItem>
          </ResponsiveMenu>
        </>
      ) : (
        <>
          <Button
            variant="outline"
            size={phone ? 'room' : 'default'}
            className={phone ? 'flex-1' : undefined}
            render={<a href={pdf} target="_blank" rel="noopener" aria-describedby="report-print-hint" />}
          >
            {printLabel}
          </Button>
          {closable ? close : null}
        </>
      )}
    </div>
  )

  return (
    <article aria-labelledby="report-title" className={cn('flex flex-col gap-5', phone && 'pb-20')}>
      <div className="flex flex-col gap-2">
        <BackLink to={`/meetings/${meetingId}`} className="mb-0 w-fit print:hidden">
          {r.meetingLabel
            ? intl.formatMessage(am.reportBackTo, { meeting: r.meetingLabel })
            : intl.formatMessage(am.reportBack)}
        </BackLink>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
              <h1 id="report-title" className="text-xl font-semibold tracking-tight">
                {r.meetingLabel
                  ? intl.formatMessage(am.reportFor, { meeting: r.meetingLabel })
                  : intl.formatMessage(am.reportOfCommittee, { committee: r.committee })}
              </h1>
              {earlier ? (
                <Badge tone="warn" icon={null}>
                  {intl.formatMessage(am.reportRevisionOld, { n: r.revision })}
                </Badge>
              ) : (
                <Badge tone="neutral" icon={null}>
                  {intl.formatMessage(am.reportRevisionBadge, { n: r.revision })}
                </Badge>
              )}
            </div>
            <Meta parts={meta} />
          </div>
          {!phone ? toolbar : null}
        </div>
        <p id="report-print-hint" className="sr-only">
          {intl.formatMessage(am.reportPrintHint)}
        </p>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex max-w-[780px] min-w-0 flex-[999_1_520px] flex-col gap-4">
          <Banner
            report={r}
            earlier={earlier}
            latest={latest}
            closable={closable}
            closed={said.closed}
            built={built}
            onLatest={() => {
              onRevision(undefined)
            }}
          />
          <p
            ref={saidRef}
            tabIndex={-1}
            role="status"
            className={cn('text-sm font-medium whitespace-pre-line outline-none', !said.text && 'sr-only')}
          >
            {said.text}
          </p>
          {r.sections.filter(shown).map((s, i) => (
            <Section key={s.section} number={i + 1} section={s} more={s.section === 'OPEN' ? r.more : 0} />
          ))}
        </div>
        <aside
          aria-label={intl.formatMessage(am.reportAboutAside)}
          className="flex max-w-[360px] min-w-0 flex-[1_1_300px] flex-col gap-4 max-sm:max-w-none"
        >
          <About report={r} latest={latest} onRevision={onRevision} meetingDay={meetingDay} built={built} />
          <RagKey amberWorkingDays={r.key.amberWorkingDays} look="card" />
        </aside>
      </div>
      {phone ? toolbar : null}

      {closing ? (
        <CloseAgreedDialog
          report={r}
          onClose={() => {
            setClosing(false)
          }}
          onDone={(text, count) => {
            setClosing(false)
            setSaid((s) => ({ text, times: s.times + 1, closed: s.closed + count }))
            void report.refetch()
          }}
        />
      ) : null}
    </article>
  )
}

/** The line under the title; each part carries its dot in front, and the dot that starts a line is clipped. */
function Meta({ parts }: { parts: ReactNode[] }) {
  return (
    <p className="overflow-hidden text-[0.8125rem] text-muted-foreground">
      <span className="-ms-5 flex flex-wrap gap-y-1">
        {parts.map((part, i) => (
          <span key={i} className="flex min-w-0">
            <span aria-hidden="true" className="w-5 shrink-0 text-center before:content-['·']" />
            <span className="min-w-0">{part}</span>
          </span>
        ))}
      </span>
    </p>
  )
}

/**
 * Where the report stands: an earlier revision (with Read the latest); what the verifier closed at the meeting; the
 * actions proposed to close that are theirs to close; else that it was built when the agenda was published and does not
 * change.
 */
function Banner({
  report: r,
  earlier,
  latest,
  closable,
  closed,
  built,
  onLatest,
}: {
  report: ActionReportResponse
  earlier: boolean
  latest: number
  closable: boolean
  closed: number
  built: { date: string; time: string }
  onLatest: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const toClose = r.sections.find((s) => s.section === 'TO_CLOSE')?.rows.filter((row) => row.canClose).length ?? 0
  const s: { tone: StateTone; icon: LucideIcon; title: string; lines: string[] } = earlier
    ? {
        tone: 'warn',
        icon: History,
        title: intl.formatMessage(am.reportEarlierTitle, { n: r.revision }),
        lines: [intl.formatMessage(am.reportEarlierLine, { latest })],
      }
    : closed > 0 && !closable
      ? {
          tone: 'ok',
          icon: CircleCheck,
          title: intl.formatMessage(am.reportClosedTitle, { ...terms, count: closed }),
          lines: [intl.formatMessage(am.reportClosedLine)],
        }
      : closable
        ? {
            tone: 'warn',
            icon: Gavel,
            title: intl.formatMessage(am.reportToCloseTitle, { ...terms, count: toClose }),
            lines: [intl.formatMessage(am.reportToCloseLine, terms)],
          }
        : {
            tone: 'neutral',
            icon: Lock,
            title: intl.formatMessage(am.reportFixedTitle, built),
            lines: [
              [
                intl.formatMessage(am.reportFixedLine),
                r.previousMeetingLabel ? intl.formatMessage(am.reportSince, { meeting: r.previousMeetingLabel }) : '',
              ]
                .filter(Boolean)
                .join(' '),
            ],
          }
  return (
    <StateBanner
      label={intl.formatMessage(am.reportStands)}
      tone={s.tone}
      icon={s.icon}
      title={s.title}
      lines={s.lines}
      className="print:hidden"
      action={
        earlier ? (
          <Button variant="outline" size="sm" onClick={onLatest}>
            {intl.formatMessage(am.reportReadLatest)}
          </Button>
        ) : undefined
      }
    />
  )
}

/** A row of the card's facts: the label at the start, the value beside it (and a note under the value). */
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[108px_1fr] gap-2.5 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-[0.8125rem] text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col break-words">
        {children}
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </dd>
    </div>
  )
}

/** The meeting, the committee, the revision (the others as links), when it was built, since when, and held back. */
function About({
  report: r,
  latest,
  onRevision,
  meetingDay,
  built,
}: {
  report: ActionReportResponse
  latest: number
  onRevision: (revision: number | undefined) => void
  meetingDay: string | undefined
  built: { date: string; time: string }
}) {
  const intl = useIntl()
  const terms = useTerms()
  const others = [...r.revisions].filter((n) => n !== r.revision).sort((x, y) => y - x)
  return (
    <CardFrame id="report-about" title={intl.formatMessage(am.reportAbout)}>
      <dl className="flex flex-col divide-y divide-border/60 text-sm">
        {r.meetingLabel ? (
          <Row label={intl.formatMessage(am.aboutMeeting)} {...(meetingDay ? { hint: meetingDay } : {})}>
            <Link
              to="/meetings/$meetingId"
              params={{ meetingId: r.meetingId }}
              className="w-fit underline underline-offset-4 hover:decoration-2"
            >
              {r.meetingLabel}
            </Link>
          </Row>
        ) : null}
        <Row label={intl.formatMessage(am.aboutCommittee, terms)}>
          <Link
            to="/committees/$forumId"
            params={{ forumId: r.forumId }}
            className="w-fit underline underline-offset-4 hover:decoration-2"
          >
            {r.committee}
          </Link>
        </Row>
        <Row label={intl.formatMessage(am.aboutRevision)}>
          <span>
            {r.revision === latest
              ? intl.formatMessage(am.aboutRevisionLatest, { n: r.revision })
              : intl.formatNumber(r.revision)}
          </span>
          {others.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => {
                onRevision(n === latest ? undefined : n)
              }}
              className="inline-flex min-h-6 w-fit cursor-pointer items-center text-start text-[0.8125rem] underline underline-offset-4 hover:decoration-2"
            >
              {intl.formatMessage(n === latest ? am.reportRevisionLatest : am.reportRevisionN, { n })}
            </button>
          ))}
        </Row>
        <Row label={intl.formatMessage(am.aboutBuilt)} hint={intl.formatMessage(am.aboutBuiltHint)}>
          {intl.formatMessage(am.aboutBuiltValue, built)}
        </Row>
        {r.previousMeetingLabel ? (
          <Row label={intl.formatMessage(am.aboutSince)} hint={intl.formatMessage(am.aboutSinceHint)}>
            {intl.formatMessage(am.aboutSinceValue, { meeting: r.previousMeetingLabel })}
          </Row>
        ) : r.since ? null : (
          <Row label={intl.formatMessage(am.aboutSince)} hint={intl.formatMessage(am.aboutSinceStartHint)}>
            {intl.formatMessage(am.aboutSinceStart)}
          </Row>
        )}
        {r.heldBack ? (
          <Row label={intl.formatMessage(am.aboutHeldBack)} hint={intl.formatMessage(am.aboutHeldBackHint)}>
            {intl.formatMessage(am.aboutHeldBackValue, { count: r.heldBack })}
          </Row>
        ) : null}
      </dl>
    </CardFrame>
  )
}

function Section({
  number,
  section: s,
  more,
}: {
  number: number
  section: ActionReportSectionResponse & { section: Shown }
  more: number
}) {
  const intl = useIntl()
  const terms = useTerms()
  const lead = LEADS[s.section]
  return (
    <CardFrame
      id={`report-${s.section.toLowerCase()}`}
      title={intl.formatMessage(am.sectionNumbered, {
        number,
        heading: intl.formatMessage(HEADINGS[s.section], { ...terms, count: s.count }),
      })}
      {...(lead ? { sub: intl.formatMessage(lead, terms) } : {})}
      className="break-inside-avoid-page"
    >
      {s.section === 'CORRECTIONS' ? (
        s.corrections.length ? (
          <ul className="flex flex-col gap-1 text-sm">
            {s.corrections.map((c, i) => (
              <li key={i}>
                {c.approvedAt
                  ? intl.formatMessage(am.correctionApproved, {
                      label: c.label,
                      date: dayOf(intl, c.approvedAt, 'long'),
                    })
                  : c.label}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{intl.formatMessage(am.sectionEmpty)}</p>
        )
      ) : s.rows.length ? (
        <ul className="-my-1 flex flex-col divide-y divide-border/60">
          {s.rows.map((row) => (
            <li key={row.actionId}>
              <ReportRow row={row} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.sectionEmpty)}</p>
      )}
      {more > 0 ? <p className="text-sm">{intl.formatMessage(am.reportMore, { ...terms, count: more })}</p> : null}
    </CardFrame>
  )
}

/** "BRC A9/2026 Revise the liquidity contingency plan" with its colour in words, its facts, what was said last, its memos. */
function ReportRow({ row }: { row: ActionReportRowResponse }) {
  const intl = useIntl()
  const facts = [
    row.holder
      ? intl.formatMessage(am.rowOwnerHolder, { owner: row.owner, holder: row.holder })
      : intl.formatMessage(am.rowOwner, { owner: row.owner }),
    row.status === 'DONE_PENDING' && row.doneAt
      ? intl.formatMessage(am.rowDone, { date: dayOf(intl, row.doneAt) })
      : row.status === 'CLOSED' && row.closedAt
        ? intl.formatMessage(am.rowClosed, { date: dayOf(intl, row.closedAt) })
        : row.status === 'CANCELLED' && row.cancelKind
          ? intl.formatMessage(am.rowCancelled, { kind: cancelWord(intl, row.cancelKind) })
          : dueWords(intl, row),
    row.sourceLabel,
  ]
  return (
    <div className="flex flex-col gap-1 py-3">
      <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:justify-between sm:gap-3">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm font-medium">
          <span className="font-mono text-[0.8125rem] text-text-2">{row.reference}</span>
          <Link
            to="/actions/$actionId"
            params={{ actionId: row.actionId }}
            className="underline-offset-4 hover:underline"
          >
            {row.title}
          </Link>
        </p>
        <RagBadge rag={row.rag} className="shrink-0" />
      </div>
      <p className="text-[0.8125rem] text-muted-foreground">{facts.join(' · ')}</p>
      {row.status === 'CANCELLED' && row.cancelReason ? (
        <p dir="auto" className="text-sm">
          {intl.formatMessage(am.quoted, { text: row.cancelReason })}
        </p>
      ) : null}
      {row.latestUpdate ? (
        <p className="text-sm">
          {row.latestUpdateAt
            ? intl.formatMessage(am.rowLatest, {
                date: dayOf(intl, row.latestUpdateAt),
                // The person's words in their own direction inside the reader's sentence (E07 T12).
                text: <bdi>{row.latestUpdate}</bdi>,
              })
            : intl.formatMessage(am.rowLatestUndated, { text: <bdi>{row.latestUpdate}</bdi> })}
        </p>
      ) : null}
      {row.memos.length ? <RowMemos memos={row.memos} /> : null}
    </div>
  )
}

/**
 * The row's follow-up memos the reader may read, as they stand now (the server joins them at read time by the memo's own
 * rule; a memo the reader may not read is not there at all): each a link to the memo, with its state.
 */
function RowMemos({ memos }: { memos: ReportMemoResponse[] }) {
  const intl = useIntl()
  return (
    <ul aria-label={intl.formatMessage(am.rowMemos)} className="mt-0.5 flex flex-col gap-1">
      {memos.map((m) => {
        const known = m.status in statusLabels ? (m.status as MemoStatus) : undefined
        return (
          <li key={m.memoId} className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
            <FileText aria-hidden="true" className="size-4 shrink-0 text-text-2" />
            <Link
              to="/memos/$memoId"
              params={{ memoId: m.memoId }}
              className="underline underline-offset-4 hover:decoration-2"
            >
              {m.reference
                ? intl.formatMessage(am.memoLine, {
                    reference: <span className="font-mono">{m.reference}</span>,
                    subject: m.subject,
                  })
                : m.subject}
            </Link>
            {known ? (
              <Badge tone={statusTone[known]} icon={statusIcon[known]}>
                {intl.formatMessage(statusLabels[known])}
              </Badge>
            ) : (
              <span className="text-muted-foreground">{m.status}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
