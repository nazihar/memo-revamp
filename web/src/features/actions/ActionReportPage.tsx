import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Printer } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { getActionReportOptions } from '@/api/generated/@tanstack/react-query.gen'
import type {
  ActionReportRowResponse,
  ActionReportSectionResponse,
  ReportMemoResponse,
} from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { statusLabels } from '@/features/memo/memo-messages'
import { useTerms } from '@/features/terms/terms'
import { am } from './messages'
import { CloseAgreed } from './officer/CloseAgreed'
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

const shown = (s: ActionReportSectionResponse): s is ActionReportSectionResponse & { section: Shown } =>
  s.section in HEADINGS

/**
 * `/meetings/{id}/action-report`, the action taken report (flow AO, design §1.12): fixed when the agenda was published,
 * the sections that need the meeting first (proposed to close, overdue), then open, closed and cancelled since the last
 * meeting and corrections to earlier minutes; each reader's rows and counts by the one rule. "Print" opens the reader's
 * rows as a PDF (built on demand by the server). An earlier revision's report can be chosen; it never changed. At the
 * meeting, its officers close the actions the committee agreed (E07 T10, flow AM2).
 *
 * Laid out as the ActionReport board (redesign E09 T10, design §4.6): "Back to the meeting" above the title (the
 * frame's place for a way back), the built-on line, the revision, numbered sections whose rows say their colour in
 * words, the latest update and follow-up memos, Close what the committee agreed, the held-back line and the key.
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
  const terms = useTerms()
  const revisionId = useId()
  const report = useQuery(getActionReportOptions({ path: { meetingId }, ...(revision ? { query: { revision } } : {}) }))
  if (report.isPending) return <LoadingState />
  const back = (
    <BackLink to={`/meetings/${meetingId}`} className="self-start print:hidden">
      {intl.formatMessage(am.reportBack)}
    </BackLink>
  )
  if (report.isError) {
    return (
      <>
        {back}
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
  const latest = Math.max(...r.revisions, r.revision)
  const pdf = `/api/v1/meetings/${meetingId}/action-report/pdf${revision ? `?revision=${String(revision)}` : ''}`
  return (
    <article aria-labelledby="report-title" className="flex max-w-245 flex-col gap-4">
      <header className="flex flex-col gap-1">
        {back}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 id="report-title" className="min-w-0 flex-[1_1_420px] text-lg font-semibold tracking-tight sm:text-xl">
            {r.meetingLabel
              ? intl.formatMessage(am.reportOf, { committee: r.committee, meeting: r.meetingLabel })
              : intl.formatMessage(am.reportOfCommittee, { committee: r.committee })}
          </h1>
          <Button
            variant="outline"
            className="print:hidden"
            render={<a href={pdf} target="_blank" rel="noopener" aria-describedby="report-print-hint" />}
          >
            <Printer aria-hidden="true" />
            {intl.formatMessage(am.reportPrint)}
          </Button>
        </div>
        <p id="report-print-hint" className="sr-only">
          {intl.formatMessage(am.reportPrintHint)}
        </p>
        <p className="mt-3 text-[0.9375rem] sm:text-base">
          {intl.formatMessage(am.reportBuilt, {
            date: intl.formatDate(r.builtAt, { dateStyle: 'long' }),
            time: intl.formatTime(r.builtAt, { timeStyle: 'short' }),
          })}
        </p>
        <p className="text-sm text-muted-foreground empty:hidden">
          {r.previousMeetingLabel
            ? intl.formatMessage(am.reportSince, { meeting: r.previousMeetingLabel })
            : r.since
              ? null
              : intl.formatMessage(am.reportSinceStart)}
        </p>
        {r.revisions.length > 1 ? (
          <div className="mt-3 flex flex-col gap-1.5 sm:w-60 print:hidden">
            <label htmlFor={revisionId} className="text-[0.8125rem] font-medium">
              {intl.formatMessage(am.reportRevision)}
            </label>
            {/* The agenda's revisions, a growing list: a Combobox (redesign E02 T6c, design §5). */}
            <ComboboxSelect
              id={revisionId}
              value={String(r.revision)}
              onValueChange={(next) => {
                if (next === null) return
                const n = Number(next)
                onRevision(n === latest ? undefined : n)
              }}
              options={[...r.revisions]
                .sort((x, y) => y - x)
                .map((n) => ({
                  value: String(n),
                  label: intl.formatMessage(n === latest ? am.reportRevisionLatest : am.reportRevisionN, { n }),
                }))}
              searchLabel={intl.formatMessage(am.reportRevisionSearch)}
              emptyText={intl.formatMessage(am.reportRevisionNone)}
            />
          </div>
        ) : null}
      </header>

      {r.sections.filter(shown).map((s, i) => (
        <Section key={s.section} number={i + 1} section={s} />
      ))}

      {revision ? null : <CloseAgreed report={r} />}

      {r.more > 0 ? <p>{intl.formatMessage(am.reportMore, { ...terms, count: r.more })}</p> : null}
      {r.heldBack ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {intl.formatMessage(am.reportHeldBack, { count: r.heldBack })}
        </p>
      ) : null}

      <RagKey amberWorkingDays={r.key.amberWorkingDays} look="section" />
    </article>
  )
}

