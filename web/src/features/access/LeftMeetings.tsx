import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { listLeftMeetingsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { passOnMeeting } from '@/api/generated/sdk.gen'
import type { LeftMeetingResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { RowActions } from '@/components/page/RowActions'
import { Button } from '@/components/ui/button'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { whenIn } from '@/features/meetings/time'

const m = defineMessages({
  date: { id: 'access.leftMeetings.date', defaultMessage: 'Date' },
  people: { id: 'access.leftMeetings.people', defaultMessage: 'People invited' },
  nobody: { id: 'access.leftMeetings.nobody', defaultMessage: 'Nobody is invited, so it can’t be passed on.' },
  actions: { id: 'access.leftMeetings.actions', defaultMessage: 'Actions' },
  passOn: { id: 'access.leftMeetings.passOn', defaultMessage: 'Pass it on' },
  dialogTitle: { id: 'access.leftMeetings.dialogTitle', defaultMessage: 'Pass the meeting on' },
  newOrganiser: { id: 'access.leftMeetings.newOrganiser', defaultMessage: 'New organiser' },
  search: { id: 'access.leftMeetings.search', defaultMessage: 'Search the people invited' },
  noneFound: { id: 'access.leftMeetings.noneFound', defaultMessage: 'Nobody found.' },
  notPossible: { id: 'access.leftMeetings.notPossible', defaultMessage: 'Not possible for this person' },
  done: { id: 'access.leftMeetings.done', defaultMessage: 'The meeting is passed on. The new organiser is told.' },
  changed: {
    id: 'access.leftMeetings.changed',
    defaultMessage: 'The meeting changed meanwhile. Close this to see the list as it is now.',
  },
  failed: { id: 'access.leftMeetings.failed', defaultMessage: 'That did not work. Try again.' },
})

const mv = defineMessages<{
  title: { count: number }
  lead: { name: string }
  passOnOf: { date: string }
  meetingOn: { date: string; time: string }
}>({
  title: { id: 'access.leftMeetings.title', defaultMessage: 'Meetings without an organiser ({count})' },
  lead: {
    id: 'access.leftMeetings.lead',
    defaultMessage: '{name} can no longer run these. Pass each one to someone who is invited.',
  },
  passOnOf: { id: 'access.leftMeetings.passOnOf', defaultMessage: 'Pass it on: the meeting on {date}' },
  meetingOn: { id: 'access.leftMeetings.meetingOn', defaultMessage: 'Meeting on {date}, {time}' },
})

/**
 * "Meetings without an organiser" on the page of someone whose account is closed or who lost the clearance for them
 * (memo-meeting board 7, ADR-0085): the date and the people invited of each meeting they can no longer run, and nothing
 * else of it, with Pass it on to someone invited. Nothing shows while there is none, or before that is known.
 */
export default function LeftMeetings({ userId, name }: { userId: string; name: string }) {
  const intl = useIntl()
  const left = useQuery(listLeftMeetingsOptions({ path: { userId } }))
  const [passing, setPassing] = useState<LeftMeetingResponse>()
  if (!left.isError && !left.data?.length) return null
  const columns: DataTableColumn<LeftMeetingResponse>[] = [
    {
      id: 'date',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(m.date),
      cell: ({ row }) => {
        const { date, times } = whenIn(intl, row.original, row.original.timeZone)
        return (
          <span>
            <span className="font-medium">{date}</span>
            <span className="block text-xs text-muted-foreground">{times}</span>
          </span>
        )
      },
    },
    {
      id: 'people',
      grow: true,
      header: intl.formatMessage(m.people),
      cell: ({ row }) =>
        row.original.people.length
          ? intl.formatList(row.original.people.map((p) => p.name))
          : intl.formatMessage(m.nobody),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(m.actions)}</span>,
      cell: ({ row }) =>
        row.original.people.length ? (
          <RowActions>
            <Button
              variant="outline"
              size="sm"
              aria-label={intl.formatMessage(mv.passOnOf, {
                date: whenIn(intl, row.original, row.original.timeZone).date,
              })}
              onClick={() => {
                setPassing(row.original)
              }}
            >
              {intl.formatMessage(m.passOn)}
            </Button>
          </RowActions>
        ) : null,
    },
  ]
  const title = intl.formatMessage(mv.title, { count: left.data?.length ?? 0 })
  return (
    <section aria-labelledby="user-left-meetings" className="mt-6">
      <h2 id="user-left-meetings" className="text-base font-semibold">
        {title}
      </h2>
      <p className="mb-2 text-sm text-muted-foreground">{intl.formatMessage(mv.lead, { name })}</p>
      <DataTable
        caption={title}
        columns={columns}
        rows={left.data ?? []}
        getRowId={(meeting) => meeting.meetingId}
        state={left.isError ? 'error' : 'ready'}
        error={{ error: left.error, onRetry: () => void left.refetch() }}
      />
      {passing ? (
        <PassOnDialog
          userId={userId}
          meeting={passing}
          onClose={() => {
            setPassing(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

function PassOnDialog({
  userId,
  meeting,
  onClose,
}: {
  userId: string
  meeting: LeftMeetingResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: { userId: '' } })
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: listLeftMeetingsOptions({ path: { userId } }).queryKey })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.dialogTitle)}
      description={intl.formatMessage(mv.meetingOn, {
        date: whenIn(intl, meeting, meeting.timeZone).date,
        time: intl.formatTime(meeting.startsAt, { timeZone: meeting.timeZone, hour: 'numeric', minute: '2-digit' }),
      })}
      submitLabel={intl.formatMessage(m.passOn)}
      saved={intl.formatMessage(m.done)}
      problemMessage={(problem) => {
        if (!isProblem(problem)) return intl.formatMessage(m.failed)
        if (problem.errors?.some((e) => e.field === 'userId')) {
          return { fields: { userId: intl.formatMessage(m.notPossible) } }
        }
        // 404: the organiser can run it again, or someone passed it on. The list is read again once this has been read.
        return intl.formatMessage([404, 409, 412].includes(problem.status ?? 0) ? m.changed : m.failed)
      }}
      onSubmit={async (values) => {
        await passOnMeeting({
          path: { userId, meetingId: meeting.meetingId },
          headers: { 'If-Match': `"${String(meeting.version)}"` },
          body: { userId: values.userId },
          throwOnError: true,
        })
      }}
      onClose={() => {
        // Only now: with the last meeting gone the whole section goes, and this dialog with it before it could say so.
        void reload()
        onClose()
      }}
    >
      <form.AppField name="userId" validators={{ onDynamic: required }}>
        {(field) => (
          <field.ComboboxField
            label={intl.formatMessage(m.newOrganiser)}
            required
            options={meeting.people.map((p) => ({
              value: p.userId,
              label: p.name,
              ...(p.possible ? {} : { detail: intl.formatMessage(m.notPossible), disabled: true }),
            }))}
            searchLabel={intl.formatMessage(m.search)}
            emptyText={intl.formatMessage(m.noneFound)}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
