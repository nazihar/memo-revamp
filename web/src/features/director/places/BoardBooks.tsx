import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BookOpen } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getMyBookOptions, getMyBookQueryKey, listMyMeetingsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingSummaryResponse, MyBookResponse } from '@/api/generated/types.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { upcoming } from '@/features/meetings/mine'
import { BookLine } from '@/features/meetings/page/BookCard'
import { MY_COPY } from '@/features/meetings/page/search'
import { fullName, whenLine } from '@/features/meetings/shared'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { orgToday } from '@/lib/org-today'
import { dm, dmv } from './messages'
import { PlaceSection } from './Section'

/** How far back the list starts (`GET /me/meetings`'s own default), and each Show earlier meetings' step. */
const RECENT_DAYS = 30
const STEP_DAYS = 90

/** At most this many `book/mine` reads at once (threat model D1, design §5, review S5); the rest wait their turn. */
const BOOK_READS_AT_ONCE = 3

/** [days] before the organisation's [today], as `YYYY-MM-DD`. */
function daysBefore(today: string, days: number): string {
  const at = new Date(`${today}T12:00:00Z`)
  at.setUTCDate(at.getUTCDate() - days)
  return at.toISOString().slice(0, 10)
}

/** Whether the reader has a book of the meeting (not NONE: they are among its readers and one is compiled). */
function hasBook(mine: MyBookResponse | undefined): mine is MyBookResponse {
  return Boolean(mine?.state) && mine?.state !== 'NONE'
}

/** Whose read may run now: every answered one, and the first [BOOK_READS_AT_ONCE] of the others in order. */
function turns(answered: readonly boolean[]): boolean[] {
  let reading = 0
  return answered.map((done) => {
    if (done) return true
    if (reading >= BOOK_READS_AT_ONCE) return false
    reading += 1
    return true
  })
}

/**
 * Each meeting's `book/mine`, [BOOK_READS_AT_ONCE] at a time in the list's order: a read starts when one before it has
 * answered (a read answered before, from the cache, does not count). `waiting`: the meetings whose read has not answered.
 */
function useBooksOf(meetings: MeetingSummaryResponse[]) {
  const queryClient = useQueryClient()
  const answered = meetings.map(
    (m) =>
      (queryClient.getQueryState(getMyBookQueryKey({ path: { meetingId: m.id } }))?.status ?? 'pending') !== 'pending',
  )
  const turn = turns(answered)
  const books = useQueries({
    queries: meetings.map((m, i) => ({ ...getMyBookOptions({ path: { meetingId: m.id } }), enabled: turn[i] })),
  })
  return {
    rows: meetings.flatMap((m, i) => {
      const mine = books[i]?.data
      return hasBook(mine) ? [{ meeting: m, mine }] : []
    }),
    waiting: new Set(meetings.flatMap((m, i) => (books[i]?.isPending ? [m.id] : []))),
  }
}

/** One meeting's book (board D3): the committee, the meeting and its date, the book's line and Open the book. */
function BookRow({ meeting: m, mine }: { meeting: MeetingSummaryResponse; mine: MyBookResponse }) {
  const intl = useIntl()
  const name = fullName(intl, m)
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-4 text-card-foreground max-sm:flex-col max-sm:items-stretch">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm text-muted-foreground">{m.forumName}</span>
        <h3 className="text-lg font-semibold" dir="auto">
          {m.label ?? m.title ?? m.forumName}
        </h3>
        <p className="text-base text-text-2">{whenLine(intl, m)}</p>
        <BookLine mine={mine} className="flex flex-col gap-0.5 text-base" />
      </div>
      {mine.state === 'READY' ? (
        <Button
          aria-label={intl.formatMessage(dmv.bookAria, { name })}
          render={<Link to="/meetings/$meetingId" params={{ meetingId: m.id }} search={{ copy: MY_COPY }} />}
        >
          <BookOpen aria-hidden="true" />
          {intl.formatMessage(dm.openBook)}
        </Button>
      ) : null}
    </li>
  )
}

