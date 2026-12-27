import { Link } from '@tanstack/react-router'
import { CalendarDays, SearchX } from 'lucide-react'
import { useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { useListBatch } from '@/components/page/use-show-more'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ListFilters, type ListFilter, type ListToggle } from '@/components/page/ListFilters'
import { MinutesToRead } from '@/features/minutes/MinutesToRead'
import { minutesWords } from '@/features/minutes/minutes-to-read-words'
import { useTerms, type TermValues } from '@/features/terms/terms'
import { useMediaQuery, usePhone } from '@/lib/use-media-query'
import { hasCommittee } from './committee'
import { WaitingRequests } from './formal/WaitingRequests'
import { mm, mms, mmt, mmv, mym } from './messages'
import { useMyMeetings } from './mine'
import type { MyMeetingsSearch, MyMeetingsTab } from './my-meetings-params'
import { CardReply } from './replies/CardReply'
import { OpenAnswer } from './replies/OpenAnswer'
import { ScheduleAction } from './ScheduleAction'
import { VotesTable } from '@/features/voting/VotesTable'
import { fullName } from './shared'
import { StatusBadge } from './StatusBadge'
import { cityOf, fold, notEnded, whenIn, yourTimes } from './time'
import { Count } from '@/components/ui/count'
import { titleLink } from '@/components/ui/link-styles'

/** Whether the viewer is asked "Will you attend?" for [m] (no answer yet, or one from before the time changed). */
function waitingFor(m: MeetingSummaryResponse): boolean {
  const r = m.rsvp
  if (!r || m.status === 'DRAFT' || m.status === 'CANCELLED') return false
  return r.canAnswer && (!r.answer || r.stale)
}

/**
 * `/me/meetings` (flow N3; the MyMeetings boards, 2026-12-17, titled and in the sidebar as "Meetings"): Minutes to read as compact
 * rows, then two tabs, Coming up (the soonest first) and Past 30 days (the latest first), each with its count. Over the
 * list, as on Decisions, the words, a Committee filter and, on Coming up, "Waiting for your reply" (on a phone the filters
 * are in the Filters sheet), then "45 meetings · soonest first". The meetings are the kit's table (2026-12-17, the
 * owner: "not like others"), the committee's Meetings tab's columns and the viewer's answer; cards on a phone.
 */
