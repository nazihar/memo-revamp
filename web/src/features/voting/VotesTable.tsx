import { Link } from '@tanstack/react-router'
import { Clock3, Vote } from 'lucide-react'
import { useIntl, type IntlShape } from 'react-intl'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Count } from '@/components/ui/count'
import { titleLink } from '@/components/ui/link-styles'
import { cityOf, viewerZone } from '@/features/meetings/time'
import { formWords, untilWords, useVotesWaiting, type VoteRow } from './votes-waiting'
import { wm, wmv } from './votes-waiting-messages'

/**
 * "Votes waiting for you" on Meetings (Phase 5 E05 T9; the standard table since the feature updates, item 6): the vote
 * (its title a link, the number and committee under it), its type, how many motions, when it closes in the person's own
 * time zone, and Vote; a card per vote on a phone. Most pressing first; a vote open in a meeting now has an amber badge
 * and the filled Vote. Nothing at all while none waits (or while it loads).
 */
export function VotesTable() {
  const intl = useIntl()
  const { rows } = useVotesWaiting()
  if (!rows.length) return null
  const zone = intl.timeZone ?? viewerZone()
  return (
    <section aria-labelledby="votes-waiting" className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center gap-2">
        <Vote aria-hidden="true" className="size-4 shrink-0" />
        <h2 id="votes-waiting" className="text-base font-semibold">
          {intl.formatMessage(wm.title)}
        </h2>
        <Count aria-hidden="true">{intl.formatNumber(rows.length)}</Count>
        <span className="sr-only">{intl.formatMessage(wmv.count, { count: rows.length })}</span>
      </div>
      <DataTable
        caption={intl.formatMessage(wm.title)}
        columns={columnsOf(intl, zone)}
        rows={rows}
        getRowId={(row) => row.key}
        note={intl.formatMessage(wmv.footer, { city: cityOf(zone) })}
      />
    </section>
  )
}

function columnsOf(intl: IntlShape, zone: string): DataTableColumn<VoteRow>[] {
  return [
    {
      id: 'vote',
      phone: 'title',
      grow: true,
      header: intl.formatMessage(wm.colVote),
      cell: ({ row: { original: row } }) => (
        <span className="flex flex-col gap-0.5">
          <span dir="auto">
            <Link
              to="/meetings/$meetingId"
              params={{ meetingId: row.meetingId }}
              search={row.search}
              className={titleLink}
            >
              {row.title}
            </Link>
          </span>
          {row.meeting ? (
            <span className="text-xs font-normal text-muted-foreground">
              {row.meeting.label
                ? intl.formatMessage(wmv.dot, { first: row.meeting.label, second: row.meeting.forumName })
                : row.meeting.forumName}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'type',
      phone: { line: 1 },
      header: intl.formatMessage(wm.colType),
      cell: ({ row: { original: row } }) => (
        // Room for one line where the window has it, two below.
        <span className="block sm:min-w-28 xl:min-w-40">
          <Badge tone={row.urgent ? 'warn' : 'muted'} {...(row.urgent ? { icon: Clock3 } : {})}>
            {formWords(intl, row)}
          </Badge>
        </span>
      ),
    },
    {
      id: 'motions',
      phone: { line: 1 },
      header: intl.formatMessage(wm.colMotions),
      cell: ({ row: { original: row } }) => (
        <span className="whitespace-nowrap">{intl.formatMessage(wmv.motions, { count: row.lines.length })}</span>
      ),
    },
    {
      id: 'closes',
      phone: { line: 2 },
      header: intl.formatMessage(wm.colCloses),
      cell: ({ row: { original: row } }) => {
        if (row.urgent) return <span className="block sm:min-w-40 xl:min-w-52">{intl.formatMessage(wm.openNow)}</span>
        if (!row.deadline) return null
        return (
          <span className="flex flex-col gap-0.5 sm:min-w-40 xl:min-w-52 max-sm:flex-row max-sm:flex-wrap max-sm:gap-x-1">
            <span>{closesAt(intl, row.deadline, zone)}</span>
            <span className="text-xs text-muted-foreground max-sm:before:content-['·_']">
              {untilWords(intl, row.deadline)}
            </span>
          </span>
        )
      },
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(wm.vote)}</span>,
      cell: ({ row: { original: row } }) => (
        <Button
          variant={row.urgent ? 'default' : 'outline'}
          size="sm"
          aria-label={intl.formatMessage(wmv.voteAria, { title: row.title })}
          render={<Link to="/meetings/$meetingId" params={{ meetingId: row.meetingId }} search={row.search} />}
        >
          {intl.formatMessage(wm.vote)}
        </Button>
      ),
    },
  ]
}

/** "Thu, 26 Nov 2026, 5:00 PM", on the reader's own clock. */
function closesAt(intl: IntlShape, at: string, zone: string): string {
  return intl.formatDate(at, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
  })
}
