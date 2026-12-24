import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Download, ListChecks, Plus, SearchX } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { getForumActionsInfiniteOptions, listForumMeetingsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { askForActionUpdates, exportForumActions } from '@/api/generated/sdk.gen'
import type { ActionSummary, ForumResponse } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, type Problem } from '@/api/http'
import { DataTable, type DataTableColumn, type ShowMoreState } from '@/components/page/DataTable'
import { FilterButton, FilterOptions } from '@/components/page/FilterButton'
import { SortButton } from '@/components/page/SortButton'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/toast-context'
import { useMe } from '@/features/auth/session'
import { ListFilters } from '@/components/page/ListFilters'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { am } from '../messages'
import { RagBadge, RagKey } from '../RagBadge'
import { day, ownerWords, referenceWords } from '../words'
import { ActionForm } from './ActionForm'
import { ao } from './messages'
import { officerRefusal } from './problems'
import { refreshActions, todayIso } from './shared'
import { PAGE, statusQuery, type StatusChoice, type TrackerQuery, type TrackerSort } from './tracker-query'
import { useConfirm } from '@/components/ui/confirm'

type Query = TrackerQuery
type Sort = TrackerSort
type OwnerKind = 'ME' | 'PERSON' | 'POSITION'

const COLOURS = ['RED', 'AMBER', 'GREEN', 'BLUE'] as const
const CHOICES: readonly StatusChoice[] = [...COLOURS, 'CLOSED', 'DRAFT', 'ALL']
const SORTS: readonly Sort[] = ['DUE', 'UPDATED', 'REFERENCE']
const TOTAL_OF = { RED: 'red', AMBER: 'amber', GREEN: 'green', BLUE: 'toVerify' } as const

/**
 * The committee's action tracker (flow AN; 2026-12-15, the Committee boards: the list kit's toolbar, as on the Inbox).
 * The words, then Status (one choice, with the totals per colour in its menu: the server counts them under every filter
 * but the colour), Owner (me, a person or a position), Meeting and the sort; on phones the words on their own row and
 * one Filters sheet. "Ask owners for an update" (secretaries), "Export" and "New action" sit at the toolbar's end for
 * those the server allows. The rows (a table, cards on a phone, the status word first) each open the action page; then
 * the key with this committee type's numbers. Members see the same list without the officers' buttons, and nothing from
 * an item they declared an interest in: the server leaves those rows out of the list and the counts.
 */
