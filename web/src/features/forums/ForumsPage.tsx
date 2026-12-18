import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getForumPolicyOptions,
  listForumsOptions,
  listMyForumsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { ForumResponse, MeetingSummaryResponse, MyForumResponse } from '@/api/generated/types.gen'
import type { RowData } from '@tanstack/react-table'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { ListFilters } from '@/features/inbox/ListFilters'
import { mmv } from '@/features/meetings/messages'
import { upcoming, useMyMeetings } from '@/features/meetings/mine'
import { cityOf, whenIn } from '@/features/meetings/time'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { NewForumDialog } from './ForumDialogs'
import { FORUMS_TABS, type ForumsTab } from './forums-tabs'
import { fm, fml, fmt, fmv } from './messages'
import { formatDay } from './shared'

/** A membership with what the other lists know of its committee. */
interface MineRow {
  m: MyForumResponse
  forum: ForumResponse | undefined
  next: MeetingSummaryResponse | undefined
}

type ListState = 'loading' | 'error' | 'ready'

interface ListProps {
  state: ListState
  error: unknown
  onRetry: () => void
}

const TAB_LABEL = { mine: fm.tabMine, all: fm.tabAll, former: fm.tabFormer } as const
const LEAD = { mine: fmt.leadMine, all: fmt.leadAll, former: fmt.leadFormer } as const
/** How each list is in order, as its line says. */
const ORDER = { mine: 'next', all: 'name', former: 'ended' } as const

/** The committee's name, always underlined, as on the other lists. */
const ROW_LINK =
  'font-medium text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground'
/** The next meeting's date. */
const DATE_LINK = 'text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground'

/** Whether every word typed is in the committee's name or its code (case aside). */
function matches(name: string, code: string, words: readonly string[]): boolean {
  const text = `${name} ${code}`.toLocaleLowerCase()
  return words.every((w) => text.includes(w))
}

/** The day a former seat ended, for "the latest ended first". */
const endedOn = (m: MyForumResponse) => m.endedOn ?? m.termEndsOn ?? ''

/**
 * `/committees` (flow K1, ADR-0056; 2026-12-15, the Committees board): one page with three views, segmented tabs like
 * the Inbox's. Mine (the default) is each committee the user sits on or is about to join, with their role, term, the
 * chair and the next meeting. All is the whole directory with the term warnings, only for people who see every
 * committee (`forums.manage` or `forum.read`): everyone else sees only their own, so All would repeat Mine. Former is
 * offered when the user used to sit on one, with only their own membership. `/me/committees` opens Mine. The tabs show
 * only when there is more than one. Administrators start new committees here (a side sheet). Over each list (2026-12-17)
 * a words field finds a committee by its name or code, and a line says how many there are and their order.
 */