export function MyMeetingsPage({
  search,
  onSearch,
}: {
  search: MyMeetingsSearch
  onSearch: (next: MyMeetingsSearch) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const mine = useMyMeetings()
  const tab: MyMeetingsTab = search.tab ?? 'coming'
  // The words stay in the page, not the address (as the Inbox keeps them out of the query string).
  const [words, setWords] = useState('')
  const all = mine.data ?? []
  const lists: Record<MyMeetingsTab, MeetingSummaryResponse[]> = {
    coming: all.filter((m) => notEnded(m)),
    past: all.filter((m) => !notEnded(m)).reverse(),
  }
  const label = (t: MyMeetingsTab) => intl.formatMessage(t === 'coming' ? mym.myUpcoming : mym.myPast)

  return (
    <section aria-labelledby="my-meetings-title" className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={<span id="my-meetings-title">{intl.formatMessage(mym.pageTitle)}</span>}
        description={intl.formatMessage(mmt.myLead, terms)}
        actions={<ScheduleAction />}
      />
      {mine.isPending ? (
        <LoadingState rows={3} />
      ) : mine.isError ? (
        <ErrorState error={mine.error} onRetry={() => void mine.refetch()} />
      ) : (
        <>
          <WaitingRequests />
          <VotesTable />
          <MinutesToRead meetings={all} />
          {/* Each tab is an address, as on the Inbox: the arrow keys move and Enter or Space opens. */}
          <Tabs
            value={tab}
            onValueChange={(next: MyMeetingsTab) => {
              onSearch({ ...search, tab: next === 'past' ? 'past' : undefined, waiting: undefined })
            }}
            className="gap-4"
          >
            {/* The list's main filter, as on the Inbox and Committees: segmented, pills on a phone. */}
            <TabsList
              look={phone ? 'pills' : 'segmented'}
              aria-label={intl.formatMessage(mym.pageTitle)}
              activateOnFocus={false}
            >
              {(['coming', 'past'] as const).map((t) => {
                const count = lists[t].length
                return (
                  <TabsTrigger
                    key={t}
                    value={t}
                    aria-label={count ? intl.formatMessage(mmv.myTab, { tab: label(t), count }) : undefined}
                  >
                    {label(t)}
                    {count ? <Count aria-hidden="true">{intl.formatNumber(count)}</Count> : null}
                  </TabsTrigger>
                )
              })}
            </TabsList>
            <TabsContent value={tab} className="flex flex-col gap-3">
              <MeetingList
                tab={tab}
                words={words}
                onWords={setWords}
                meetings={lists[tab]}
                all={all}
                search={search}
                onSearch={onSearch}
              />
            </TabsContent>
          </Tabs>
        </>
      )}
    </section>
  )
}

/** Whether [m] has every word of [words] in its name, committee, number, title or place (case and accents aside). */
function matches(m: MeetingSummaryResponse, words: string[]): boolean {
  if (!words.length) return true
  const text = fold([m.forumName, m.forumCode, organiserOf(m), m.label, m.title, m.location].filter(Boolean).join(' '))
  return words.every((w) => text.includes(w))
}

/** A tab's toolbar, its line ("45 meetings · soonest first") and its meetings as the kit's table. */
function MeetingList({
  tab,
  words,
  onWords,
  meetings,
  all,
  search,
  onSearch,
}: {
  tab: MyMeetingsTab
  words: string
  onWords: (words: string) => void
  meetings: MeetingSummaryResponse[]
  all: MeetingSummaryResponse[]
  search: MyMeetingsSearch
  onSearch: (next: MyMeetingsSearch) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const narrow = useMediaQuery(NARROW_QUERY)
  const batch = useListBatch()
  // Show more's count, for one list: a tab, filter or words of their own start again from one batch.
  const listKey = `${tab}|${search.committee ?? ''}|${String(search.waiting ?? false)}|${words}`
  const [more, setMore] = useState({ key: listKey, count: batch })
  const shown = more.key === listKey ? more.count : batch

  const waiting = tab === 'coming' && search.waiting === true
  const wordList = fold(words).split(/\s+/).filter(Boolean)
  const ofCommittee = (m: MeetingSummaryResponse) => !search.committee || m.forumId === search.committee
  const found = meetings.filter((m) => matches(m, wordList))
  const rows = found.filter((m) => ofCommittee(m) && (!waiting || waitingFor(m)))

  // The committees of the tab, with how many meetings each has there; the one chosen stays even when the tab has none.
  const names = new Map<string, string>()
  for (const m of all) if (hasCommittee(m)) names.set(m.forumId, m.forumName)
  const ids = new Set(meetings.filter((m) => hasCommittee(m)).map((m) => m.forumId))
  if (search.committee) ids.add(search.committee)
  const committee: ListFilter = {
    id: 'committee',
    label: intl.formatMessage(mmt.myCommittee, terms),
    kind: 'one',
    options: [...ids]
      .map((id) => ({
        value: id,
        label: names.get(id) ?? id,
        count: found.filter((m) => m.forumId === id && (!waiting || waitingFor(m))).length,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, intl.locale)),
    value: search.committee ? [search.committee] : [],
    onChange: (values) => {
      onSearch({ ...search, committee: values[values.length - 1] })
    },
    className: 'w-80',
  }
  const setWaiting = (on: boolean) => {
    onSearch({ ...search, waiting: on ? true : undefined })
  }
  // An on/off filter (owner feedback 2026-12-19): a toggle beside the Committee filter, a checkbox in the phone sheet.
  const waitingToggle: ListToggle = {
    id: 'waiting',
    label: intl.formatMessage(mym.myWaiting),
    on: waiting,
    onChange: setWaiting,
  }
  const clear = () => {
    onSearch({ tab: search.tab })
  }
  const filtered = Boolean(search.committee) || waiting || wordList.length > 0
  const order = intl.formatMessage(tab === 'coming' ? mym.mySoonest : mym.myLatest)
  const visible = rows.slice(0, shown)

  return (
    <>
      <ListFilters
        label={intl.formatMessage(mym.myFilters)}
        words={words}
        wordsLabel={intl.formatMessage(mym.myWordsLabel)}
        placeholder={intl.formatMessage(mym.myWords)}
        onWords={onWords}
        filters={[committee]}
        toggles={tab === 'coming' ? [waitingToggle] : []}
        showLabel={intl.formatMessage(mmv.myShow, { count: rows.length })}
        onClear={clear}
      />
      <p aria-live="polite" className="text-meta text-muted-foreground">
        {intl.formatMessage(mmv.mySummary, { count: rows.length, order })}
      </p>
      <DataTable
        caption={intl.formatMessage(mym.pageTitle)}
        columns={phone ? phoneColumns(intl) : tableColumns(intl, terms, narrow)}
        rows={visible}
        getRowId={(m) => m.id}
        {...(rows.length > shown
          ? {
              more: {
                hasMore: true,
                loading: false,
                onShowMore: () => {
                  setMore({ key: listKey, count: shown + batch })
                },
              },
            }
          : {})}
        empty={
          <EmptyState
            icon={filtered ? SearchX : CalendarDays}
            title={intl.formatMessage(
              filtered ? mym.myFilteredEmpty : tab === 'coming' ? mym.myEmpty : mym.myPastEmpty,
            )}
            {...(filtered
              ? {
                  // The empty list's Clear filters drops the words too, which may be all that hides the meetings.
                  onClearFilters: () => {
                    clear()
                    onWords('')
                  },
                }
              : {})}
          />
        }
      />
    </>
  )
}

/** Who organises a meeting without a committee. */
const organiserOf = (m: MeetingSummaryResponse) => (hasCommittee(m) ? undefined : m.organiser?.name)

/** Whose meeting it is: the committee, "Organised by you", or who organises it. */
function whoseWords(intl: IntlShape, m: MeetingSummaryResponse): string {
  if (hasCommittee(m)) return m.forumName
  return m.relation === 'ORGANISER' ? intl.formatMessage(mym.byYou) : (m.organiser?.name ?? '')
}

type Column = DataTableColumn<MeetingSummaryResponse>

const LINK = titleLink

/** The meeting's id for its answer buttons' group name. */
const titleIdOf = (m: MeetingSummaryResponse) => `my-meeting-${m.id}`

/** Below 1280 px the five columns do not fit beside the sidebar: Status and whose it is go under the meeting's name. */
const NARROW_QUERY = '(max-width: 1279.98px)'

/**
 * Desktop: Date, Meeting (with how and where it is held), whose it is, Status, then Your answer (memo-meeting board 1). Every column wraps inside
 * its own width, so none prints over the next and the last is never cut off (feature updates, item 24); [narrow] windows
 * have three columns.
 */
function tableColumns(intl: IntlShape, terms: TermValues, narrow: boolean): Column[] {
  const status = (m: MeetingSummaryResponse) => <StatusBadge meeting={m} officer={m.relation === 'OFFICER'} />
  const columns: Column[] = [
    {
      id: 'date',
      header: intl.formatMessage(mm.colDate),
      cell: ({ row }) => <When meeting={row.original} />,
    },
    {
      id: 'meeting',
      // The row's title: a click anywhere on the row opens the meeting, as on the committee's Meetings tab.
      phone: 'title',
      grow: true,
      header: intl.formatMessage(mm.colMeeting),
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <MeetingLink meeting={row.original} />
          <span className="text-xs text-muted-foreground">{howWords(intl, row.original)}</span>
          <span className="text-xs text-muted-foreground">{stateLine(intl, row.original)}</span>
          {narrow ? (
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              {status(row.original)}
              {whoseWords(intl, row.original)}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'whose',
      header: intl.formatMessage(mmt.myColWhose, terms),
      cell: ({ row }) => (
        <span className="block w-36 text-meta min-[90rem]:w-48">{whoseWords(intl, row.original)}</span>
      ),
    },
    {
      id: 'status',
      header: intl.formatMessage(mm.colStatus),
      cell: ({ row }) => <span className="block w-36 min-[90rem]:w-52">{status(row.original)}</span>,
    },
    {
      id: 'answer',
      header: intl.formatMessage(mym.myColAnswer),
      cell: ({ row }) => (
        <span className="block w-44 min-[90rem]:w-60">
          <Answer meeting={row.original} column />
        </span>
      ),
    },
  ]
  return narrow ? columns.filter((c) => c.id !== 'whose' && c.id !== 'status') : columns
}

/** "In person · Board Room, Level 12", or the mode alone; nothing for a vote in writing, which is held nowhere. */
function howWords(intl: IntlShape, m: MeetingSummaryResponse): string {
  if (m.kind === 'CIRCULATION') return ''
  const mode = intl.formatMessage(mms[m.mode])
  return m.location ? intl.formatMessage(mmv.dot, { first: mode, second: m.location }) : mode
}

/** Phones: a card per meeting. The meeting; its date and times; its state and how; the agenda; the answer. */
function phoneColumns(intl: IntlShape): Column[] {
  return [
    { id: 'meeting', phone: 'title', header: '', cell: ({ row }) => <MeetingLink meeting={row.original} /> },
    { id: 'date', phone: 'meta', header: '', cell: ({ row }) => whenWords(intl, row.original) },
    {
      id: 'status',
      phone: { line: 1 },
      header: '',
      cell: ({ row }) => <StatusBadge meeting={row.original} officer={row.original.relation === 'OFFICER'} />,
    },
    {
      id: 'how',
      phone: { line: 1 },
      header: '',
      cell: ({ row }) => howWords(intl, row.original),
    },
    {
      id: 'state',
      phone: { line: 2 },
      header: '',
      // The committee is in the meeting's name already; without one, who organises it goes first.
      cell: ({ row }) => {
        const state = stateLine(intl, row.original)
        const whose = hasCommittee(row.original) ? '' : whoseWords(intl, row.original)
        return whose && state ? intl.formatMessage(mmv.dot, { first: whose, second: state }) : whose || state
      },
    },
    {
      id: 'answer',
      phone: { line: 3 },
      header: '',
      cell: ({ row }) => <Answer meeting={row.original} phone />,
    },
  ]
}

/** The viewer's answer, as a committee asks for it or as a meeting without one does. */
function Answer({ meeting, ...look }: { meeting: MeetingSummaryResponse; column?: boolean; phone?: boolean }) {
  const titleId = titleIdOf(meeting)
  if (!hasCommittee(meeting)) return <OpenAnswer meeting={meeting} titleId={titleId} />
  return <CardReply meeting={meeting} titleId={titleId} {...look} />
}

/** The meeting by its name, the link to it; its id names the answers' group. */
function MeetingLink({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  return (
    <Link id={titleIdOf(m)} to="/meetings/$meetingId" params={{ meetingId: m.id }} className={LINK}>
      {fullName(intl, m)}
    </Link>
  )
}

/**
 * When [m] is, for its row: its times, or for a vote in writing the moment it opens, since its status says when it
 * closes and a range of days would fill the column (feature updates, item 24).
 */
const opening = (m: MeetingSummaryResponse) => (m.kind === 'CIRCULATION' ? { ...m, endsAt: m.startsAt } : m)
const whenOf = (intl: IntlShape, m: MeetingSummaryResponse, zone: string) => whenIn(intl, opening(m), zone)
const yourTimesOf = (intl: IntlShape, m: MeetingSummaryResponse) => yourTimes(intl, opening(m))

/** The date, then the times on the meeting's clock with its city, and the viewer's own when they differ. */
function When({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const { date, times } = whenOf(intl, m, m.timeZone)
  const mine = yourTimesOf(intl, m)
  return (
    <span className="flex w-44 flex-col gap-0.5">
      <span className="font-medium">{date}</span>
      <span className="text-meta text-text-2">
        {intl.formatMessage(mmv.zoneTimes, { times, city: cityOf(m.timeZone) })}
      </span>
      {mine ? (
        <span className="text-xs text-muted-foreground">{intl.formatMessage(mmv.yourTimes, { times: mine })}</span>
      ) : null}
    </span>
  )
}

/** The date and times on one line, for a phone's card. */
function whenWords(intl: IntlShape, m: MeetingSummaryResponse): string {
  const { date, times } = whenOf(intl, m, m.timeZone)
  const line = intl.formatMessage(mmv.dot, {
    first: date,
    second: intl.formatMessage(mmv.zoneTimes, { times, city: cityOf(m.timeZone) }),
  })
  const mine = yourTimesOf(intl, m)
  return mine ? `${line} ${intl.formatMessage(mmv.yourTimes, { times: mine })}` : line
}

/**
 * Under the meeting: the agenda's state and its changes since the viewer looked while it is to come, the minutes' ask
 * once it is past, and "you attend as a guest".
 */
function stateLine(intl: IntlShape, m: MeetingSummaryResponse): string {
  const parts: string[] = []
  if (notEnded(m)) {
    if (m.status !== 'CANCELLED') {
      parts.push(
        m.agendaRevision
          ? m.changesSinceSeen
            ? intl.formatMessage(mmv.dot, {
                first: intl.formatMessage(mym.cardAgenda),
                second: intl.formatMessage(mmv.cardChanges, { count: m.changesSinceSeen }),
              })
            : intl.formatMessage(mym.cardAgenda)
          : intl.formatMessage(mym.agendaNotYet),
      )
    }
  } else {
    const minutes = minutesWords(intl, m)
    if (minutes) parts.push(minutes)
  }
  if (m.relation === 'GUEST') parts.push(intl.formatMessage(mym.myGuestPart))
  return parts.length ? parts.reduce((first, second) => intl.formatMessage(mmv.dot, { first, second })) : ''
}
