import { Link } from '@tanstack/react-router'
import { Gavel, LockKeyhole, SearchX } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type { DecisionRowView } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn, type ShowMoreState } from '@/components/page/DataTable'
import { EmptyState, ErrorState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { TermValues } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { drm } from './messages'
import type { searchRefusal } from './register-problems'
import { dayWords, exceptionWords, meetingWords, outcomeTone, outcomeWords, rowFocusId, rowStateWords } from './words'
import { textLink, titleLink } from '@/components/ui/link-styles'

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
/** A meeting beside a decision: a secondary link, underlined (the title is a `titleLink`, underlined on hover). */
const LINK = cn(textLink, FOCUS)
/** A memo number under the title, or the meeting on a phone card: muted, underlined, at least 24 px high (WCAG 2.5.8). */
const SMALL_LINK =
  'inline-flex min-h-6 items-center underline underline-offset-3 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const MUTED = 'text-xs text-muted-foreground'

type Column = DataTableColumn<DecisionRowView>

/**
 * The register's decisions (flow AS; 2026-12-17, the Decisions board): a table of the decision (its title, opening the
 * resolution or the meeting, with the memo number and the committee under it), the outcome as a badge with its
 * exceptions, the resolution number with where it stands, and the meeting and item with the date. Phones show a card
 * per decision. A restricted line says why, with the number and the meeting: never a title, an outcome or a memo
 * (design §1.3). Under the table, how many are shown of how many, and Show more. The decision register's page and a
 * committee's Decisions tab both show it; the tab leaves out the committee and says so in its empty state.
 */
export function RegisterResults({
  rows,
  total,
  capped = false,
  pending,
  stale,
  refusal,
  error,
  filtered,
  today,
  terms,
  onRetry,
  onSearchAgain,
  onClear,
  onOpen,
  more,
  emptyAll,
  committee = true,
}: {
  rows: DecisionRowView[]
  /** The server's count of what the search finds (once its first page is in). */
  total?: number | undefined
  /** More than [total] match: the server stopped counting. */
  capped?: boolean | undefined
  pending: boolean
  stale: boolean
  refusal?: ReturnType<typeof searchRefusal>['kind']
  /** The failed read, for the reference its error state shows. */
  error?: unknown
  filtered: boolean
  today: string
  terms: TermValues
  onRetry: () => void
  onSearchAgain: () => void
  /** Clear filters, from the empty state of a search that found nothing. */
  onClear: () => void
  onOpen: (row: DecisionRowView) => void
  more?: ShowMoreState | undefined
  /** Said when nothing has been decided at all (default: across the reader's committees). */
  emptyAll?: string
  /** Each decision names its committee (not on a committee's own tab). */
  committee?: boolean
}) {
  const intl = useIntl()
  const phone = usePhone()
  const problem =
    refusal === 'rateLimited' ? (
      <ErrorState title={intl.formatMessage(drm.rateLimited)} error={error} onRetry={onRetry} />
    ) : refusal === 'timeout' ? (
      <ErrorState title={intl.formatMessage(drm.timeout)} error={error} />
    ) : refusal === 'cursor' ? (
      <div role="alert" className="flex flex-col items-center gap-2 py-6 text-center">
        <p className="font-medium">{intl.formatMessage(drm.cursorInvalid)}</p>
        <Button variant="outline" onClick={onSearchAgain}>
          {intl.formatMessage(drm.searchAgain)}
        </Button>
      </div>
    ) : refusal === 'other' || refusal === 'noScope' ? (
      <ErrorState error={error} onRetry={onRetry} />
    ) : null
  // A refused first page has nothing to show; a refused next page keeps the rows already shown.
  if (problem && rows.length === 0) return problem
  if (refusal === 'invalid') return null

  const parts: Parts = { intl, today, onOpen }
  const columns = phone ? phoneColumns(parts, committee) : tableColumns(parts, committee)
  const note =
    total === undefined || rows.length === 0
      ? undefined
      : intl.formatMessage(capped ? drm.shownOfCapped : drm.shownOf, { shown: rows.length, total })

  return (
    <>
      <div aria-busy={stale || undefined} className={stale ? 'opacity-60' : undefined}>
        <DataTable
          caption={intl.formatMessage(drm.results)}
          columns={columns}
          rows={rows}
          getRowId={(row) => row.decisionId}
          state={pending ? 'loading' : 'ready'}
          {...(more ? { more } : {})}
          {...(note ? { note } : {})}
          empty={
            filtered ? (
              <EmptyState
                icon={SearchX}
                title={intl.formatMessage(drm.empty)}
                description={intl.formatMessage(drm.emptyHint)}
                onClearFilters={onClear}
              />
            ) : (
              <EmptyState icon={Gavel} title={emptyAll ?? intl.formatMessage(drm.emptyAll, terms)} />
            )
          }
        />
      </div>
      {problem}
    </>
  )
}

interface Parts {
  intl: IntlShape
  today: string
  onOpen: (row: DecisionRowView) => void
}

/** Desktop: Decision, Outcome, Resolution, Meeting. */
function tableColumns(parts: Parts, committee: boolean): Column[] {
  const { intl } = parts
  return [
    {
      id: 'decision',
      grow: true,
      header: intl.formatMessage(drm.colDecision),
      cell: ({ row }) => <DecisionCell parts={parts} row={row.original} committee={committee} />,
    },
    {
      id: 'outcome',
      header: intl.formatMessage(drm.outcome),
      cell: ({ row }) => outcomeCell(parts, row.original),
    },
    {
      id: 'resolution',
      header: intl.formatMessage(drm.colResolution),
      cell: ({ row }) => resolutionCell(parts, row.original),
    },
    {
      id: 'meeting',
      header: intl.formatMessage(drm.colMeeting),
      cell: ({ row }) => (
        <span className="flex w-40 flex-col gap-0.5">
          {meetingLink(parts, row.original, cn(LINK, 'text-meta whitespace-nowrap'))}
          <span className={MUTED}>{dayWords(intl, row.original.meetingDate)}</span>
        </span>
      ),
    },
  ]
}

/**
 * Phones: a card per decision. The title; the memo (or why it is restricted) and the committee; the outcome and the
 * number; the exceptions; the meeting and the date.
 */
function phoneColumns(parts: Parts, committee: boolean): Column[] {
  const { intl, today } = parts
  const columns: (Column | false)[] = [
    {
      id: 'decision',
      phone: 'title',
      header: intl.formatMessage(drm.colDecision),
      cell: ({ row }) => title(parts, row.original),
    },
    { id: 'memo', phone: 'meta', header: '', cell: ({ row }) => memoOrReason(parts, row.original) },
    committee && { id: 'committee', phone: 'meta', header: '', cell: ({ row }) => row.original.forumName },
    { id: 'outcome', phone: { line: 1 }, header: '', cell: ({ row }) => outcomeLine(parts, row.original) },
    {
      id: 'exceptions',
      phone: { line: 2 },
      header: '',
      cell: ({ row }) =>
        [
          ...(row.original.voteMode === 'ELECTRONIC' ? [intl.formatMessage(drm.byVote)] : []),
          ...exceptionWords(intl, row.original, today),
        ].join(' · '),
    },
    { id: 'meeting', phone: { line: 3 }, header: '', cell: ({ row }) => meetingLink(parts, row.original, SMALL_LINK) },
    { id: 'date', phone: { line: 3 }, header: '', cell: ({ row }) => dayWords(intl, row.original.meetingDate) },
  ]
  return columns.filter((c): c is Column => c !== false)
}

/** A decision's title: its own, or its item's ("Item 5"). */
function titleWords(intl: IntlShape, row: DecisionRowView): string {
  return (
    row.title ??
    (row.itemNumber
      ? intl.formatMessage(drm.untitled, { item: row.itemNumber })
      : intl.formatMessage(drm.untitledNoItem))
  )
}

/**
 * The decision's title, opening its resolution (or the meeting, for a decision without a number); a restricted line's
 * "Restricted item" with a lock, which takes focus when the reader comes back to it.
 */
function title({ intl, onOpen }: Parts, row: DecisionRowView): ReactNode {
  if (row.level === 'LINE') {
    return (
      <span
        id={rowFocusId(row)}
        tabIndex={-1}
        className="inline-flex items-center gap-1.5 font-medium text-text-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <LockKeyhole aria-hidden="true" className="size-3.5 shrink-0" />
        {intl.formatMessage(drm.restricted)}
      </span>
    )
  }
  const open = () => {
    onOpen(row)
  }
  return row.resolutionId ? (
    <Link
      id={rowFocusId(row)}
      to="/resolutions/$resolutionId"
      params={{ resolutionId: row.resolutionId }}
      className={cn(titleLink, FOCUS)}
      onClick={open}
    >
      {titleWords(intl, row)}
    </Link>
  ) : (
    <Link
      id={rowFocusId(row)}
      to="/meetings/$meetingId"
      params={{ meetingId: row.meetingId }}
      className={cn(titleLink, FOCUS)}
      onClick={open}
    >
      {titleWords(intl, row)}
    </Link>
  )
}

/** The memo's number (linked to the memo) under the title, or why a restricted line is restricted. */
function memoOrReason({ intl, onOpen }: Parts, row: DecisionRowView): ReactNode {
  if (row.level === 'LINE') {
    return intl.formatMessage(row.reason === 'RECUSED' ? drm.reasonRecused : drm.reasonRestricted)
  }
  if (!row.memoId) return null
  return (
    <Link
      to="/memos/$memoId"
      params={{ memoId: row.memoId }}
      className={cn(SMALL_LINK, row.memoNumber && 'font-mono')}
      onClick={() => {
        onOpen(row)
      }}
    >
      {row.memoNumber ?? intl.formatMessage(drm.memoLinkNoNumber)}
    </Link>
  )
}

/** Desktop: the title, and the memo and the committee under it ("CR/2026/0142 · Management Credit Committee"). */
function DecisionCell({ parts, row, committee }: { parts: Parts; row: DecisionRowView; committee: boolean }) {
  const memo = memoOrReason(parts, row)
  const under = [
    memo ? <span key="memo">{memo}</span> : null,
    committee ? <span key="committee">{row.forumName}</span> : null,
  ].filter(Boolean)
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="min-w-0 break-words">{title(parts, row)}</span>
      {under.length > 0 ? (
        <span
          className={cn(
            MUTED,
            "flex flex-wrap gap-x-1 [&>:not(:first-child)]:before:me-1 [&>:not(:first-child)]:before:content-['·']",
          )}
        >
          {under}
        </span>
      ) : null}
    </span>
  )
}

