import { Link } from '@tanstack/react-router'
import { FileText } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { Button } from '@/components/ui/button'
import { titleLink } from '@/components/ui/link-styles'
import { fullName } from '@/features/meetings/shared'
import { whenIn } from '@/features/meetings/time'
import { ACTIONS, actionOf, tm, tmv, type Action } from './minutes-to-read-words'

interface Due {
  m: MeetingSummaryResponse
  action: Action
}

/**
 * "Minutes to read" in "My meetings" (flow AF1, design E06 §3's `minutes.myAction`): the draft minutes the viewer is
 * asked to review, comment on or approve, first those waiting for them; each opens the minutes page. The standard table
 * (feature updates, item 6): the meeting, its date, what is asked and "Open the minutes"; a card each on a phone.
 */
export function MinutesToRead({ meetings }: { meetings: MeetingSummaryResponse[] }) {
  const intl = useIntl()
  const due = meetings
    .map((m) => ({ m, action: actionOf(m) }))
    .filter((x): x is Due => Boolean(x.action))
    .sort((a, b) => ACTIONS.indexOf(a.action) - ACTIONS.indexOf(b.action))
  if (!due.length) return null
  const columns: DataTableColumn<Due>[] = [
    {
      id: 'meeting',
      phone: 'title',
      grow: true,
      header: intl.formatMessage(tm.colMeeting),
      cell: ({ row: { original } }) => (
        <Link to="/meetings/$meetingId/minutes" params={{ meetingId: original.m.id }} className={titleLink}>
          {fullName(intl, original.m)}
        </Link>
      ),
    },
    {
      id: 'date',
      phone: { line: 1 },
      header: intl.formatMessage(tm.colDate),
      cell: ({ row: { original } }) => (
        <span className="whitespace-nowrap">{whenIn(intl, original.m, original.m.timeZone).date}</span>
      ),
    },
    {
      id: 'asked',
      phone: { line: 2 },
      header: intl.formatMessage(tm.colAsked),
      cell: ({ row: { original } }) => (
        <span className="block sm:min-w-40">{intl.formatMessage(tm[original.action])}</span>
      ),
    },
    {
      id: 'actions',
      phone: { line: 3 },
      header: () => <span className="sr-only">{intl.formatMessage(tm.open)}</span>,
      cell: ({ row: { original } }) => (
        <Button
          variant="outline"
          size="sm"
          className="max-sm:mt-1"
          render={
            <Link
              to="/meetings/$meetingId/minutes"
              params={{ meetingId: original.m.id }}
              aria-label={intl.formatMessage(tmv.openNamed, { name: fullName(intl, original.m) })}
            />
          }
        >
          {intl.formatMessage(tm.open)}
        </Button>
      ),
    },
  ]
  return (
    <section aria-labelledby="my-minutes" className="flex flex-col gap-2">
      <h2 id="my-minutes" className="flex items-center gap-2 text-base font-semibold">
        <FileText aria-hidden="true" className="size-4" />
        {intl.formatMessage(tm.title)}
      </h2>
      <DataTable caption={intl.formatMessage(tm.title)} columns={columns} rows={due} getRowId={({ m }) => m.id} />
    </section>
  )
}
