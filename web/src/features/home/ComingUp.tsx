import type { UseQueryResult } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { PageSection, SECTION_BOX, SECTION_ROW, SectionLink } from '@/components/page/PageSection'
import { cn } from '@/lib/utils'
import { hm } from './home-messages'
import { meetingDay, meetingName, meetingTime, placeOf } from './meetings'
import { ReadError } from './states'

/** How many meetings Home names. */
const SHOWN = 3

/** "Coming up": the next meetings, when, what and where. Left out when none is planned. */
export function ComingUp({
  query,
  meetings,
}: {
  query: UseQueryResult<MeetingSummaryResponse[]>
  meetings: MeetingSummaryResponse[]
}) {
  const intl = useIntl()
  const failed = query.isError && !query.data
  if (!failed && !meetings.length) return null
  return (
    <PageSection
      id="home-coming"
      title={intl.formatMessage(hm.comingUp)}
      link={<SectionLink to="/me/meetings">{intl.formatMessage(hm.allMeetings)}</SectionLink>}
    >
      {failed ? (
        <ReadError
          title={intl.formatMessage(hm.meetingsFailed)}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <ul className={SECTION_BOX}>
          {meetings.slice(0, SHOWN).map((m) => (
            <Row key={m.id} meeting={m} />
          ))}
        </ul>
      )}
    </PageSection>
  )
}

function Row({ meeting: m }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const place = placeOf(intl, m)
  return (
    <li
      className={cn(
        SECTION_ROW,
        'relative grid items-center gap-x-3 gap-y-0.5 px-4 py-2.5 hover:bg-accent sm:grid-cols-[7rem_minmax(0,1fr)]',
      )}
    >
      <time dateTime={m.startsAt} className="text-meta text-muted-foreground">
        {meetingTime(intl, m, m.startsAt, meetingDay(intl, m, { weekday: 'short', day: 'numeric', month: 'short' }))}
      </time>
      <span className="flex min-w-0 flex-col gap-0.5">
        <Link
          to="/meetings/$meetingId"
          params={{ meetingId: m.id }}
          className="truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
        >
          <bdi>{meetingName(m)}</bdi>
        </Link>
        {place ? <span className="truncate text-xs text-muted-foreground">{place}</span> : null}
      </span>
    </li>
  )
}