/** The outcome in its tone, without an icon (the words say it). */
function outcomeBadge(intl: IntlShape, row: DecisionRowView): ReactNode {
  const words = row.outcomeLabel ?? (row.outcomeKind ? outcomeWords(intl, row.outcomeKind) : undefined)
  if (!words) return null
  return <Badge tone={outcomeTone(row.outcomeKind)}>{words}</Badge>
}

function outcomeCell({ intl, today }: Parts, row: DecisionRowView): ReactNode {
  if (row.level === 'LINE') {
    return <span className={cn(MUTED, 'block w-52')}>{intl.formatMessage(drm.outcomeHidden)}</span>
  }
  const exceptions = exceptionWords(intl, row, today)
  if (row.voteMode === 'ELECTRONIC') exceptions.unshift(intl.formatMessage(drm.byVote))
  return (
    <span className="flex w-52 flex-col items-start gap-1">
      {outcomeBadge(intl, row)}
      {exceptions.length > 0 ? <span className={MUTED}>{exceptions.join(' · ')}</span> : null}
    </span>
  )
}

/** The resolution's number, or "No number". */
function number(intl: IntlShape, row: DecisionRowView): ReactNode {
  return row.resolutionNumber ? (
    <span className="font-mono text-meta text-foreground">{row.resolutionNumber}</span>
  ) : (
    <span className="text-meta text-muted-foreground">{intl.formatMessage(drm.noNumber)}</span>
  )
}