function Section({
  number,
  section: s,
}: {
  number: number
  section: ActionReportSectionResponse & { section: Shown }
}) {
  const intl = useIntl()
  const terms = useTerms()
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col break-inside-avoid-page">
      <h2 id={headingId} className="mb-1 text-base font-semibold">
        {intl.formatMessage(am.sectionNumbered, {
          number,
          heading: intl.formatMessage(HEADINGS[s.section], { ...terms, count: s.count }),
        })}
      </h2>
      {s.section === 'CORRECTIONS' ? (
        s.corrections.length ? (
          <ul className="flex flex-col gap-1 text-[0.9375rem]">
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
        <ul className="flex flex-col">
          {s.rows.map((row) => (
            <li key={row.actionId} className="border-t border-hover">
              <Row row={row} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.sectionEmpty)}</p>
      )}
    </section>
  )
}

/** "BRC A9/2026  Revise the liquidity contingency plan  Head of Treasury  ◐ Done 2 Dec", and what was said last. */
function Row({ row }: { row: ActionReportRowResponse }) {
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
      <div className="flex flex-col items-start gap-1 sm:flex-row sm:justify-between sm:gap-3">
        <p className="text-[0.9375rem]">
          <Link
            to="/actions/$actionId"
            params={{ actionId: row.actionId }}
            className="me-1.5 font-semibold tabular-nums underline-offset-4 hover:underline"
          >
            {row.reference}
          </Link>
          {row.title}
        </p>
        <RagBadge rag={row.rag} className="shrink-0" />
      </div>
      <p className="text-[0.8125rem] text-muted-foreground">{facts.join(' · ')}</p>
      {row.status === 'CANCELLED' && row.cancelReason ? (
        <p dir="auto" className="text-[0.8125rem]">
          {intl.formatMessage(am.quoted, { text: row.cancelReason })}
        </p>
      ) : null}
      {row.latestUpdate ? (
        <p className="text-[0.8125rem]">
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
 * rule; a memo the reader may not read is not there at all). Each opens the memo.
 */
function RowMemos({ memos }: { memos: ReportMemoResponse[] }) {
  const intl = useIntl()
  const labelId = useId()
  return (
    <div className="flex flex-col gap-0.5">
      <p id={labelId} className="text-xs text-muted-foreground">
        {intl.formatMessage(am.rowMemos)}
      </p>
      <ul aria-labelledby={labelId} className="flex flex-col gap-0.5 text-sm">
        {memos.map((m) => {
          const status = m.status in statusLabels ? intl.formatMessage(statusLabels[m.status as MemoStatus]) : m.status
          const words = m.reference
            ? intl.formatMessage(am.rowMemo, { reference: m.reference, subject: m.subject, status })
            : intl.formatMessage(am.rowMemoUnnumbered, { subject: m.subject, status })
          return (
            <li key={m.memoId}>
              <Link
                to="/memos/$memoId"
                params={{ memoId: m.memoId }}
                className="inline-flex items-center underline-offset-4 hover:underline"
              >
                {words}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