export function Tracker({ forum, meeting }: { forum: ForumResponse; meeting?: string | undefined }) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const ownerId = useId()
  const me = useMe()
  const [status, setStatus] = useState<StatusChoice>()
  const [ownerKind, setOwnerKind] = useState<OwnerKind>()
  const [owner, setOwner] = useState<Picked>()
  const [meetingId, setMeetingId] = useState(meeting ?? '')
  const [term, setTerm] = useState('')
  const [sort, setSort] = useState<Sort>('DUE')
  const [creating, setCreating] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [asking, setAsking] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const [askedNow, setAskedNow] = useState(false)
  const [askKey, setAskKey] = useState(() => newIdempotencyKey())
  const [said, setSaid] = useState({ text: '', times: 0 })
  const saidRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (said.times > 0) saidRef.current?.focus()
  }, [said])
  const say = (t: string) => {
    setSaid((s) => ({ text: t, times: s.times + 1 }))
  }

  const ownerFilter = ownerKind === 'ME' ? me.data?.id : owner?.id
  const query: Query = {
    sort,
    limit: PAGE,
    ...statusQuery(status),
    ...(ownerFilter ? { owner: ownerFilter } : {}),
    ...(meetingId ? { meetingId } : {}),
    ...(term ? { text: term.slice(0, 200) } : {}),
  }
  const page = { path: { forumId: forum.id }, query }
  const rows = useInfiniteQuery({
    ...getForumActionsInfiniteOptions(page),
    initialPageParam: page,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // A new filter keeps the rows in view (and focus on the control) until its answer comes.
    placeholderData: keepPreviousData,
    retry: false,
  })
  const meetings = useQuery({
    ...listForumMeetingsOptions({
      path: { forumId: forum.id },
      query: { status: ['IN_PROGRESS', 'HELD', 'MINUTES_APPROVED', 'CLOSED'] },
    }),
    staleTime: 60_000,
  })

  if (rows.isPending) return <LoadingState rows={4} />
  if (rows.isError) {
    return (rows.error as Problem | undefined)?.status === 404 ? (
      <EmptyState title={intl.formatMessage(ao.notYours)} />
    ) : (
      <ErrorState error={rows.error} onRetry={() => void rows.refetch()} />
    )
  }
  const first = rows.data.pages[0]
  const items = rows.data.pages.flatMap((p) => p.items)
  if (!first) return null
  const { totals, key, can, matching } = first

  const download = async () => {
    setExporting(true)
    try {
      const { sort: by, status: st, rag, overdue, owner: who, meetingId: mid, text: words } = query
      const filters = { sort: by, status: st, rag, overdue, owner: who, meetingId: mid, text: words }
      const { data } = await exportForumActions({
        path: { forumId: forum.id },
        query: filters,
        parseAs: 'blob',
        throwOnError: true,
      })
      const url = URL.createObjectURL(data)
      const link = document.createElement('a')
      link.href = url
      link.download = `${forum.code}-actions-${todayIso()}.xlsx`
      link.click()
      URL.revokeObjectURL(url)
      toast.show(intl.formatMessage(ao.exported), 'success')
    } catch (problem) {
      const limited = isProblem(problem) && (problem.status === 429 || problem.type === PROBLEM.rateLimited)
      say(intl.formatMessage(limited ? ao.exportLimited : ao.exportFailed))
    } finally {
      setExporting(false)
    }
  }
  const ask = async () => {
    setAsking(true)
    try {
      const { data } = await askForActionUpdates({
        path: { forumId: forum.id },
        headers: { 'Idempotency-Key': askKey },
        throwOnError: true,
      })
      setAskKey(newIdempotencyKey())
      setAskedNow(true)
      say(intl.formatMessage(ao.asked, { count: data.asked }))
    } catch (problem) {
      // Once a day per committee: asked already (by someone else, a moment ago) is as good as asked now.
      if (isProblem(problem) && problem.reason === 'ALREADY_ASKED') setAskedNow(true)
      say(officerRefusal(intl, terms, problem))
    } finally {
      setAsking(false)
    }
  }
  // The server's rule (can.askForUpdates, once a day); after asking here the button gives way to the words.
  const askable = can.askForUpdates && !askedNow
  const ownerOn = ownerKind === 'ME' || Boolean(owner)
  const filtered = status !== undefined || ownerOn || Boolean(meetingId)
  const clearFilters = () => {
    setStatus(undefined)
    setOwnerKind(undefined)
    setOwner(undefined)
    setMeetingId('')
  }
  // The totals per colour hold for the open actions: they go with the colour choices while the list shows those.
  const counted = status === undefined || status === 'ALL' || (COLOURS as readonly string[]).includes(status)
  const statusLabel = (c: StatusChoice) => intl.formatMessage(ao[`status${c}`])

  const ownerButton = (
    <FilterButton
      label={intl.formatMessage(ao.filterOwner)}
      value={ownerKind === 'ME' ? intl.formatMessage(ao.ownerMe) : owner?.label}
      onClear={() => {
        setOwnerKind(undefined)
        setOwner(undefined)
      }}
      className="w-80"
      flush
    >
      {(close) => (
        <div className="flex flex-col">
          <FilterOptions
            label={intl.formatMessage(ao.filterOwner)}
            kind="one"
            value={ownerKind ? [ownerKind] : []}
            onChange={([next]) => {
              setOwnerKind(next as OwnerKind)
              setOwner(undefined)
              if (next === 'ME') close()
            }}
            options={[
              { value: 'ME', label: intl.formatMessage(ao.ownerMe) },
              { value: 'PERSON', label: intl.formatMessage(ao.ownerPerson) },
              { value: 'POSITION', label: intl.formatMessage(ao.ownerPosition) },
            ]}
          />
          {ownerKind === 'PERSON' || ownerKind === 'POSITION' ? (
            <div className="flex flex-col gap-1.5 border-t p-2.5">
              <Label htmlFor={ownerId}>{intl.formatMessage(ao.ownerWho)}</Label>
              <PeoplePicker
                key={ownerKind}
                id={ownerId}
                kind={ownerKind === 'PERSON' ? 'user' : 'position'}
                {...(owner ? { value: owner } : {})}
                onChange={(next) => {
                  setOwner(next)
                  if (next) close()
                }}
              />
            </div>
          ) : null}
        </div>
      )}
    </FilterButton>
  )

  return (
    <section aria-label={intl.formatMessage(ao.trackerTitle, { name: forum.name })} className="flex flex-col gap-4">
      {/* The filters, the sort at their end, then the officers' buttons with New action last (owner feedback 2026-12-19:
          in a tab, its create action ends the tab's toolbar). */}
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <ListFilters
            label={intl.formatMessage(ao.findActions)}
            words={term}
            wordsLabel={intl.formatMessage(ao.search)}
            placeholder={intl.formatMessage(ao.searchPlaceholder)}
            onWords={setTerm}
            filters={[
              {
                id: 'status',
                label: intl.formatMessage(ao.filterStatus),
                kind: 'one',
                options: CHOICES.map((c) => ({
                  value: c,
                  label: statusLabel(c),
                  ...(counted && c in TOTAL_OF ? { count: totals[TOTAL_OF[c as keyof typeof TOTAL_OF]] } : {}),
                })),
                value: status ? [status] : [],
                onChange: (values) => {
                  setStatus(CHOICES.find((c) => c === values[values.length - 1]))
                },
                className: 'w-72',
              },
              {
                id: 'meeting',
                label: intl.formatMessage(ao.filterMeeting),
                kind: 'one',
                options: (meetings.data?.items ?? []).map((mt) => ({
                  value: mt.id,
                  label:
                    mt.label ??
                    mt.title ??
                    intl.formatDate(mt.startsAt, { dateStyle: 'medium', timeZone: mt.timeZone }),
                })),
                value: meetingId ? [meetingId] : [],
                onChange: (values) => {
                  setMeetingId(values[values.length - 1] ?? '')
                },
                none: intl.formatMessage(ao.meetingNoneFound),
                className: 'w-72',
              },
            ]}
            extra={{ node: ownerButton, active: ownerOn }}
            sort={
              <SortButton<Sort>
                value={sort}
                onValueChange={setSort}
                options={SORTS.map((s) => ({ value: s, label: intl.formatMessage(ao[`sort${s}`]) }))}
              />
            }
            showLabel={intl.formatMessage(am.showActions, { count: matching })}
            onClear={clearFilters}
          />
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {askable ? (
            <Button
              variant="outline"
              disabled={asking}
              onClick={() => {
                confirm({
                  title: intl.formatMessage(ao.askUpdatesTitle),
                  description: intl.formatMessage(ao.askUpdatesText),
                  confirmLabel: intl.formatMessage(ao.askUpdatesConfirm),
                  onConfirm: () => void ask(),
                })
              }}
            >
              {intl.formatMessage(ao.askUpdates)}
            </Button>
          ) : can.askedToday || askedNow ? (
            <p className="text-sm text-muted-foreground">{intl.formatMessage(ao.askedToday)}</p>
          ) : null}
          {confirmDialog}
          {can.export ? (
            <Button variant="outline" disabled={exporting} onClick={() => void download()}>
              <Download aria-hidden="true" />
              {intl.formatMessage(ao.export)}
            </Button>
          ) : null}
          {can.raise ? (
            <Button
              onClick={() => {
                setCreating(true)
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(ao.newAction)}
            </Button>
          ) : null}
        </div>
      </div>
      {/* How many match, for screen readers as the filters change; shown when a filter or words narrow a list. */}
      <p
        aria-live="polite"
        className={items.length > 0 && (filtered || term) ? 'text-sm text-muted-foreground' : 'sr-only'}
      >
        {intl.formatMessage(ao.matching, { count: matching })}
      </p>
      <p
        ref={saidRef}
        tabIndex={-1}
        role="status"
        className="text-base font-medium focus-visible:outline-2 focus-visible:outline-ring empty:hidden"
      >
        {said.text}
      </p>

      {items.length === 0 ? (
        filtered || term ? (
          <EmptyState
            icon={SearchX}
            title={intl.formatMessage(ao.noneMatch)}
            onClearFilters={() => {
              clearFilters()
              setTerm('')
            }}
          />
        ) : (
          <EmptyState icon={ListChecks} title={intl.formatMessage(ao.empty)} />
        )
      ) : (
        <Rows
          caption={intl.formatMessage(ao.trackerTitle, { name: forum.name })}
          items={items}
          more={{
            hasMore: rows.hasNextPage,
            loading: rows.isFetchingNextPage,
            failed: rows.isFetchNextPageError,
            onShowMore: () => void rows.fetchNextPage(),
          }}
        />
      )}
      <RagKey amberWorkingDays={key.amberWorkingDays} />
      <p className="text-sm text-muted-foreground">
        {key.staleWorkingDays
          ? intl.formatMessage(ao.keyStale, { amber: key.amberWorkingDays, stale: key.staleWorkingDays })
          : intl.formatMessage(ao.keyNoStale, { amber: key.amberWorkingDays })}
      </p>
      {creating ? (
        <ActionForm
          from={{ kind: 'DIRECT', forumId: forum.id, forumName: forum.name }}
          canSend
          onClose={() => {
            setCreating(false)
          }}
          onSaved={(_, sentence) => {
            setCreating(false)
            void refreshActions(queryClient)
            say(sentence)
          }}
        />
      ) : null}
    </section>
  )
}