function BooksList({
  rows,
  label,
}: {
  rows: { meeting: MeetingSummaryResponse; mine: MyBookResponse }[]
  label: string
}) {
  return (
    <ul aria-label={label} className="flex flex-col gap-2.5">
      {rows.map(({ meeting, mine }) => (
        <BookRow key={meeting.id} meeting={meeting} mine={mine} />
      ))}
    </ul>
  )
}

function Books() {
  const intl = useIntl()
  const today = orgToday()
  const [back, setBack] = useState(RECENT_DAYS)
  const from = daysBefore(today, back)
  const mine = useQuery({
    ...listMyMeetingsOptions(back === RECENT_DAYS ? {} : { query: { from } }),
    placeholderData: (previous) => previous,
  })
  // Only meetings with a published agenda can have a book; the rows ask `book/mine` for each.
  const withAgenda = (mine.data ?? []).filter((m) => m.agendaRevision && m.status !== 'CANCELLED')
  const coming = upcoming(withAgenda)
  const past = withAgenda.filter((m) => !coming.includes(m)).reverse()
  // One queue for both sections, coming up first. A section's empty line follows the books its reads found, not the
  // meetings listed: a meeting with no book for this reader has no row (review S5).
  const books = useBooksOf([...coming, ...past])
  const comingRows = books.rows.filter((r) => coming.includes(r.meeting))
  const pastRows = books.rows.filter((r) => !coming.includes(r.meeting))
  const comingSettled = coming.every((m) => !books.waiting.has(m.id))
  const pastSettled = past.every((m) => !books.waiting.has(m.id))
  const retry = () => void mine.refetch()
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={intl.formatMessage(dm.booksTitle)}
        description={intl.formatMessage(dm.booksLead)}
        className="mb-0"
      />
      <PlaceSection
        id="director-books-up"
        title={intl.formatMessage(dm.comingUp)}
        loading={mine.isPending || (!comingRows.length && !comingSettled)}
        error={mine.error}
        errorTitle={intl.formatMessage(dm.meetingsError)}
        onRetry={retry}
        empty={comingRows.length || !comingSettled ? undefined : intl.formatMessage(dm.noBooksComingUp)}
      >
        <BooksList rows={comingRows} label={intl.formatMessage(dm.comingUp)} />
      </PlaceSection>
      {mine.error ? null : (
        <PlaceSection
          id="director-books-past"
          title={intl.formatMessage(dmv.pastTitle, { days: back })}
          loading={mine.isPending}
          errorTitle={intl.formatMessage(dm.meetingsError)}
          onRetry={retry}
        >
          {pastRows.length ? (
            <BooksList rows={pastRows} label={intl.formatMessage(dmv.pastTitle, { days: back })} />
          ) : pastSettled ? (
            <p className="text-base text-text-2">{intl.formatMessage(dm.noBooksPast)}</p>
          ) : (
            <LoadingState rows={2} rowHeight={72} />
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:flex-col max-sm:items-stretch">
            <Button
              variant="outline"
              disabled={mine.isFetching}
              onClick={() => {
                setBack(back + STEP_DAYS)
              }}
            >
              {intl.formatMessage(dm.showEarlier)}
            </Button>
            <p className="text-sm text-muted-foreground">
              {intl.formatMessage(dmv.pastLine, {
                date: intl.formatDate(`${from}T12:00:00Z`, { dateStyle: 'long', timeZone: 'UTC' }),
              })}
            </p>
          </div>
        </PlaceSection>
      )}
      <p className="text-sm text-muted-foreground">{intl.formatMessage(dm.versionsNote)}</p>
    </div>
  )
}

/**
 * Board books (Phase 5 E08 T4, board D3): the reader's own copy of each meeting's book, from `GET /me/meetings` and each
 * meeting's `book/mine` (E03), coming up first, then the past 30 days. Show earlier meetings moves `from` back 90 days.
 * Earlier versions of a book are left to the viewer's versions menu.
 */
export function BoardBooks() {
  return (
    <CatalogueGate parts={['director', 'meetings', 'meetingPage']}>
      <Books />
    </CatalogueGate>
  )
}
