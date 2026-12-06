import { useQuery } from '@tanstack/react-query'
import { ChevronDown, UserCheck } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getMeetingAgendaOptions,
  getMeetingAttendanceOptions,
  getMeetingDeclarationRegisterOptions,
  getMeetingQuorumOptions,
  getMeetingRsvpsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { AttendanceResponse, MeetingDeclarationRegisterResponse, MeetingResponse } from '@/api/generated/types.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { FormDialog } from '@/components/ui/form-dialog'
import { Table, TableBody, TableHead, TableHeader, TableRow, TableRowHead, TableCell } from '@/components/ui/table'
import { meetingName } from '@/features/meetings/shared'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { ROOM_HEADING } from '../page/room'
import { CorrectDialog, EntryDialog } from './EntryDialogs'
import { am, amv } from './messages'
import {
  agendaItems,
  attendanceRefusal,
  clock,
  eventWords,
  itemTitle,
  itemWords,
  lateWords,
  LIVE_REFRESH_MS,
  modesFor,
  roleWords,
  stateWords,
  type AgendaItem,
  type AttendanceEvent,
  type Context,
  type Kind,
  type Mode,
  type Person,
} from './words'
import { useAttendanceWrites, type Entry } from './writes'

type Opened =
  | { kind: 'entry'; person: Person; kinds: Kind[] }
  | { kind: 'correct'; person: Person }
  | { kind: 'bulk'; groups: { mode: Mode; userIds: string[] }[] }

/**
 * The attendance register (flow X1, Phase 4 E05 T8) on the meeting page's "Attendance" tab for its officers, from the
 * start of the meeting: "Now: item n" (the item in progress, which labels every arrival and departure and drives the
 * per-item quorum), "Mark everyone who said yes as present", then the members (each alternate standing in under the
 * member they replace) and the people in attendance, each with where they are in words and one-press arrivals and
 * departures recording "now"; "⋯" offers another time, a change to online or in person, stepping out for the item in
 * progress, and "Correct an entry…" (X2). Once the meeting is held every entry is a correction with a reason, until the
 * minutes are approved; then the register only reads. The chair reads it without recording.
 *
 * Redesign E09 T6 (design §4.3, the `Meeting` boards): a table in a card on desktop, one card per person on phones
 * (Rules §6: lists, not tables), the room's 44 px buttons kept; "Declared an interest in item n" on a person's row from
 * the meeting's declaration register, for the items other than the one in progress (which says "this item").
 */
