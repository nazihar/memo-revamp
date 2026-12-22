import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ClipboardCheck, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  listClassificationLevelsOptions,
  listForumReviewRoomsOptions,
  listMyReviewRoomsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { createMeeting, startAgenda } from '@/api/generated/sdk.gen'
import type { ForumResponse, ForumRoomResponse, MeetingRequest, MyRoomResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { all, atMost, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast-context'
import { triages } from '@/features/forums/submissions'
import { joinLocal } from '@/features/meetings/time'
import { fieldCode, useKeyedWrite } from '@/features/voting/data'
import { newIdempotencyKey } from '@/lib/idempotency'
import { isoDay, orgToday, orgTodayDate } from '@/lib/org-today'
import { usePhone } from '@/lib/use-media-query'
import { officerOf, refreshRooms, zoned } from './data'
import { rm, rmv } from './messages'
import { longWhen, shortWhen, STATE_TONE, STATE_WORDS, until } from './words'

type List = 'open' | 'drafts' | 'closed'

const LIST_STATES: Record<List, ForumRoomResponse['state'][]> = {
  open: ['OPEN'],
  drafts: ['DRAFT'],
  closed: ['CLOSED', 'WITHDRAWN'],
}

const MAX_TITLE = 200

/**
 * The committee's Review rooms tab (Phase 5 E09 T6, board R1). For its officers: Open, Drafts and Closed (withdrawn
 * rooms with the closed) as the list's filter, each room with its number and title, state, when it closes, its invitees
 * and how many have signed off; New review room (secretaries and `forums.manage`) creates a draft and opens it. For a
 * member: the open rooms they are invited to, each with what waits for them and Review; with none, a line that reveals
 * nothing (owner, Q6).
 */
export function RoomsTab({ forum }: { forum: ForumResponse }) {
  const intl = useIntl()
  const officer = officerOf(forum)
  const rooms = useQuery(listForumReviewRoomsOptions({ path: { forumId: forum.id } }))
  const mine = useQuery({ ...listMyReviewRoomsOptions(), enabled: !officer })
  if (rooms.isPending) return <LoadingState rows={2} />
  if (rooms.isError)
    return (
      <ErrorState title={intl.formatMessage(rm.listFailed)} error={rooms.error} onRetry={() => void rooms.refetch()} />
    )
  if (!officer) {
    // Until the person's own rooms answer, what waits for them is not known: not "Nothing waiting" (review N11).
    if (mine.isPending) return <LoadingState rows={2} />
    return <MemberRooms rooms={rooms.data.rooms} mine={mine.data?.rooms ?? []} committee={forum.name} />
  }
  return <OfficerRooms forum={forum} rooms={rooms.data.rooms} />
}

function OfficerRooms({ forum, rooms }: { forum: ForumResponse; rooms: ForumRoomResponse[] }) {
  const intl = useIntl()
  const phone = usePhone()
  const [list, setList] = useState<List>('open')
  const [creating, setCreating] = useState(false)
  const count = (l: List) => rooms.filter((r) => LIST_STATES[l].includes(r.state)).length
  const shown = rooms.filter((r) => LIST_STATES[list].includes(r.state))
  const empty = { open: rm.emptyOpen, drafts: rm.emptyDrafts, closed: rm.emptyClosed }[list]
  const columns: DataTableColumn<ForumRoomResponse>[] = [
    {
      id: 'room',
      phone: 'title',
      header: intl.formatMessage(rm.colRoom),
      cell: ({ row }) => <RoomName room={row.original} />,
    },
    {
      id: 'state',
      phone: 'badge',
      header: intl.formatMessage(rm.colState),
      cell: ({ row }) => (
        <Badge tone={STATE_TONE[row.original.state]}>{intl.formatMessage(STATE_WORDS[row.original.state])}</Badge>
      ),
    },
    {
      id: 'when',
      phone: 'meta',
      header: intl.formatMessage(rm.colWhen),
      cell: ({ row }) => whenWords(intl, row.original),
    },
    {
      id: 'invitees',
      phone: { line: 2 },
      header: intl.formatMessage(rm.colInvitees),
      cell: ({ row }) => intl.formatNumber(row.original.invitees ?? 0),
    },
    {
      id: 'signOffs',
      phone: { line: 2 },
      header: intl.formatMessage(rm.colSignOffs),
      cell: ({ row }) =>
        // A draft has none; forums.manage alone (no seat) is not told how many signed off (review B1).
        row.original.state === 'DRAFT' || row.original.signedOff == null
          ? '—'
          : intl.formatMessage(rmv.signedOf, { signed: row.original.signedOff, of: row.original.invitees ?? 0 }),
    },
  ]
  return (
    <div className="flex flex-col gap-4">
      <Tabs
        value={list}
        onValueChange={(v) => {
          setList(v as List)
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList
            look={phone ? 'pills' : 'segmented'}
            activateOnFocus={false}
            aria-label={intl.formatMessage(rm.which)}
          >
            <TabsTrigger value="open">{intl.formatMessage(rmv.listOpen, { count: count('open') })}</TabsTrigger>
            <TabsTrigger value="drafts">{intl.formatMessage(rmv.listDrafts, { count: count('drafts') })}</TabsTrigger>
            <TabsTrigger value="closed">{intl.formatMessage(rmv.listClosed, { count: count('closed') })}</TabsTrigger>
          </TabsList>
          {triages(forum) && forum.status === 'ACTIVE' ? (
            <Button
              onClick={() => {
                setCreating(true)
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(rm.newRoom)}
            </Button>
          ) : null}
        </div>
      </Tabs>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rm.lead)}</p>
      <DataTable
        caption={intl.formatMessage(rmv.caption, { name: forum.name })}
        columns={columns}
        rows={shown}
        getRowId={(row) => row.meetingId}
        state="ready"
        empty={<EmptyState icon={ClipboardCheck} title={intl.formatMessage(empty)} />}
      />
      {creating ? (
        <CreateRoomDialog
          forum={forum}
          onClose={() => {
            setCreating(false)
          }}
        />
      ) : null}
    </div>
  )
}

/** "MCC R2/2026" (or "Draft") as the link to the room, and its title under it. */
function RoomName({ room }: { room: ForumRoomResponse }) {
  const intl = useIntl()
  return (
    <span className="flex flex-col gap-0.5">
      <Link
        to="/meetings/$meetingId"
        params={{ meetingId: room.meetingId }}
        className={room.label ? 'w-fit font-mono font-medium hover:underline' : 'w-fit font-medium hover:underline'}
      >
        {room.label ?? intl.formatMessage(rm.draftName)}
      </Link>
      {room.title ? (
        <span className="text-xs text-muted-foreground" dir="auto">
          {room.title}
        </span>
      ) : null}
    </span>
  )
}

/** "Closes Thu 26 Nov 2026, 17:00 Dhaka time": on the room's clock, with its city (review S14). */
function whenWords(intl: ReturnType<typeof useIntl>, room: ForumRoomResponse): string {
  const when = () => zoned(intl, longWhen(intl, room.closesAt, room.timeZone), room.timeZone)
  switch (room.state) {
    case 'DRAFT':
      return intl.formatMessage(rm.notNumbered)
    case 'OPEN':
      return intl.formatMessage(rmv.closes, { when: when() })
    case 'WITHDRAWN':
      return intl.formatMessage(rm.stateWITHDRAWN)
    default:
      return intl.formatMessage(rmv.closedAt, { when: when() })
  }
}

/** A member's rooms (board R1, `viewer` member): the open rooms they are invited to, with what waits and Review. */
function MemberRooms({
  rooms,
  mine,
  committee,
}: {
  rooms: ForumRoomResponse[]
  mine: MyRoomResponse[]
  committee: string
}) {
  const intl = useIntl()
  const open = rooms.filter((r) => r.state === 'OPEN')
  if (!open.length) return <EmptyState icon={ClipboardCheck} title={intl.formatMessage(rm.emptyMember)} />
  return (
    <ul aria-label={intl.formatMessage(rm.forYou)} className="flex flex-col gap-2.5">
      {open.map((r) => {
        const pending = mine.find((m) => m.meetingId === r.meetingId)?.pending ?? 0
        const name = r.label ?? r.title ?? ''
        return (
          <li
            key={r.meetingId}
            className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3.5 text-card-foreground max-sm:flex-col max-sm:items-stretch"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap gap-x-1.5 text-meta text-muted-foreground">
                {r.label ? <span className="font-mono">{r.label}</span> : null}
                {r.label ? <span aria-hidden="true" className="before:content-['·']" /> : null}
                <span>{committee}</span>
              </span>
              <span className="text-base leading-[22px] font-semibold" dir="auto">
                {r.title}
              </span>
              <span className="text-meta text-muted-foreground">
                {intl.formatMessage(rmv.pendingLine, {
                  count: pending,
                  when: zoned(intl, shortWhen(intl, r.closesAt, r.timeZone), r.timeZone),
                  relative: until(intl, r.closesAt),
                })}
              </span>
            </span>
            <Button
              aria-label={intl.formatMessage(rmv.reviewAria, { name })}
              render={<Link to="/meetings/$meetingId" params={{ meetingId: r.meetingId }} />}
            >
              {intl.formatMessage(rm.review)}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}

/** Three days from today at 17:00, the closing time a new room starts with (board R1's example; the type caps it). */
function defaultClose(): { date: string; time: string } {
  const d = orgTodayDate()
  d.setDate(d.getDate() + 3)
  return { date: isoDay(d), time: '17:00' }
}

/**
 * New review room (board R1, `create`): the title, the classification (the committee's level or higher) and when it
 * closes on the organisation's clock: no zone is sent, and the server gives the room the organisation's, as for a
 * meeting left on it (review S8), never the browser's. Creates the draft with its one section, For review, and opens
 * its page; a section that failed to start is said so, and the page offers to start it (review S9).
 */
export function CreateRoomDialog({ forum, onClose }: { forum: ForumResponse; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const write = useKeyedWrite()
  const levels = useQuery(listClassificationLevelsOptions())
  const floor = levels.data?.find((l) => l.id === forum.classificationId)
  const choices = (levels.data ?? []).filter((l) => !floor || l.rank >= floor.rank).sort((a, b) => a.rank - b.rank)
  const start = defaultClose()
  const form = useAppForm({ defaultValues: { title: '', classificationId: '', date: start.date, time: start.time } })
  return (
    <FormDialog
      size="list"
      form={form}
      title={intl.formatMessage(rm.newRoom)}
      description={intl.formatMessage(rm.createLead)}
      submitLabel={intl.formatMessage(rm.createSubmit)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        const body: MeetingRequest = {
          kind: 'REVIEW',
          title: value.title.trim(),
          closesAt: joinLocal(value.date, value.time),
          ...(value.classificationId ? { classificationId: value.classificationId } : {}),
        }
        try {
          const created = await write([forum.id, body], (key) =>
            createMeeting({
              path: { forumId: forum.id },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
          )
          // A room's agenda is its one section, For review: started at once, so matters can be added on its page.
          const started = await startAgenda({
            path: { meetingId: created.data.id },
            headers: { 'Idempotency-Key': newIdempotencyKey() },
            body: { from: 'TEMPLATE' },
            throwOnError: true,
          }).then(
            () => true,
            () => false,
          )
          await refreshRooms(queryClient, { meetingId: created.data.id, forumId: forum.id })
          toast.show(intl.formatMessage(started ? rm.created : rm.createdNotStarted), started ? 'success' : 'error')
          onClose()
          void navigate({ to: '/meetings/$meetingId', params: { meetingId: created.data.id } })
          return undefined
        } catch (problem) {
          if (fieldCode(problem, 'title')) return { fields: { title: intl.formatMessage(rm.titleRequired) } }
          if (fieldCode(problem, 'closesAt')) return { fields: { date: intl.formatMessage(rm.refusedRange) } }
          if (fieldCode(problem, 'classificationId')) {
            return { fields: { classificationId: intl.formatMessage(rm.classificationHint) } }
          }
          if (isProblem(problem) && problem.status === 403) return intl.formatMessage(rm.notSecretary)
          return intl.formatMessage(rm.refusedFailed)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="title" validators={{ onDynamic: all(required, atMost(MAX_TITLE)) }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(rm.title)}
            hint={intl.formatMessage(rm.titleHint)}
            required
            dir="auto"
          />
        )}
      </form.AppField>
      <form.AppField name="classificationId">
        {(field) => (
          <field.SelectField
            label={intl.formatMessage(rm.classification)}
            hint={intl.formatMessage(rm.classificationHint)}
            options={[
              { value: '', label: floor?.name ?? intl.formatMessage(rm.classification) },
              ...choices.filter((l) => l.id !== floor?.id).map((l) => ({ value: l.id, label: l.name })),
            ]}
          />
        )}
      </form.AppField>
      <ClosesRow
        date={
          <form.AppField name="date" validators={{ onDynamic: required }}>
            {(field) => <field.DateField label={intl.formatMessage(rm.closesOn)} required min={orgToday()} />}
          </form.AppField>
        }
        time={
          <form.AppField name="time" validators={{ onDynamic: required }}>
            {(field) => <field.TimeField label={intl.formatMessage(rm.at)} required />}
          </form.AppField>
        }
        hint={intl.formatMessage(rm.createZone)}
      />
    </FormDialog>
  )
}

/** "Closes on" and "At", side by side, with the clock and the range under them. */
export function ClosesRow({ date, time, hint }: { date: ReactNode; time: ReactNode; hint: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr]">
        {date}
        {time}
      </div>
      <p className="text-meta text-muted-foreground">{hint}</p>
    </div>
  )
}