const voided = (row: DecisionRowView) => Boolean(row.resolutionNumber) && row.resolutionState === 'VOID'

function voidBadge(intl: IntlShape): ReactNode {
  return <Badge tone="danger">{intl.formatMessage(drm.stateVOID)}</Badge>
}

/** The number, and a void number's red badge or where the decision stands ("In force · Sent to the memo"). */
function resolutionCell({ intl }: Parts, row: DecisionRowView): ReactNode {
  const stands = [row.resolutionNumber ? intl.formatMessage(drm.inForce) : null, rowStateWords(intl, row)]
  return (
    <span className="flex w-48 flex-col items-start gap-0.5">
      {number(intl, row)}
      {voided(row) ? voidBadge(intl) : <span className={MUTED}>{stands.filter(Boolean).join(' · ')}</span>}
    </span>
  )
}

/** A phone card's line of the outcome, the number and a void number's badge. */
function outcomeLine({ intl }: Parts, row: DecisionRowView): ReactNode {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {row.level === 'LINE' ? null : outcomeBadge(intl, row)}
      {number(intl, row)}
      {voided(row) ? voidBadge(intl) : null}
    </span>
  )
}

/** The meeting and the item ("MCC 12/2026, item 5"), opening the meeting. */
function meetingLink({ intl, onOpen }: Parts, row: DecisionRowView, className: string): ReactNode {
  return (
    <Link
      to="/meetings/$meetingId"
      params={{ meetingId: row.meetingId }}
      className={className}
      onClick={() => {
        onOpen(row)
      }}
    >
      {meetingWords(intl, row)}
    </Link>
  )
}
