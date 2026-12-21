import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BookOpen } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listMyMeetingsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import { upcoming } from '@/features/meetings/mine'
import { BookLine } from '@/features/meetings/page/BookCard'
import { useMyBook } from '@/features/meetings/page/my-book'
import { MY_COPY } from '@/features/meetings/page/search'
import { fullName, whenLine } from '@/features/meetings/shared'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { orgToday } from '@/lib/org-today'
import { dm, dmv } from './messages'
import { PlaceSection } from './Section'

/** How far back the list starts (`GET /me/meetings`'s own default), and each Show earlier meetings' step. */
const RECENT_DAYS = 30
const STEP_DAYS = 90

/** [days] before the organisation's [today], as `YYYY-MM-DD`. */
function daysBefore(today: string, days: number): string {
  const at = new Date(`${today}T12:00:00Z`)
  at.setUTCDate(at.getUTCDate() - days)
  return at.toISOString().slice(0, 10)
}

/** One meeting's book (board D3): the committee, the meeting and its date, the book's line and Open the book. */
function BookRow({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const mine = useMyBook(m.id)
  // No book for this reader (not among its readers, or none compiled): no row.
  if (!mine.data?.state || mine.data.state === 'NONE') return null
  const name = fullName(intl, m)
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-4 text-card-foreground max-sm:flex-col max-sm:items-stretch">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm text-muted-foreground">{m.forumName}</span>
        <h3 className="text-lg font-semibold" dir="auto">
          {m.label ?? m.title ?? m.forumName}
        </h3>
        <p className="text-base text-text-2">{whenLine(intl, m)}</p>
        <BookLine mine={mine.data} className="flex flex-col gap-0.5 text-base" />
      </div>
      {mine.data.state === 'READY' ? (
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

function BooksList({ meetings, label }: { meetings: MeetingSummaryResponse[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-col gap-2.5">
      {meetings.map((m) => (
        <BookRow key={m.id} meeting={m} />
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
        loading={mine.isPending}
        error={mine.error}
        errorTitle={intl.formatMessage(dm.meetingsError)}
        onRetry={retry}
        empty={coming.length ? undefined : intl.formatMessage(dm.noBooksComingUp)}
      >
        <BooksList meetings={coming} label={intl.formatMessage(dm.comingUp)} />
      </PlaceSection>
      {mine.error ? null : (
        <PlaceSection
          id="director-books-past"
          title={intl.formatMessage(dmv.pastTitle, { days: back })}
          loading={mine.isPending}
          errorTitle={intl.formatMessage(dm.meetingsError)}
          onRetry={retry}
        >
          {past.length ? (
            <BooksList meetings={past} label={intl.formatMessage(dmv.pastTitle, { days: back })} />
          ) : (
            <p className="text-base text-text-2">{intl.formatMessage(dm.noBooksPast)}</p>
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