export function AttendancePanel({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const titleId = useId()
  const phone = usePhone()
  const path = { path: { meetingId: m.id } }
  const live = m.status === 'IN_PROGRESS'
  const register = useQuery({ ...getMeetingAttendanceOptions(path), refetchInterval: live ? LIVE_REFRESH_MS : false })
  const agenda = useQuery(getMeetingAgendaOptions(path))
  // The meeting's declarations, for "Declared an interest in item n"; a reader the server refuses simply gets no lines.
  const declarations = useQuery(getMeetingDeclarationRegisterOptions(path))
  const canRecord = register.data?.canRecord ?? false
  const replies = useQuery({ ...getMeetingRsvpsOptions(path), enabled: live && canRecord })
  const itemId = register.data?.itemInProgress?.itemId
  const itemQuorum = useQuery({
    ...getMeetingQuorumOptions({ ...path, query: { itemId: itemId ?? '' } }),
    enabled: live && itemId != null,
    refetchInterval: LIVE_REFRESH_MS,
  })
  const writes = useAttendanceWrites(m.id)
  const [opened, setOpened] = useState<Opened>()
  const [refusal, setRefusal] = useState<string>()
  const [done, setDone] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  // After a change, focus goes to the person's state line (their buttons change under the pointer).
  const focusUser = useRef<string | undefined>(undefined)
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const user = focusUser.current
    if (!user) return
    const target = panelRef.current?.querySelector<HTMLElement>(`[data-state-of="${CSS.escape(user)}"]`)
    if (target) {
      target.focus()
      focusUser.current = undefined
    }
  })

  if (register.isPending) return <LoadingState rows={5} />
  if (register.isError) return <ErrorState error={register.error} onRetry={() => void register.refetch()} />
  const data = register.data
  const items = agendaItems(agenda.data)
  const people = data.people ?? []
  const events = data.events ?? []
  const ctx: Context = { items, timeZone: m.timeZone, events }
  const recording = data.canRecord
  const correcting = data.correcting

  // Who declared an interest in the item in progress, from its quorum's seats (a recused officer gets no seats).
  const recusedNow = new Set<string>()
  for (const seat of itemQuorum.data?.seats ?? []) {
    if (!seat.recused) continue
    recusedNow.add(seat.holder.userId)
    if (seat.filledBy) recusedNow.add(seat.filledBy.userId)
  }
  for (const p of people) {
    if (p.standingInFor && recusedNow.has(p.standingInFor.userId)) recusedNow.add(p.userId)
  }

  const run = async (person: Person | undefined, action: () => Promise<unknown>, success: string) => {
    if (busy) return
    setBusy(true)
    setRefusal(undefined)
    setDone(undefined)
    try {
      await action()
      setDone(success)
      focusUser.current = person?.userId
    } catch (problem) {
      setRefusal(attendanceRefusal(intl, problem, person?.name))
    } finally {
      setBusy(false)
    }
  }

  const quick = (person: Person, entry: Entry, success: string) => {
    void run(person, () => writes.record(person, entry), success)
  }

  // "Everyone who said yes": expected people whose reply for the current times is yes, in the way they said.
  const expected = new Set(people.filter((p) => p.state === 'EXPECTED').map((p) => p.userId))
  const yes = (replies.data?.people ?? []).filter(
    (r) => expected.has(r.userId) && !r.stale && (r.answer === 'IN_PERSON' || r.answer === 'REMOTE'),
  )
  const offered = modesFor(m.mode)
  const groups = offered
    .map((mode) => ({ mode, userIds: yes.filter((r) => r.answer === mode).map((r) => r.userId) }))
    .filter((g) => g.userIds.length > 0)
  const yesCount = groups.reduce((n, g) => n + g.userIds.length, 0)

  const members = ordered(people.filter((p) => p.capacity === 'MEMBER' || p.capacity === 'ALTERNATE'))
  const others = people.filter((p) => p.capacity === 'GUEST' || p.capacity === 'ATTENDEE')

  const rowProps: RowProps = {
    meeting: m,
    ctx,
    people,
    recording,
    live,
    correcting,
    busy,
    itemInProgress: itemId,
    recusedNow,
    declared: declaredItems(declarations.data),
    onQuick: quick,
    onOpen: setOpened,
  }

  return (
    <section ref={panelRef} aria-labelledby={titleId} className="flex flex-col gap-4 text-room">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={titleId} className={ROOM_HEADING}>
          {intl.formatMessage(amv.registerTitle, { name: meetingName(m) })}
        </h2>
        {live ? (
          <NowItem
            data={data}
            items={items}
            canChange={recording}
            busy={busy}
            onChange={(item) =>
              void run(
                undefined,
                () => writes.progress(item.id),
                intl.formatMessage(amv.nowDone, {
                  item: itemTitle(intl, item),
                }),
              )
            }
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        {correcting && recording ? <p>{intl.formatMessage(am.correctingHint)}</p> : null}
        {!recording && (m.status === 'MINUTES_APPROVED' || m.status === 'CLOSED') ? (
          <p>{intl.formatMessage(am.frozenHint)}</p>
        ) : null}
        <p>
          {intl.formatMessage(amv.countsLine, {
            inPerson: data.counts.inPerson,
            remote: data.counts.remote,
            apologies: data.counts.apologies,
            expected: data.counts.expected,
            left: data.counts.left,
            absent: data.counts.absent,
          })}
        </p>
      </div>
      {refusal ? (
        <p
          role="alert"
          className="rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-sm text-status-danger-fg"
        >
          {refusal}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {done}
      </p>
      {live && recording && yesCount > 0 ? (
        <div>
          <Button
            size="room"
            className="h-auto whitespace-normal"
            disabled={busy}
            onClick={() => {
              setOpened({ kind: 'bulk', groups })
            }}
          >
            <UserCheck aria-hidden="true" />
            {intl.formatMessage(amv.bulkAction, { count: yesCount })}
          </Button>
        </div>
      ) : null}
      <Group title={intl.formatMessage(am.groupMembers)} rows={members} phone={phone} {...rowProps} />
      {others.length ? (
        <Group title={intl.formatMessage(am.groupOthers)} rows={others} phone={phone} {...rowProps} />
      ) : null}
      <History events={events} people={people} ctx={ctx} open={historyOpen} onOpenChange={setHistoryOpen} />
      {opened?.kind === 'bulk' ? (
        <BulkDialog
          groups={opened.groups}
          onSubmit={async () => {
            try {
              await writes.arrivals(opened.groups)
              setDone(intl.formatMessage(amv.bulkDone, { count: yesCount }))
              return undefined
            } catch (problem) {
              return attendanceRefusal(intl, problem)
            }
          }}
          onClose={() => {
            setOpened(undefined)
          }}
        />
      ) : null}
      {opened?.kind === 'entry' ? (
        <EntryDialog
          meeting={m}
          person={opened.person}
          kinds={opened.kinds}
          items={items}
          correcting={correcting}
          record={writes.record}
          onDone={() => {
            setDone(intl.formatMessage(am.recorded))
            focusUser.current = opened.person.userId
          }}
          onClose={() => {
            setOpened(undefined)
          }}
        />
      ) : null}
      {opened?.kind === 'correct' ? (
        <CorrectDialog
          meeting={m}
          person={opened.person}
          events={correctable(events, opened.person)}
          items={items}
          correcting={correcting}
          voidEntry={writes.voidEntry}
          record={writes.record}
          onDone={() => {
            setDone(intl.formatMessage(am.corrected))
            focusUser.current = opened.person.userId
            // The corrected entry shows at once, struck through with the reason, in the history.
            setHistoryOpen(true)
          }}
          onClose={() => {
            setOpened(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/** The person's entries that can be corrected: not voided, newest first. */
function correctable(events: AttendanceEvent[], person: Person): AttendanceEvent[] {
  return events.filter((e) => e.userId === person.userId && e.kind !== 'VOIDED' && !e.voided).reverse()
}

/** The members, each alternate standing in right after the member they replace. */
function ordered(people: Person[]): Person[] {
  const out: Person[] = []
  const placed = new Set<string>()
  for (const p of people) {
    if (p.capacity === 'ALTERNATE' && p.standingInFor && people.some((x) => x.userId === p.standingInFor?.userId)) {
      continue
    }
    out.push(p)
    placed.add(p.userId)
    for (const a of people) {
      if (a.capacity === 'ALTERNATE' && a.standingInFor?.userId === p.userId && !placed.has(a.userId)) {
        out.push(a)
        placed.add(a.userId)
      }
    }
  }
  return out.concat(people.filter((p) => !placed.has(p.userId)))
}

/** A declared item: its id and number ("6"). */
interface DeclaredItem {
  itemId: string
  number: string
}

/**
 * Each person's declarations of interest at this meeting that stand (not withdrawn), by user, in agenda order: what
 * "Declared an interest in item 6" says on their row (research, "Not gaps").
 */
function declaredItems(register: MeetingDeclarationRegisterResponse | undefined): Map<string, DeclaredItem[]> {
  const out = new Map<string, DeclaredItem[]>()
  for (const item of register?.items ?? []) {
    for (const d of item.declarations) {
      const number = d.itemNumber ?? item.number
      if (d.state === 'WITHDRAWN' || !number) continue
      const mine = out.get(d.user.id) ?? []
      if (!mine.some((x) => x.itemId === d.itemId)) mine.push({ itemId: d.itemId, number })
      out.set(d.user.id, mine)
    }
  }
  return out
}

/** "Now: item 3 Minutes of the last meeting [Change the item ▾]": the item in progress, moved by the secretary. */
function NowItem({
  data,
  items,
  canChange,
  busy,
  onChange,
}: {
  data: AttendanceResponse
  items: AgendaItem[]
  canChange: boolean
  busy: boolean
  onChange: (item: AgendaItem) => void
}) {
  const intl = useIntl()
  const current = items.find((i) => i.id === data.itemInProgress?.itemId)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-sm font-medium">
        {current ? intl.formatMessage(amv.now, { item: itemTitle(intl, current) }) : intl.formatMessage(am.nowNone)}
      </p>
      {canChange && items.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="room" disabled={busy} />}>
            {intl.formatMessage(am.nowChange)}
            <ChevronDown aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" aria-label={intl.formatMessage(am.nowMenu)}>
            <DropdownMenuRadioGroup
              value={current?.id ?? ''}
              onValueChange={(id) => {
                const item = items.find((i) => i.id === id)
                if (item && item.id !== current?.id) onChange(item)
              }}
            >
              {items.map((i) => (
                <DropdownMenuRadioItem key={i.id} value={i.id}>
                  {itemTitle(intl, i)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}

interface RowProps {
  meeting: MeetingResponse
  ctx: Context
  people: Person[]
  recording: boolean
  live: boolean
  correcting: boolean
  busy: boolean
  itemInProgress: string | undefined
  recusedNow: Set<string>
  declared: Map<string, DeclaredItem[]>
  onQuick: (person: Person, entry: Entry, success: string) => void
  onOpen: (opened: Opened) => void
}

/** A group of the register ("Members", "In attendance"): a table in a card on desktop, a list of cards on phones. */
function Group({ title, rows, phone, ...rest }: { title: string; rows: Person[]; phone: boolean } & RowProps) {
  const intl = useIntl()
  const id = useId()
  const parts = rows.map((p) => ({ person: p, ...personParts(intl, p, rest) }))
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-[0.9375rem] font-semibold">
        {title}
      </h3>
      {!rows.length ? (
        <p className="text-sm">{intl.formatMessage(am.nobody)}</p>
      ) : phone ? (
        <ul aria-labelledby={id} className="flex flex-col border-t border-border/70">
          {parts.map((part) => (
            <li
              key={part.person.userId}
              className={cn('flex items-start gap-2 border-b border-border/70 py-3', part.alternate && 'ps-4')}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-medium">{part.person.name}</span>
                <span className="text-xs text-muted-foreground">{part.role}</span>
                <StateLines person={part.person} state={part.state} lines={part.lines} />
                {part.quick.length ? <div className="flex flex-wrap gap-1.5 pt-1">{part.quick}</div> : null}
              </div>
              <RowMenu person={part.person} menu={part.menu} busy={rest.busy} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-hidden rounded-[10px] border bg-card text-card-foreground">
          <Table className="min-w-[40rem]">
            <caption className="sr-only">{title}</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead scope="col" className="ps-4 text-[0.8125rem]">
                  {intl.formatMessage(am.colName)}
                </TableHead>
                <TableHead scope="col" className="w-48 text-[0.8125rem]">
                  {intl.formatMessage(am.colRole)}
                </TableHead>
                <TableHead scope="col" className="text-[0.8125rem]">
                  {intl.formatMessage(am.colAttendance)}
                </TableHead>
                <TableHead scope="col" className="text-end">
                  <span className="sr-only">{intl.formatMessage(am.colActions)}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {parts.map((part) => (
                <TableRow key={part.person.userId} className="align-top hover:bg-transparent">
                  <TableRowHead className={cn('py-2.5 ps-4 align-top', part.alternate && 'ps-8')}>
                    {part.person.name}
                  </TableRowHead>
                  <TableCell className="py-2.5 align-top">{part.role}</TableCell>
                  <TableCell className="py-2.5 align-top whitespace-normal">
                    <StateLines person={part.person} state={part.state} lines={part.lines} />
                  </TableCell>
                  <TableCell className="py-2.5 align-top">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {part.quick}
                      <RowMenu person={part.person} menu={part.menu} busy={rest.busy} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  )
}

/** Where the person is, in words (focused after a change), and what else the row says under it. */
function StateLines({ person, state, lines }: { person: Person; state: string; lines: string[] }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p
        data-state-of={person.userId}
        tabIndex={-1}
        className="font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {state}
      </p>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
}

interface MenuEntry {
  key: string
  label: string
  select: () => void
}

/** The row's ⋯ ("More for {name}"): a menu on desktop, a bottom sheet titled by it on phones. */
function RowMenu({ person, menu, busy }: { person: Person; menu: MenuEntry[]; busy: boolean }) {
  const intl = useIntl()
  if (!menu.length) return null
  return (
    <ResponsiveMenu size="room" disabled={busy} label={intl.formatMessage(amv.moreFor, { name: person.name })}>
      {menu.map((item) => (
        <ResponsiveMenuItem key={item.key} onSelect={item.select}>
          {item.label}
        </ResponsiveMenuItem>
      ))}
    </ResponsiveMenu>
  )
}

const MODE_ACTION = { IN_PERSON: am.actionInPerson, REMOTE: am.actionOnline } as const
const BACK_ACTION = { IN_PERSON: am.actionBackInPerson, REMOTE: am.actionBackOnline } as const

/**
 * What a person's row or card says and offers: their role, where they are, the lines under it, the one-press buttons
 * while the meeting runs and the ⋯ menu's entries.
 */
function personParts(
  intl: IntlShape,
  p: Person,
  props: RowProps,
): { role: string; state: string; lines: string[]; quick: ReactNode[]; menu: MenuEntry[]; alternate: boolean } {
  const { meeting: m, ctx, people, recording, live, correcting, busy, itemInProgress, recusedNow } = props
  const modes = modesFor(m.mode)
  const name = p.name
  const standIn = people.find((a) => a.capacity === 'ALTERNATE' && a.standingInFor?.userId === p.userId)
  const declared = itemInProgress != null && recusedNow.has(p.userId)
  const steppedOut = p.steppedOutOf
  const late = lateWords(intl, p, ctx)
  const notes = [
    ...(late ? [late] : []),
    ...(p.capacity === 'ALTERNATE' && p.counted ? [intl.formatMessage(am.numberOnly)] : []),
  ]
  const role =
    p.capacity === 'ALTERNATE'
      ? p.standingInFor
        ? intl.formatMessage(amv.alternateFor, { name: p.standingInFor.name })
        : intl.formatMessage(am.alternate)
      : p.capacity === 'GUEST'
        ? intl.formatMessage(am.guest)
        : p.capacity === 'ATTENDEE'
          ? intl.formatMessage(am.inAttendance)
          : p.role
            ? roleWords(intl, p.role)
            : intl.formatMessage(am.roleMember)
  const state = notes.length
    ? intl.formatMessage(amv.stateNotes, { state: stateWords(intl, p, ctx), notes: intl.formatList(notes) })
    : stateWords(intl, p, ctx)

  // The items other than the one in progress that the person declared an interest in ("Declared an interest in item 6").
  const elsewhere = (props.declared.get(p.userId) ?? []).filter((d) => d.itemId !== itemInProgress)
  const lines = [
    ...(steppedOut ? [intl.formatMessage(amv.steppedOutFor, { item: itemWords(intl, ctx.items, steppedOut) })] : []),
    ...(declared && !steppedOut ? [intl.formatMessage(am.declaredHere)] : []),
    ...(elsewhere.length
      ? [
          intl.formatMessage(amv.declaredItems, {
            count: elsewhere.length,
            items: intl.formatList(elsewhere.map((d) => d.number)),
          }),
        ]
      : []),
    ...(standIn ? [intl.formatMessage(amv.standsIn, { name: standIn.name })] : []),
  ]

  const entry = (kind: Kind, extra: Partial<Entry> = {}): Entry => ({ kind, ...extra })
  const arrived = (mode: Mode) =>
    intl.formatMessage(mode === 'REMOTE' ? amv.arrivedOnline : amv.arrivedInPerson, { name })
  const button = (key: string, text: string, onClick: () => void) => (
    <Button
      key={key}
      variant="outline"
      size="room"
      disabled={busy}
      aria-label={intl.formatMessage(amv.actionFor, { action: text, name })}
      onClick={onClick}
    >
      {text}
    </Button>
  )

  const quick: ReactNode[] = []
  if (recording && live) {
    if (p.state === 'EXPECTED' || p.state === 'LEFT') {
      for (const mode of modes) {
        const label = intl.formatMessage(p.state === 'LEFT' ? BACK_ACTION[mode] : MODE_ACTION[mode])
        quick.push(
          button(mode, label, () => {
            props.onQuick(p, entry('ARRIVED', { mode }), arrived(mode))
          }),
        )
      }
    }
    if (p.state === 'EXPECTED') {
      for (const [kind, label, done] of [
        ['APOLOGIES', am.actionApologies, amv.apologiesDone],
        ['ABSENT', am.actionAbsent, amv.absentDone],
      ] as const) {
        quick.push(
          button(kind, intl.formatMessage(label), () => {
            props.onQuick(p, entry(kind), intl.formatMessage(done, { name }))
          }),
        )
      }
    }
    if (p.state === 'PRESENT' && steppedOut) {
      quick.push(
        button('back', intl.formatMessage(am.actionBack), () => {
          props.onQuick(p, entry('STEPPED_BACK', { itemId: steppedOut }), intl.formatMessage(amv.backDone, { name }))
        }),
      )
    } else if (p.state === 'PRESENT' && declared) {
      quick.push(
        button('out', intl.formatMessage(am.actionStepOut), () => {
          props.onQuick(
            p,
            entry('STEPPED_OUT', { itemId: itemInProgress }),
            intl.formatMessage(amv.steppedOutDone, { name }),
          )
        }),
      )
    }
    if (p.state === 'PRESENT') {
      quick.push(
        button('left', intl.formatMessage(am.actionLeft), () => {
          props.onQuick(p, entry('LEFT'), intl.formatMessage(amv.leftDone, { name }))
        }),
      )
    }
  }

  // The ⋯ menu: everything that is not one press.
  const menu: MenuEntry[] = []
  if (recording && live) {
    if (p.state === 'APOLOGIES' || p.state === 'EXPECTED' || p.state === 'LEFT') {
      if (p.state === 'APOLOGIES') {
        for (const mode of modes) {
          menu.push({
            key: `came-${mode}`,
            label: intl.formatMessage(mode === 'REMOTE' ? am.menuCameOnline : am.menuCameInPerson),
            select: () => {
              props.onQuick(p, entry('ARRIVED', { mode }), arrived(mode))
            },
          })
        }
      }
      menu.push({
        key: 'later-arrival',
        label: intl.formatMessage(am.menuArrivedAt),
        select: () => {
          props.onOpen({ kind: 'entry', person: p, kinds: ['ARRIVED'] })
        },
      })
    }
    if (p.state === 'PRESENT') {
      menu.push({
        key: 'later-left',
        label: intl.formatMessage(am.menuLeftAt),
        select: () => {
          props.onOpen({ kind: 'entry', person: p, kinds: ['LEFT'] })
        },
      })
      for (const mode of modes.filter((x) => x !== p.mode)) {
        menu.push({
          key: `mode-${mode}`,
          label: intl.formatMessage(mode === 'REMOTE' ? am.menuNowOnline : am.menuNowInPerson),
          select: () => {
            props.onQuick(p, entry('MODE_CHANGED', { mode }), intl.formatMessage(am.recorded))
          },
        })
      }
      if (itemInProgress && !steppedOut && !declared) {
        menu.push({
          key: 'out',
          label: intl.formatMessage(am.actionStepOut),
          select: () => {
            props.onQuick(
              p,
              entry('STEPPED_OUT', { itemId: itemInProgress }),
              intl.formatMessage(amv.steppedOutDone, { name }),
            )
          },
        })
      }
    }
  }
  if (recording && correcting) {
    menu.push({
      key: 'record',
      label: intl.formatMessage(am.menuRecordEntry),
      select: () => {
        props.onOpen({ kind: 'entry', person: p, kinds: ['ARRIVED', 'LEFT', 'APOLOGIES', 'ABSENT'] })
      },
    })
  }
  if (recording && ctx.events.some((e) => e.userId === p.userId && e.kind !== 'VOIDED' && !e.voided)) {
    menu.push({
      key: 'correct',
      label: intl.formatMessage(am.menuCorrect),
      select: () => {
        props.onOpen({ kind: 'correct', person: p })
      },
    })
  }

  return { role, state, lines, quick, menu, alternate: p.capacity === 'ALTERNATE' && p.standingInFor != null }
}

/** "Mark 4 people present in the way they said (3 in person, 1 online)? You can change anyone afterwards." */
function BulkDialog({
  groups,
  onSubmit,
  onClose,
}: {
  groups: { mode: Mode; userIds: string[] }[]
  onSubmit: () => Promise<string | undefined>
  onClose: () => void
}) {
  const intl = useIntl()
  const count = (mode: Mode) => groups.find((g) => g.mode === mode)?.userIds.length ?? 0
  const total = groups.reduce((n, g) => n + g.userIds.length, 0)
  return (
    <FormDialog
      large
      title={intl.formatMessage(am.bulkTitle)}
      description={intl.formatMessage(amv.bulkConfirm, {
        count: total,
        inPerson: count('IN_PERSON'),
        remote: count('REMOTE'),
      })}
      submitLabel={intl.formatMessage(amv.bulkSubmit, { count: total })}
      cancelLabel={intl.formatMessage(am.cancel)}
      onSubmit={async () => {
        const refused = await onSubmit()
        if (!refused) onClose()
        return refused
      }}
      onClose={onClose}
    />
  )
}

/**
 * "History": every arrival, departure and correction, newest first; a voided entry stays, struck through, with who
 * corrected it, when and why.
 */
function History({
  events,
  people,
  ctx,
  open,
  onOpenChange,
}: {
  events: AttendanceEvent[]
  people: Person[]
  ctx: Context
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const intl = useIntl()
  const listId = useId()
  const names = new Map(people.map((p) => [p.userId, p.name]))
  const voids = new Map(events.filter((e) => e.voidsEventId).map((e) => [e.voidsEventId ?? '', e]))
  const shown = events.filter((e) => e.kind !== 'VOIDED').reverse()
  return (
    <section className="flex flex-col gap-2 border-t pt-3">
      <div>
        <Button
          variant="ghost"
          size="room"
          className="h-auto max-w-full whitespace-normal py-2 text-start"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onClick={() => {
            onOpenChange(!open)
          }}
        >
          <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : ''} />
          {intl.formatMessage(amv.history, { count: shown.length })}
        </Button>
      </div>
      {open ? (
        shown.length ? (
          <ol id={listId} className="flex flex-col gap-3 text-sm">
            {shown.map((e) => {
              const voided = voids.get(e.id)
              const line = intl.formatMessage(amv.historyLine, {
                name: names.get(e.userId) ?? '',
                entry: eventWords(intl, e, ctx),
              })
              return (
                <li key={e.id} className="flex flex-col gap-0.5">
                  {voided ? (
                    <s>
                      <span className="sr-only">{intl.formatMessage(am.voidedPrefix)} </span>
                      {line}
                    </s>
                  ) : (
                    <span>{line}</span>
                  )}
                  <span className="text-[0.8125rem] text-muted-foreground">
                    {intl.formatMessage(amv.recordedByAt, {
                      name: e.recordedBy?.name ?? intl.formatMessage(am.theSystem),
                      at: clock(intl, e.recordedAt, ctx.timeZone),
                    })}
                    {e.reason ? (
                      <span className="block">{intl.formatMessage(amv.correctionNote, { reason: e.reason })}</span>
                    ) : null}
                  </span>
                  {voided ? (
                    <span className="text-[0.8125rem]">
                      {intl.formatMessage(amv.voidedBy, {
                        name: voided.recordedBy?.name ?? '',
                        at: clock(intl, voided.recordedAt, ctx.timeZone),
                        reason: voided.reason ?? '',
                      })}
                    </span>
                  ) : null}
                </li>
              )
            })}
          </ol>
        ) : (
          <p id={listId} className="text-sm">
            {intl.formatMessage(am.historyEmpty)}
          </p>
        )
      ) : null}
    </section>
  )
}