export function ForumsPage({ tab, onTab }: { tab: ForumsTab; onTab: (next: ForumsTab) => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const access = useMyAccess()
  const mine = useQuery(listMyForumsOptions())
  const forums = useQuery(listForumsOptions())
  const meetings = useMyMeetings()
  const phone = usePhone()
  const [adding, setAdding] = useState(false)

  const seesAll = holds(access.data, PERMISSION.forumsManage) || holds(access.data, PERMISSION.forumRead)
  const memberships = mine.data ?? []
  const current = memberships.filter((m) => m.state === 'IN_OFFICE' || m.state === 'UPCOMING')
  const former = memberships.filter((m) => m.state === 'ENDED' || m.state === 'TERM_ENDED')
  // A tab opened by its address stays offered, so its panel keeps a name.
  const tabs = FORUMS_TABS.filter((t) => t === 'mine' || t === tab || (t === 'all' ? seesAll : former.length > 0))
  const counts: Record<ForumsTab, number | undefined> = {
    mine: mine.data ? current.length : undefined,
    all: forums.data?.length,
    former: mine.data ? former.length : undefined,
  }
  const label = (t: ForumsTab) => intl.formatMessage(TAB_LABEL[t])

  const coming = upcoming((meetings.data ?? []).filter((m) => m.status !== 'DRAFT'))
  const rowOf = (m: MyForumResponse): MineRow => ({
    m,
    forum: forums.data?.find((f) => f.id === m.forumId),
    next: m.state === 'IN_OFFICE' || m.state === 'UPCOMING' ? coming.find((x) => x.forumId === m.forumId) : undefined,
  })
  // In office first, the soonest next meeting first (then by name); seats still to start after them.
  const mineRows = current.map(rowOf).sort((a, b) => {
    if (a.m.state !== b.m.state) return a.m.state === 'IN_OFFICE' ? -1 : 1
    if (a.m.state === 'UPCOMING') return a.m.startsOn.localeCompare(b.m.startsOn) || a.m.name.localeCompare(b.m.name)
    const at = (r: MineRow) => r.next?.startsAt ?? '￿'
    return at(a).localeCompare(at(b)) || a.m.name.localeCompare(b.m.name)
  })
  // Former: the latest ended first; All: by name.
  const formerRows = former
    .map(rowOf)
    .sort((a, b) => endedOn(b.m).localeCompare(endedOn(a.m)) || a.m.name.localeCompare(b.m.name))
  const allRows = [...(forums.data ?? [])].sort((a, b) => a.name.localeCompare(b.name))
  const stateOf = (q: { isPending: boolean; isError: boolean }): ListState =>
    q.isPending ? 'loading' : q.isError ? 'error' : 'ready'

  // The words field finds a committee by its name or code, in whichever list is open.
  const [find, setFind] = useState('')
  const words = find.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const mineShown = mineRows.filter((r) => matches(r.m.name, r.m.code, words))
  const allShown = allRows.filter((f) => matches(f.name, f.code, words))
  const formerShown = formerRows.filter((r) => matches(r.m.name, r.m.code, words))
  const listState = stateOf(tab === 'all' ? forums : mine)
  const total = tab === 'mine' ? mineRows.length : tab === 'all' ? allRows.length : formerRows.length
  const shown = tab === 'mine' ? mineShown.length : tab === 'all' ? allShown.length : formerShown.length
  const noMatch = words.length ? (
    <EmptyState
      title={intl.formatMessage(fml.noMatch, { ...terms, q: find.trim() })}
      action={
        <Button
          variant="outline"
          onClick={() => {
            setFind('')
          }}
        >
          {intl.formatMessage(fm.clearWords)}
        </Button>
      }
    />
  ) : undefined

  return (
    <section aria-labelledby="forums-title">
      <PageHeader
        title={<span id="forums-title">{intl.formatMessage(fmt.title, terms)}</span>}
        description={intl.formatMessage(LEAD[tab], terms)}
        actions={
          holds(access.data, PERMISSION.forumsManage) ? (
            <Button
              onClick={() => {
                setAdding(true)
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(fmt.add, terms)}
            </Button>
          ) : undefined
        }
      />
      {/* Each tab is an address, as on the Inbox: the arrow keys move and Enter or Space opens. */}
      <Tabs
        value={tab}
        onValueChange={(next: ForumsTab) => {
          onTab(next)
        }}
        className="gap-4"
      >
        {tabs.length > 1 ? (
          <TabsList
            look={phone ? 'pills' : 'segmented'}
            aria-label={intl.formatMessage(fmt.title, terms)}
            activateOnFocus={false}
          >
            {tabs.map((t) => {
              const count = counts[t]
              return (
                <TabsTrigger
                  key={t}
                  value={t}
                  aria-label={count ? intl.formatMessage(fmv.tabCount, { tab: label(t), count }) : undefined}
                >
                  {label(t)}
                  {count ? (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-chip px-[5px] text-[11px] font-medium text-text-2 tabular-nums"
                    >
                      {intl.formatNumber(count)}
                    </span>
                  ) : null}
                </TabsTrigger>
              )
            })}
          </TabsList>
        ) : null}
        <TabsContent value={tab} aria-label={tabs.length > 1 ? undefined : label(tab)} className="flex flex-col gap-4">
          {listState === 'ready' && total > 0 ? (
            <>
              <ListFilters
                label={intl.formatMessage(fmt.search, terms)}
                words={find}
                wordsLabel={intl.formatMessage(fm.wordsLabel)}
                placeholder={intl.formatMessage(fm.wordsLabel)}
                onWords={setFind}
                filters={[]}
                showLabel=""
                onClear={() => {
                  setFind('')
                }}
              />
              <p aria-live="polite" className="text-[0.8125rem] text-muted-foreground">
                {words.length
                  ? intl.formatMessage(fml.matchLine, { shown, count: total })
                  : intl.formatMessage(fml.listLine, {
                      forum: terms.forum ?? '',
                      forums: terms.forums ?? '',
                      count: total,
                      order: ORDER[tab],
                    })}
              </p>
            </>
          ) : null}
          {tab === 'mine' ? (
            <MineTable
              rows={mineShown}
              state={stateOf(mine)}
              error={mine.error}
              onRetry={() => void mine.refetch()}
              empty={
                noMatch ?? <EmptyState title={intl.formatMessage(seesAll ? fmt.mineEmptyAll : fmt.mineEmpty, terms)} />
              }
            />
          ) : tab === 'all' ? (
            <AllTable
              rows={allShown}
              state={stateOf(forums)}
              error={forums.error}
              onRetry={() => void forums.refetch()}
              empty={noMatch ?? <EmptyState title={intl.formatMessage(fmt.emptyAll, terms)} />}
            />
          ) : (
            <FormerTable
              rows={formerShown}
              state={stateOf(mine)}
              error={mine.error}
              onRetry={() => void mine.refetch()}
              empty={noMatch ?? <EmptyState title={intl.formatMessage(fmt.mineEmpty, terms)} />}
            />
          )}
        </TabsContent>
      </Tabs>
      {adding ? (
        <NewForumDialog
          onClose={() => {
            setAdding(false)
          }}
        />
      ) : null}
    </section>
  )
}

/** The committee's name, a link when the user may open it, and on desktop "MCC · Management committee" under it. */
function ForumName({
  id,
  name,
  canOpen,
  code,
  typeName,
  badge,
}: {
  id: string
  name: string
  canOpen: boolean
  code: string
  typeName: string | undefined
  badge?: ReactNode
}) {
  const phone = usePhone()
  const title = canOpen ? (
    <Link to="/committees/$forumId" params={{ forumId: id }} className={ROW_LINK}>
      {name}
    </Link>
  ) : (
    <span className="font-medium">{name}</span>
  )
  if (phone) return title
  return (
    <span className="flex flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-2">
        {title}
        {badge}
      </span>
      <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground [&>:not(:empty)~:not(:empty)]:before:me-1 [&>:not(:empty)~:not(:empty)]:before:content-['·']">
        <code className="text-xs">{code}</code>
        <span>{typeName}</span>
      </span>
    </span>
  )
}

/** On phones the code and the type are the card's first line ("MCC · Management committee"). */
function codeColumns<T extends RowData>(
  codeOf: (row: T) => string,
  typeOf: (row: T) => string | undefined,
): DataTableColumn<T>[] {
  return [
    { id: 'code', phone: { line: 1 }, header: '', cell: ({ row }) => <code>{codeOf(row.original)}</code> },
    { id: 'type', phone: { line: 1 }, header: '', cell: ({ row }) => typeOf(row.original) ?? null },
  ]
}

/** "Member · votes", then the member's attributes (their labels come from the committee's policy). */
function RoleText({ m }: { m: MyForumResponse }) {
  const intl = useIntl()
  const policy = useQuery({
    ...getForumPolicyOptions({ path: { forumId: m.forumId } }),
    enabled: m.canOpen && m.attributes.length > 0,
  })
  const attributes = m.attributes.map((key) => policy.data?.memberAttributes.find((a) => a.key === key)?.label ?? key)
  return [
    intl.formatMessage(fmv.mineRole, {
      role: intl.formatMessage(fm[m.role]),
      votes: intl.formatMessage(m.voting ? fm.votesYes : fm.votesNo),
    }),
    ...attributes,
  ].join(' · ')
}

/** "Term 2 ends on 30 Jun 2027", "Starts on 1 Jan 2027", "Ended on 30 Jun 2026" or "No end date". */
function termText(intl: IntlShape, m: MyForumResponse): string | null {
  if (m.state === 'ENDED' || m.state === 'TERM_ENDED') {
    const on = m.endedOn ?? m.termEndsOn
    return on ? intl.formatMessage(fmv.mineEnded, { date: formatDay(intl, on) }) : null
  }
  if (m.state === 'UPCOMING') return intl.formatMessage(fmv.mineStarts, { date: formatDay(intl, m.startsOn) })
  return m.termEndsOn
    ? intl.formatMessage(fmv.mineTermEnds, { n: m.termNumber, date: formatDay(intl, m.termEndsOn) })
    : intl.formatMessage(fm.openEnded)
}

function MineTable({ rows, empty, ...list }: ListProps & { rows: MineRow[]; empty: ReactNode }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  // On desktop the date is the link with the times under it; on phones one line, "Next meeting: …".
  const nextLink = (next: MeetingSummaryResponse) => {
    const { date, times } = whenIn(intl, next, next.timeZone)
    if (phone) {
      const when = intl.formatMessage(mmv.dateAndTimes, { date, times })
      return (
        <Link to="/meetings/$meetingId" params={{ meetingId: next.id }} className={DATE_LINK}>
          {intl.formatMessage(mmv.nextMeeting, { when })}
        </Link>
      )
    }
    return (
      <span className="flex flex-col gap-0.5">
        <Link
          to="/meetings/$meetingId"
          params={{ meetingId: next.id }}
          className={cn(DATE_LINK, 'w-fit whitespace-nowrap')}
        >
          {date}
        </Link>
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {intl.formatMessage(mmv.zoneTimes, { times, city: cityOf(next.timeZone) })}
        </span>
      </span>
    )
  }
  // Dissolved on both; on phones an upcoming seat is a badge too (on desktop the term says it, in blue).
  const badgeOf = (m: MyForumResponse) =>
    m.status === 'DISSOLVED' ? (
      <Badge tone="neutral">{intl.formatMessage(fm.DISSOLVED)}</Badge>
    ) : phone && m.state === 'UPCOMING' ? (
      <Badge tone="info">{intl.formatMessage(fm.upcomingBadge)}</Badge>
    ) : null

  const columns: DataTableColumn<MineRow>[] = [
    {
      id: 'name',
      phone: 'title',
      header: intl.formatMessage(fmt.colForum, terms),
      cell: ({ row: { original: r } }) => (
        <ForumName
          id={r.m.forumId}
          name={r.m.name}
          canOpen={r.m.canOpen}
          code={r.m.code}
          typeName={r.forum?.typeName}
          badge={badgeOf(r.m)}
        />
      ),
    },
    ...(phone
      ? [
          ...codeColumns<MineRow>(
            (r) => r.m.code,
            (r) => r.forum?.typeName,
          ),
          {
            id: 'badge',
            phone: 'badge',
            header: '',
            cell: ({ row }) => badgeOf(row.original.m),
          } satisfies DataTableColumn<MineRow>,
        ]
      : []),
    {
      id: 'role',
      phone: { line: 2 },
      header: intl.formatMessage(fm.colYourRole),
      cell: ({ row }) => <RoleText m={row.original.m} />,
    },
    {
      id: 'term',
      phone: { line: 2 },
      header: intl.formatMessage(fm.colTerm),
      cell: ({ row: { original: r } }) =>
        r.m.state === 'UPCOMING' && !phone ? <Badge tone="info">{termText(intl, r.m)}</Badge> : termText(intl, r.m),
    },
    {
      id: 'chair',
      phone: 'hidden',
      header: intl.formatMessage(fm.colChair),
      cell: ({ row }) => row.original.forum?.chair?.name ?? null,
    },
    {
      id: 'next',
      phone: { line: 3 },
      header: intl.formatMessage(fm.colNextMeeting),
      cell: ({ row: { original: r } }) =>
        r.next ? (
          nextLink(r.next)
        ) : (
          <span className="text-muted-foreground">{intl.formatMessage(phone ? fm.noMeeting : fm.noneScheduled)}</span>
        ),
    },
  ]
  return (
    <DataTable
      caption={intl.formatMessage(fmt.captionMine, terms)}
      columns={columns}
      rows={rows}
      getRowId={(r) => r.m.forumId}
      state={list.state}
      error={{ error: list.error, onRetry: list.onRetry }}
      empty={empty}
    />
  )
}

function AllTable({ rows, empty, ...list }: ListProps & { rows: ForumResponse[]; empty: ReactNode }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const warning = (f: ForumResponse) =>
    f.termWarnings > 0 ? <Badge tone="warn">{intl.formatMessage(fmv.warnings, { count: f.termWarnings })}</Badge> : null

  const columns: DataTableColumn<ForumResponse>[] = [
    {
      id: 'name',
      phone: 'title',
      header: intl.formatMessage(fmt.colForum, terms),
      cell: ({ row: { original: f } }) => (
        <ForumName id={f.id} name={f.name} canOpen code={f.code} typeName={f.typeName} />
      ),
    },
    ...(phone
      ? codeColumns<ForumResponse>(
          (f) => f.code,
          (f) => f.typeName,
        )
      : []),
    {
      id: 'chair',
      phone: { line: 2 },
      header: intl.formatMessage(fm.colChair),
      cell: ({ row }) => {
        const chair = row.original.chair?.name
        if (phone) return chair ? intl.formatMessage(fmv.mineChair, { name: chair }) : null
        return chair ?? <span className="text-muted-foreground">{intl.formatMessage(fm.none)}</span>
      },
    },
    {
      id: 'members',
      phone: { line: 2 },
      header: intl.formatMessage(fm.colMembers),
      cell: ({ row }) =>
        phone ? (
          intl.formatMessage(fmv.mineMembers, { count: row.original.memberCount })
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">{intl.formatNumber(row.original.memberCount)}</span>
            {warning(row.original)}
          </span>
        ),
    },
    // On phones the term warning is a line of its own under the card's lines; on desktop it is in Members.
    ...(phone
      ? [
          {
            id: 'warnings',
            phone: { line: 3 },
            header: intl.formatMessage(fm.colMembers),
            cell: ({ row }) => warning(row.original),
          } satisfies DataTableColumn<ForumResponse>,
        ]
      : []),
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(fm.colStatus),
      cell: ({ row }) => (
        <Badge tone={row.original.status === 'ACTIVE' ? 'ok' : 'neutral'}>
          {intl.formatMessage(fm[row.original.status])}
        </Badge>
      ),
    },
  ]
  return (
    <DataTable
      caption={intl.formatMessage(fmt.captionAll, terms)}
      columns={columns}
      rows={rows}
      getRowId={(f) => f.id}
      state={list.state}
      error={{ error: list.error, onRetry: list.onRetry }}
      empty={empty}
    />
  )
}

function FormerTable({ rows, empty, ...list }: ListProps & { rows: MineRow[]; empty: ReactNode }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const columns: DataTableColumn<MineRow>[] = [
    {
      id: 'name',
      phone: 'title',
      header: intl.formatMessage(fmt.colForum, terms),
      cell: ({ row: { original: r } }) => (
        <ForumName
          id={r.m.forumId}
          name={r.m.name}
          canOpen={r.m.canOpen}
          code={r.m.code}
          typeName={r.forum?.typeName}
        />
      ),
    },
    ...(phone
      ? codeColumns<MineRow>(
          (r) => r.m.code,
          (r) => r.forum?.typeName,
        )
      : []),
    {
      id: 'role',
      phone: { line: 2 },
      header: intl.formatMessage(fm.colYourRole),
      cell: ({ row }) => <RoleText m={row.original.m} />,
    },
    {
      id: 'term',
      phone: { line: 2 },
      header: intl.formatMessage(fm.colTerm),
      cell: ({ row }) => termText(intl, row.original.m),
    },
  ]
  return (
    <DataTable
      caption={intl.formatMessage(fmt.captionFormer, terms)}
      columns={columns}
      rows={rows}
      getRowId={(r) => r.m.forumId}
      state={list.state}
      error={{ error: list.error, onRetry: list.onRetry }}
      empty={empty}
    />
  )
}
