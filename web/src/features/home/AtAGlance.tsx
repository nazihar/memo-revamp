import { useQuery } from '@tanstack/react-query'
import { Link, type LinkProps } from '@tanstack/react-router'
import { ChevronRight, CircleAlert, Undo2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { approvalsDashboardOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ApprovalsDashboard, InboxSummary } from '@/api/generated/types.gen'
import { Skeleton } from '@/components/ui/skeleton'
import { inboxSearch } from '@/features/inbox/inbox-params'
import { useInboxSummary } from '@/features/inbox/summary'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { hm, hmv } from './home-messages'
import { CardError } from './HomeSection'
import { returnedQuery } from './mine'

/** The age buckets of `pendingByAge`, oldest first, with the word the age line selects. */
const AGES = [
  { key: '10+', word: 'b10' },
  { key: '6-10', word: 'b6' },
  { key: '3-5', word: 'b3' },
  { key: '0-2', word: 'b0' },
] as const

/** "Oldest: 6–10 working days": the oldest bucket with a task in it; none when nothing waits. */
function oldestLine(intl: IntlShape, dashboard: ApprovalsDashboard | undefined): string | undefined {
  const oldest = AGES.find((age) => (dashboard?.pendingByAge.find((b) => b.bucket === age.key)?.count ?? 0) > 0)
  return oldest ? intl.formatMessage(hmv.oldest, { bucket: oldest.word }) : undefined
}

type Tone = 'danger' | 'warn' | undefined

interface Tile {
  key: string
  label: string
  /** The phone's shorter label, when it has one. */
  short?: string
  count: number
  sub: string
  tone: Tone
  link: LinkProps
}

/**
 * "At a glance" (design §3.2; the Home and HomePhone boards): four tiles, each a link named by its sentence ("Waiting
 * for you: 8. Oldest: 6–10 working days"), from `GET /inbox/summary`, the read the sidebar's Inbox badge shares:
 * - Waiting for you → My tasks, with the oldest age from `GET /dashboards/approvals?scope=me` (left out until it comes,
 *   and when it fails);
 * - Overdue → My tasks' overdue, red when above 0;
 * - Your memos in review → Ongoing, narrowed to the memos you wrote and in review;
 * - Returned to you → the memo when there is one, else Waiting for you's "Change and resubmit"; amber when above 0.
 *
 * In a row on wider screens, the sentence under each figure; on phones a 2 × 2 grid with the age line under it.
 */
export function AtAGlance() {
  const intl = useIntl()
  const phone = usePhone()
  const summary = useInboxSummary()
  const ages = useQuery({ ...approvalsDashboardOptions({ query: { scope: 'me' } }), retry: false })
  const returned = useQuery({ ...returnedQuery, enabled: summary.data?.returned === 1 })
  const label = intl.formatMessage(hm.glance)

  if (summary.isPending) {
    return (
      <div className={phone ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))] gap-3'}>
        <span className="sr-only">{intl.formatMessage(hm.loading)}</span>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className={phone ? 'h-19 rounded-[10px]' : 'h-24.5 rounded-[10px]'} />
        ))}
      </div>
    )
  }
  if (summary.isError) {
    return (
      <CardError
        title={intl.formatMessage(hm.glanceFailed)}
        error={summary.error}
        onRetry={() => void summary.refetch()}
      />
    )
  }

  const oldest = ages.isSuccess ? oldestLine(intl, ages.data) : undefined
  const onlyReturned = summary.data.returned === 1 ? returned.data?.items[0] : undefined
  const tiles = tilesOf(intl, summary.data, oldest, onlyReturned?.id)

  return (
    <div className="flex flex-col gap-1.5">
      <nav
        aria-label={label}
        className={phone ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))] gap-3'}
      >
        {tiles.map((tile) => (
          <TileLink key={tile.key} tile={tile} phone={phone} />
        ))}
      </nav>
      {phone && oldest ? <p className="text-xs text-muted-foreground">{oldest}</p> : null}
    </div>
  )
}

function tilesOf(
  intl: IntlShape,
  s: InboxSummary,
  oldest: string | undefined,
  returnedMemo: string | undefined,
): Tile[] {
  return [
    {
      key: 'waiting',
      label: intl.formatMessage(hm.tileWaiting),
      count: s.tasks,
      sub: oldest ?? intl.formatMessage(hm.openInbox),
      tone: undefined,
      link: { to: '/inbox' },
    },
    {
      key: 'overdue',
      label: intl.formatMessage(hm.tileOverdue),
      count: s.overdue,
      sub: intl.formatMessage(hmv.overdueSub, { count: s.overdue }),
      tone: s.overdue > 0 ? 'danger' : undefined,
      link: { to: '/inbox', search: { due: 'overdue' } },
    },
    {
      key: 'inReview',
      label: intl.formatMessage(hm.tileInReview),
      short: intl.formatMessage(hm.tileInReviewShort),
      count: s.inReview,
      sub: intl.formatMessage(hmv.inReviewSub, { count: s.inReview }),
      tone: undefined,
      link: { to: '/inbox', search: inboxSearch('progress', { part: 'wrote', status: 'review' }) },
    },
    {
      key: 'returned',
      label: intl.formatMessage(hm.tileReturned),
      count: s.returned,
      sub: intl.formatMessage(hmv.returnedSub, { count: s.returned }),
      tone: s.returned > 0 ? 'warn' : undefined,
      link: returnedMemo
        ? { to: '/memos/$memoId', params: { memoId: returnedMemo } }
        : { to: '/inbox', search: inboxSearch('tasks', { ask: 'resubmit' }) },
    },
  ]
}

const TONE_TEXT = { danger: 'text-status-danger-fg', warn: 'text-status-warn-fg' } as const

/** One tile: a link whose name is its sentence; the figure in the organisation's digits. */
function TileLink({ tile, phone }: { tile: Tile; phone: boolean }) {
  const intl = useIntl()
  const name = intl.formatMessage(hmv.tileName, { label: tile.label, count: tile.count, sub: tile.sub })
  const Icon = tile.tone === 'danger' ? CircleAlert : tile.tone === 'warn' ? Undo2 : undefined
  const figure: ReactNode = intl.formatNumber(tile.count)
  return (
    <Link
      {...tile.link}
      aria-label={name}
      className={cn(
        'flex flex-col rounded-[10px] border bg-card text-card-foreground hover:bg-accent',
        phone ? 'min-h-19 gap-0.5 p-3' : 'gap-1 px-4 py-3.5',
      )}
    >
      {phone ? (
        <>
          <span className="text-xs text-muted-foreground">{tile.short ?? tile.label}</span>
          <span className={cn('text-2xl leading-7.5 font-semibold tabular-nums', tile.tone && TONE_TEXT[tile.tone])}>
            {figure}
          </span>
        </>
      ) : (
        <>
          <span className="flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
            {Icon ? (
              <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', tile.tone && TONE_TEXT[tile.tone])} />
            ) : null}
            {tile.label}
          </span>
          <span className="text-[1.75rem] leading-8.5 font-semibold tabular-nums">{figure}</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            {tile.sub}
            <ChevronRight aria-hidden="true" className="size-3 shrink-0 rtl:rotate-180" />
          </span>
        </>
      )}
    </Link>
  )
}