/**
 * The rows (reference, action, owner, due with its revisions, status); each reference opens the action page. On a
 * phone each row is a card (redesign E09 T4): the reference, then the action, "{owner} · due {date}" and where it comes
 * from on lines of their own, the status at the end.
 */
function Rows({ caption, items, more }: { caption: string; items: ActionSummary[]; more: ShowMoreState }) {
  const intl = useIntl()
  const phone = usePhone()
  const due = (a: ActionSummary) =>
    a.dueDate
      ? `${day(intl, a.dueDate, 'medium')}${a.dueRevisions ? ` ${intl.formatMessage(ao.revised, { count: a.dueRevisions })}` : ''}`
      : intl.formatMessage(am.noDue)
  const link = (a: ActionSummary) => (
    <Link
      to="/actions/$actionId"
      params={{ actionId: a.id }}
      className="inline-flex items-center font-medium whitespace-nowrap tabular-nums underline-offset-4 hover:underline touch:min-h-11"
    >
      {referenceWords(intl, a.reference)}
    </Link>
  )
  const columns: DataTableColumn<ActionSummary>[] = [
    { id: 'reference', phone: 'title', header: intl.formatMessage(ao.colRef), cell: ({ row }) => link(row.original) },
    {
      id: 'action',
      phone: { line: 1 },
      header: intl.formatMessage(ao.colAction),
      cell: ({ row }) =>
        phone ? (
          <span className="text-sm font-medium text-foreground">{row.original.title}</span>
        ) : (
          <>
            {row.original.title}
            <span className="block text-sm text-muted-foreground">{row.original.sourceLabel}</span>
          </>
        ),
    },
    // Where it comes from: under the action on desktop, a line of its own on phones.
    ...(phone
      ? [
          {
            id: 'source',
            phone: { line: 3 },
            header: intl.formatMessage(ao.colAction),
            cell: ({ row }) => row.original.sourceLabel,
          } satisfies DataTableColumn<ActionSummary>,
        ]
      : []),
    {
      id: 'owner',
      phone: { line: 2 },
      header: intl.formatMessage(ao.colOwner),
      cell: ({ row }) => ownerWords(intl, row.original.owner) ?? intl.formatMessage(ao.rowNoOwner),
    },
    {
      id: 'due',
      phone: { line: 2 },
      header: intl.formatMessage(ao.colDue),
      cell: ({ row }) => <span className="whitespace-nowrap">{due(row.original)}</span>,
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(ao.colStatus),
      cell: ({ row }) => <RagBadge rag={row.original.rag} />,
    },
  ]
  return <DataTable caption={caption} columns={columns} rows={items} getRowId={(a) => a.id} more={more} />
}
