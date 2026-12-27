import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  CircleCheck,
  Clock3,
  FileText,
  Inbox,
  Info,
  Plus,
  TriangleAlert,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  getAgendaDraftOptions,
  getAgendaDraftQueryKey,
  getMeetingAgendaOptions,
  getReviewRoomTrackerOptions,
  listClassificationLevelsOptions,
  listForumMembersOptions,
  listRoomInviteesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  addAgendaItem,
  addRoomInvitees,
  removeAgendaItem,
  removeRoomInvitee,
  startAgenda,
} from '@/api/generated/sdk.gen'
import type {
  MemberResponse,
  RoomInviteeResponse,
  RoomSummaryResponse,
  TrackerMatterResponse,
  TrackerRowResponse,
} from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { isProblem } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { EmptyLine, ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { all, atMost, FormRefusal, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast-context'
import type { Draft, Item } from '@/features/meetings/agenda/draft'
import { usePlacing } from '@/features/meetings/agenda/hooks'
import { ItemSheet } from '@/features/meetings/agenda/ItemSheet'
import { PublishDialog } from '@/features/meetings/agenda/PublishDialog'
import { Tray } from '@/features/meetings/agenda/Tray'
import {
  AgendaContext,
  useAgenda,
  useAgendaChange,
  type AgendaContextValue,
  type SheetTab,
} from '@/features/meetings/agenda/useAgenda'
import { cityOf } from '@/features/meetings/time'
import { Callout } from '@/features/voting/VotePanel'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { newIdempotencyKey } from '@/lib/idempotency'
import { useLiveInterval } from '@/lib/live/live'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { changedItems, lastChange, refreshRooms, ROOM_POLL_MS, roomRefusal, signedBefore, zoned } from './data'
import { focusAfterDialog } from './focus'
import { InviteeRoom, MySignOffs } from './InviteeRoom'
import { rm, rmv } from './messages'
import { ForReview, MatterTitle, PaperList } from './parts'
import {
  closingCheck,
  daysBetween,
  isToday,
  longWhen,
  stamp,
  TRACKER_TONE,
  TRACKER_WORDS,
  type TrackerState,
} from './words'

type Part = 'mine' | 'matters' | 'invitees' | 'tracker'
const MAX_MATTERS = 20
const MAX_TITLE = 200

/** A matter's number: the agenda's, else its place in the one section (a draft's are not numbered yet). */
function numberOf(item: Pick<Item, 'number'>, index: number): string {
  return item.number ?? String(index + 1)
}

/**
 * The officers' part of a room's page (boards R2 and R4): before it opens, what it will open with ("Before it opens");
 * while open, the reminders; once ended, how. Then Matters, Invitees and (once opened) Sign-offs, the tracker the page
 * opens on once there are sign-offs to follow. Its secretaries change the matters and invitees while it is a draft or
 * open; the chair reads.
 *
 * The tracker, its counts, comments and reminders only for those the server lets read them (`canSeeSignOffs`: a
 * seated secretary or the chair, never `forums.manage` alone, review B1); such a holder keeps the set-up and the
 * lifecycle. An officer who is invited too (`mySignOff`) has "Your sign-offs", the invitee's part, first while there is
 * something left for them (review B2).
 */
export function OfficerRoom({ meeting: m, summary: s }: { meeting: CommitteeMeeting; summary: RoomSummaryResponse }) {
  const intl = useIntl()
  const phone = usePhone()
  const state = s.state
  const sees = s.canSeeSignOffs && state !== 'DRAFT'
  const mine = state === 'OPEN' ? s.mySignOff : state !== 'DRAFT' && s.items.some((i) => i.mine)
  const [part, setPart] = useState<Part>(() =>
    state === 'OPEN' && s.mySignOff && s.items.some((i) => i.mayReview && !i.mine)
      ? 'mine'
      : sees
        ? 'tracker'
        : 'matters',
  )
  const draft = useQuery(getAgendaDraftOptions({ path: { meetingId: m.id } }))
  const invitees = useQuery(listRoomInviteesOptions({ path: { meetingId: m.id } }))
  const members = useQuery(listForumMembersOptions({ path: { forumId: m.forumId } }))
  if (draft.isPending || invitees.isPending) return <LoadingState rows={4} />
  if (draft.isError || invitees.isError) {
    return (
      <ErrorState
        error={draft.error ?? invitees.error}
        onRetry={() => void Promise.all([draft.refetch(), invitees.refetch()])}
      />
    )
  }
  const current = invitees.data.invitees.filter((i) => !i.removedAt)
  const matters = draft.data.sections.flatMap((x) => x.items)
  const canEdit = s.mayManage && (state === 'DRAFT' || state === 'OPEN')
  const shownPart = (part === 'tracker' && !sees) || (part === 'mine' && !mine) ? (sees ? 'tracker' : 'matters') : part
  const zone = s.timeZone
  return (
    <RoomAgenda meeting={m} draft={draft.data} people={current}>
      <div className="flex flex-col gap-3.5">
        {state === 'DRAFT' ? <BeforeItOpens summary={s} matters={matters} invitees={current} /> : null}
        {state === 'OPEN' && sees ? <Reminders summary={s} /> : null}
        {state === 'CLOSED' ? (
          <Callout tone="ok" icon={CircleCheck} role="status">
            <span className="flex flex-col gap-0.5">
              <strong className="font-semibold">
                {intl.formatMessage(rmv.closedOn, {
                  when: zoned(intl, longWhen(intl, s.endedAt ?? s.closesAt, zone), zone),
                })}
              </strong>
              <span className="flex flex-wrap gap-x-1 text-text-2">
                <span>{intl.formatMessage(rm.closedLead)}</span>
                {sees && s.counts ? <span>{intl.formatMessage(rmv.closedTotals, { ...s.counts })}</span> : null}
              </span>
            </span>
          </Callout>
        ) : null}
        {state === 'WITHDRAWN' ? (
          <Callout tone="danger" icon={X} role="status">
            <span className="flex flex-col gap-0.5">
              <strong className="font-semibold">
                {intl.formatMessage(rmv.withdrawnOn, {
                  when: s.endedAt ? zoned(intl, longWhen(intl, s.endedAt, zone), zone) : '',
                  reason: m.statusReason ?? '',
                })}
              </strong>
              <span className="text-text-2">{intl.formatMessage(rm.withdrawnLead)}</span>
            </span>
          </Callout>
        ) : null}
        <Tabs
          value={shownPart}
          onValueChange={(v) => {
            setPart(v as Part)
          }}
        >
          <TabsList
            look={phone ? 'pills' : 'underline'}
            activateOnFocus={false}
            aria-label={intl.formatMessage(rm.parts)}
          >
            {mine ? <TabsTrigger value="mine">{intl.formatMessage(rm.yourSignOffs)}</TabsTrigger> : null}
            <TabsTrigger value="matters">{intl.formatMessage(rmv.mattersTab, { count: matters.length })}</TabsTrigger>
            <TabsTrigger value="invitees">{intl.formatMessage(rmv.inviteesTab, { count: current.length })}</TabsTrigger>
            {sees ? <TabsTrigger value="tracker">{intl.formatMessage(rm.signOffsTab)}</TabsTrigger> : null}
          </TabsList>
          {mine ? (
            <TabsContent value="mine" className="pt-1">
              {state === 'OPEN' ? <InviteeRoom meeting={m} summary={s} embedded /> : <MySignOffs summary={s} />}
            </TabsContent>
          ) : null}
          <TabsContent value="matters" className="pt-1">
            <MattersPanel meeting={m} summary={s} canEdit={canEdit} />
          </TabsContent>
          <TabsContent value="invitees" className="pt-1">
            <InviteesPanel meeting={m} invitees={current} members={members.data} canEdit={canEdit} />
          </TabsContent>
          {!sees ? null : (
            <TabsContent value="tracker" className="pt-1">
              <TrackerPanel meeting={m} summary={s} members={members.data} />
            </TabsContent>
          )}
        </Tabs>
      </div>
    </RoomAgenda>
  )
}

/** The agenda builder's context for the room's one section: its sheet, the tray and Publish read it. */
function RoomAgenda({
  meeting,
  draft,
  people,
  children,
}: {
  meeting: CommitteeMeeting
  draft: Draft
  people: RoomInviteeResponse[]
  children: ReactNode
}) {
  const levels = useQuery(listClassificationLevelsOptions())
  const { change } = useAgendaChange(meeting.id)
  const [announcement, setAnnouncement] = useState('')
  const [sheet, setSheet] = useState<{ itemId: string; tab: SheetTab }>()
  // Who a matter or a paper may be restricted to: the room's invitees.
  const audience = useMemo(
    () => people.map((i) => ({ id: i.userId, name: i.name })).sort((a, b) => a.name.localeCompare(b.name)),
    [people],
  )
  const announce = useCallback((text: string) => {
    setAnnouncement('')
    window.setTimeout(() => {
      setAnnouncement(text)
    }, 50)
  }, [])
  const openSheet = useCallback((itemId: string, tab: SheetTab = 'details') => {
    setSheet({ itemId, tab })
  }, [])
  const value: AgendaContextValue = {
    meeting,
    draft,
    editable: draft.canEdit && draft.changes === 'ANY',
    canAdd: draft.canEdit && draft.changes !== 'NONE',
    audience,
    levels: levels.data ?? [],
    change,
    announce,
    openSheet,
  }
  return (
    <AgendaContext.Provider value={value}>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {children}
      {sheet ? (
        <ItemSheet
          key={`${sheet.itemId}-${sheet.tab}`}
          itemId={sheet.itemId}
          tab={sheet.tab}
          onClose={() => {
            setSheet(undefined)
          }}
        />
      ) : null}
    </AgendaContext.Provider>
  )
}

/** A line of "Before it opens" or the reminders: a tick (or a clock, a warning) and the words. */
function Line({
  icon: Icon = Check,
  tone = 'ok',
  children,
}: {
  icon?: LucideIcon
  tone?: 'ok' | 'info' | 'warn'
  children: ReactNode
}) {
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icon
        aria-hidden="true"
        className={cn(
          'mt-0.5 size-4 shrink-0',
          tone === 'ok' && 'text-status-ok-fg',
          tone === 'info' && 'text-info-fg',
          tone === 'warn' && 'text-status-warn-fg',
        )}
      />
      <span>{children}</span>
    </li>
  )
}

const PANEL = 'flex flex-col gap-2 rounded-lg border bg-card p-4 text-card-foreground'

/**
 * "Before it opens" (board R2): its matters (each with a paper), its invitees (how many on the committee, the others by
 * name), when it would close against the type's longest (a warning when that time has passed or is beyond it, review
 * S12: Open the room asks for a new one), and that no chair's agreement is needed.
 */
function BeforeItOpens({
  summary: s,
  matters,
  invitees,
}: {
  summary: RoomSummaryResponse
  matters: Item[]
  invitees: RoomInviteeResponse[]
}) {
  const intl = useIntl()
  const bare = matters.findIndex((i) => !i.papers.length)
  const others = invitees.filter((i) => !i.member).map((i) => i.name)
  const onCommittee = invitees.length - others.length
  const when = zoned(intl, longWhen(intl, s.closesAt, s.timeZone), s.timeZone)
  const days = daysBetween(new Date().toISOString(), s.closesAt)
  const closing = closingCheck(s)
  return (
    <section aria-labelledby="room-before" className={PANEL}>
      <h2 id="room-before" className="text-base font-semibold">
        {intl.formatMessage(rm.beforeTitle)}
      </h2>
      <ul className="flex flex-col gap-1.5">
        {!matters.length ? (
          <Line icon={TriangleAlert} tone="warn">
            {intl.formatMessage(rm.noMatters)}
          </Line>
        ) : bare >= 0 ? (
          <Line icon={TriangleAlert} tone="warn">
            {intl.formatMessage(rmv.noPaperFor, { number: numberOf(matters[bare] ?? { number: null }, bare) })}
          </Line>
        ) : (
          <Line>{intl.formatMessage(rmv.mattersOk, { count: matters.length })}</Line>
        )}
        {!invitees.length ? (
          <Line icon={TriangleAlert} tone="warn">
            {intl.formatMessage(rm.noInvitees)}
          </Line>
        ) : others.length ? (
          <Line>
            {intl.formatMessage(rmv.inviteesOk, {
              count: invitees.length,
              members: onCommittee,
              others: intl.formatList(others),
            })}
          </Line>
        ) : (
          <Line>{intl.formatMessage(rmv.inviteesOnlyMembers, { count: invitees.length })}</Line>
        )}
        {closing === 'passed' ? (
          <Line icon={TriangleAlert} tone="warn">
            {intl.formatMessage(rmv.closesPassed, { when })}
          </Line>
        ) : closing === 'tooLong' ? (
          <Line icon={TriangleAlert} tone="warn">
            {intl.formatMessage(rmv.closesTooLong, { when, days, max: s.policy.maxDays })}
          </Line>
        ) : (
          <Line icon={Clock3} tone="info">
            {intl.formatMessage(rmv.closesOk, { when, days, max: s.policy.maxDays })}
          </Line>
        )}
      </ul>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rm.noChair)}</p>
    </section>
  )
}

/**
 * "Reminders" (board R4): the automatic one and the hourly limit, and the last "Remind those pending", on the room's
 * clock with its city and, when it was not today, its day (review S6, S14).
 */
function Reminders({ summary: s }: { summary: RoomSummaryResponse }) {
  const intl = useIntl()
  const hours = s.policy.reminderHours
  return (
    <section aria-labelledby="room-reminders" className={PANEL}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="room-reminders" className="text-base font-semibold">
          {intl.formatMessage(rm.reminders)}
        </h2>
        <p className="text-sm text-muted-foreground">
          {hours ? intl.formatMessage(rmv.remindersAuto, { hours }) : intl.formatMessage(rmv.remindersOff)}
        </p>
      </div>
      {s.reminded ? (
        <ul>
          <Line>
            {intl.formatMessage(rmv.reminded, {
              count: s.reminded.reminded,
              time: zoned(
                intl,
                isToday(s.reminded.at, s.timeZone)
                  ? intl.formatTime(s.reminded.at, { hour: '2-digit', minute: '2-digit', timeZone: s.timeZone })
                  : stamp(intl, s.reminded.at, s.timeZone),
                s.timeZone,
              ),
            })}
          </Line>
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(rm.notReminded)}</p>
      )}
    </section>
  )
}

/**
 * Matters (board R2): the room's one section, For review, each matter with its papers and (for its secretaries while a
 * draft or open) ⋯ Edit and Remove; Add a matter, Upload a paper and From the tray under it. Changes made while open
 * are with the invitees once published: "Publish the changes". A draft whose section was never started (its start
 * failed after the create) offers Start the matters (review S9).
 */
function MattersPanel({
  meeting: m,
  summary: s,
  canEdit,
}: {
  meeting: CommitteeMeeting
  summary: RoomSummaryResponse
  canEdit: boolean
}) {
  const intl = useIntl()
  const phone = usePhone()
  const queryClient = useQueryClient()
  const { draft, openSheet, editable, canAdd } = useAgenda()
  const placing = usePlacing()
  const state = s.state
  const published = useQuery({
    ...getMeetingAgendaOptions({ path: { meetingId: m.id } }),
    enabled: state !== 'DRAFT',
  })
  const changed = changedItems(published.data)
  const changedIn = (itemId: string) =>
    lastChange(s.items.find((i) => i.itemId === itemId) ?? { itemId }, changed, published.data?.latestRevision)
  const section = draft.sections[0]
  const items = section?.items ?? []
  const [dialog, setDialog] = useState<'add' | 'upload' | 'tray' | 'publish' | { remove: Item }>()
  const adds = canEdit && canAdd && Boolean(section)
  const close = () => {
    setDialog(undefined)
  }
  const closePublish = () => {
    setDialog(undefined)
    // What the invitees read changed: the room's summary and tracker are read again now, not at the next poll (N14).
    void refreshRooms(queryClient, { meetingId: m.id, forumId: m.forumId })
  }
  const meta =
    state === 'DRAFT' || !draft.currentRevision
      ? intl.formatMessage(rmv.matters, { count: items.length })
      : intl.formatMessage(rmv.mattersRevision, { count: items.length, revision: draft.currentRevision })
  return (
    <div className="flex flex-col gap-2.5">
      {state === 'OPEN' && canEdit && draft.dirty ? (
        <Callout tone="warn" icon={TriangleAlert} role="status">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="flex-1">{intl.formatMessage(rm.unpublished)}</span>
            <Button
              size="sm"
              onClick={() => {
                setDialog('publish')
              }}
            >
              {intl.formatMessage(rm.publishChanges)}
            </Button>
          </span>
        </Callout>
      ) : null}
      <ForReview meta={meta}>
        {items.length ? (
          <ol className="flex flex-col">
            {items.map((item, i) => {
              const number = numberOf(item, i)
              return (
                <li key={item.id} className={cn('flex flex-col gap-2 px-4 py-3.5', i > 0 && 'border-t')}>
                  <div className="flex items-start justify-between gap-2">
                    <MatterTitle number={number} title={item.title} />
                    {canEdit && editable ? (
                      <ResponsiveMenu label={intl.formatMessage(rmv.actionsForMatter, { number })}>
                        <ResponsiveMenuItem
                          onSelect={() => {
                            openSheet(item.id, 'details')
                          }}
                        >
                          {intl.formatMessage(rm.edit)}
                        </ResponsiveMenuItem>
                        <ResponsiveMenuItem
                          destructive
                          onSelect={() => {
                            setDialog({ remove: item })
                          }}
                        >
                          {intl.formatMessage(rm.remove)}
                        </ResponsiveMenuItem>
                      </ResponsiveMenu>
                    ) : null}
                  </div>
                  {state !== 'DRAFT' && (changedIn(item.id) ?? 0) >= 2 ? (
                    <p className="text-meta text-muted-foreground">
                      {intl.formatMessage(rmv.changedIn, { revision: changedIn(item.id) ?? 0 })}
                    </p>
                  ) : null}
                  <PaperList meetingId={m.id} itemId={item.id} papers={item.papers} read={state === 'OPEN'} />
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="px-4 py-3.5 text-sm text-muted-foreground">{intl.formatMessage(rm.noMattersYet)}</p>
        )}
      </ForReview>
      <FormRefusal sentences={placing.refusal ? [placing.refusal] : []} />
      {canEdit && draft.canEdit && !section ? <StartMatters meetingId={m.id} /> : null}
      {adds ? (
        <div className={cn('flex gap-2', phone ? 'flex-col' : 'flex-wrap')}>
          {items.length < MAX_MATTERS ? (
            <Button
              variant="outline"
              onClick={() => {
                setDialog('add')
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(rm.addMatter)}
            </Button>
          ) : null}
          {items.length ? (
            <Button
              variant="outline"
              onClick={() => {
                const only = items.length === 1 ? items[0] : undefined
                if (only) openSheet(only.id, 'papers')
                else setDialog('upload')
              }}
            >
              <FileText aria-hidden="true" />
              {intl.formatMessage(rm.uploadPaper)}
            </Button>
          ) : null}
          {items.length < MAX_MATTERS ? (
            <Button
              variant="outline"
              onClick={() => {
                setDialog('tray')
              }}
            >
              <Inbox aria-hidden="true" />
              {intl.formatMessage(rm.fromTray)}
            </Button>
          ) : null}
        </div>
      ) : null}
      <p className="text-meta text-muted-foreground">
        {intl.formatMessage(state === 'DRAFT' ? rm.draftNote : rm.openNote)}
      </p>
      {dialog === 'add' && section ? <AddMatterDialog sectionId={section.id} onClose={close} /> : null}
      {dialog === 'upload' ? (
        <WhichMatterDialog
          items={items}
          onChosen={(itemId) => {
            close()
            openSheet(itemId, 'papers')
          }}
          onClose={close}
        />
      ) : null}
      {dialog === 'tray' ? <TrayDialog ask={placing.ask} onClose={close} /> : null}
      {placing.dialog}
      {dialog === 'publish' ? <PublishDialog onClose={closePublish} /> : null}
      {typeof dialog === 'object' ? <RemoveMatterDialog item={dialog.remove} onClose={close} /> : null}
    </div>
  )
}

/**
 * "Start the matters": the room's one section, For review, from the template, for a draft whose start failed after
 * the create (review S9). Refused in words; the draft is read again either way.
 */
function StartMatters({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string>()
  const start = async () => {
    setBusy(true)
    setRefused(undefined)
    try {
      const { data } = await startAgenda({
        path: { meetingId },
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: { from: 'TEMPLATE' },
        throwOnError: true,
      })
      queryClient.setQueryData(getAgendaDraftQueryKey({ path: { meetingId } }), data)
      focusAfterDialog(['room-for-review'])
    } catch (problem) {
      await queryClient.invalidateQueries({ queryKey: getAgendaDraftQueryKey({ path: { meetingId } }) })
      setRefused(roomRefusal(intl, problem))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Callout tone="warn" icon={TriangleAlert} role="status">
      <span className="flex flex-col items-start gap-2">
        <span>{intl.formatMessage(rm.notStarted)}</span>
        <Button size="sm" disabled={busy} onClick={() => void start()}>
          {intl.formatMessage(rm.startMatters)}
        </Button>
        {refused ? <span className="text-status-danger-fg">{refused}</span> : null}
      </span>
    </Callout>
  )
}

/** "Add a matter": its title; it goes at the end of For review. */
function AddMatterDialog({ sectionId, onClose }: { sectionId: string; onClose: () => void }) {
  const intl = useIntl()
  const { meeting, change, announce } = useAgenda()
  const form = useAppForm({ defaultValues: { title: '' } })
  return (
    <FormDialog
      size="form"
      form={form}
      title={intl.formatMessage(rm.addMatter)}
      submitLabel={intl.formatMessage(rm.addMatterSubmit)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        const out = await change((headers) =>
          addAgendaItem({
            path: { meetingId: meeting.id },
            headers: { ...headers, 'Idempotency-Key': newIdempotencyKey() },
            body: { kind: 'ITEM', title: value.title.trim(), sectionId, purpose: 'DECISION' },
            throwOnError: true,
          }),
        )
        if (out.draft) {
          announce(value.title.trim())
          onClose()
          return undefined
        }
        return out.fields.title ? { fields: { title: out.fields.title } } : out.refusal
      }}
      onClose={onClose}
    >
      <form.AppField name="title" validators={{ onDynamic: all(required, atMost(MAX_TITLE)) }}>
        {(field) => <field.TextField label={intl.formatMessage(rm.matterTitle)} required dir="auto" />}
      </form.AppField>
    </FormDialog>
  )
}

/** "Upload a paper" with more than one matter: which one it is for; its papers open next. */
function WhichMatterDialog({
  items,
  onChosen,
  onClose,
}: {
  items: Item[]
  onChosen: (itemId: string) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { itemId: items[0]?.id ?? '' } })
  return (
    <FormDialog
      size="form"
      form={form}
      title={intl.formatMessage(rm.uploadPaper)}
      submitLabel={intl.formatMessage(rm.continue)}
      onSubmit={(value) => {
        onChosen(value.itemId)
        return Promise.resolve(undefined)
      }}
      onClose={onClose}
    >
      <form.AppField name="itemId">
        {(field) => (
          <field.SelectField
            label={intl.formatMessage(rm.whichMatter)}
            options={items.map((item, i) => ({
              value: item.id,
              label: `${numberOf(item, i)} ${item.title}`,
            }))}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** "From the tray": the committee's accepted submissions; Add to agenda places one at the end of For review. */
function TrayDialog({ ask, onClose }: { ask: ReturnType<typeof usePlacing>['ask']; onClose: () => void }) {
  const intl = useIntl()
  const agenda = useAgenda()
  return (
    <FormDialog
      size="list"
      title={intl.formatMessage(rm.trayTitle)}
      submitLabel={intl.formatMessage(rm.close)}
      onSubmit={() => {
        onClose()
        return Promise.resolve(undefined)
      }}
      onClose={onClose}
    >
      {/* No dragging here: the tray's handles are the builder's. */}
      <AgendaContext.Provider value={{ ...agenda, editable: false }}>
        <Tray
          ask={(submission) => {
            ask(submission)
            onClose()
          }}
        />
      </AgendaContext.Provider>
    </FormDialog>
  )
}

/** "Remove matter {n}?": its papers come off; a submission goes back to the tray. */
function RemoveMatterDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const intl = useIntl()
  const { meeting, change, announce } = useAgenda()
  return (
    <FormDialog
      size="form"
      destructive
      title={intl.formatMessage(rmv.removeMatter, { title: item.title })}
      description={intl.formatMessage(rm.removeLead)}
      submitLabel={intl.formatMessage(rm.remove)}
      cancelLabel={intl.formatMessage(rm.keep)}
      onSubmit={async (): Promise<Refusal | undefined> => {
        const out = await change((headers) =>
          removeAgendaItem({ path: { meetingId: meeting.id, itemId: item.id }, headers, throwOnError: true }),
        )
        if (out.draft) {
          announce(intl.formatMessage(rmv.matterRemoved, { title: item.title }))
          onClose()
          // The row and its ⋯ are gone: focus goes to the matters' heading (review S13).
          focusAfterDialog(['room-for-review'])
          return undefined
        }
        return out.refusal
      }}
      onClose={onClose}
    />
  )
}

/** "Chair", "Member", …: a committee member's role in office; undefined for anyone else. */
function roleOf(members: MemberResponse[] | undefined, userId: string): MemberResponse['role'] | undefined {
  return members?.find((x) => x.person?.id === userId && x.state === 'IN_OFFICE')?.role
}

/**
 * Invitees (board R2): how many, Invite people; each with whether they are on the committee, when added and ⋯ Remove.
 * Removing ends their access at once; their sign-offs stay.
 */
function InviteesPanel({
  meeting: m,
  invitees,
  members,
  canEdit,
}: {
  meeting: CommitteeMeeting
  invitees: RoomInviteeResponse[]
  members: MemberResponse[] | undefined
  canEdit: boolean
}) {
  const intl = useIntl()
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<RoomInviteeResponse>()
  const what = (i: RoomInviteeResponse) => {
    const role = roleOf(members, i.userId)
    return role ? intl.formatMessage(rm[`role${role}`]) : undefined
  }
  const columns: DataTableColumn<RoomInviteeResponse>[] = [
    {
      id: 'name',
      phone: 'title',
      header: intl.formatMessage(rm.colName),
      cell: ({ row }) => {
        const role = what(row.original)
        return (
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">{row.original.name}</span>
            {role ? <span className="text-xs text-muted-foreground">{role}</span> : null}
          </span>
        )
      },
    },
    {
      id: 'member',
      phone: 'meta',
      header: intl.formatMessage(rm.colMember),
      cell: ({ row }) => intl.formatMessage(row.original.member ? rm.yes : rm.no),
    },
    {
      id: 'added',
      phone: { line: 2 },
      header: intl.formatMessage(rm.colAdded),
      cell: ({ row }) =>
        intl.formatMessage(rmv.added, {
          date: intl.formatDate(row.original.addedAt, { day: 'numeric', month: 'short', year: 'numeric' }),
        }),
    },
    ...(canEdit
      ? [
          {
            id: 'actions',
            phone: 'actions' as const,
            header: intl.formatMessage(rm.colActions),
            cell: ({ row }: { row: { original: RoomInviteeResponse } }) => (
              <ResponsiveMenu label={intl.formatMessage(rmv.actionsForPerson, { name: row.original.name })}>
                <ResponsiveMenuItem
                  destructive
                  onSelect={() => {
                    setRemoving(row.original)
                  }}
                >
                  {intl.formatMessage(rm.remove)}
                </ResponsiveMenuItem>
              </ResponsiveMenu>
            ),
          } satisfies DataTableColumn<RoomInviteeResponse>,
        ]
      : []),
  ]
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage(rmv.inviteesLine, { count: invitees.length })}
        </p>
        {canEdit ? (
          <Button
            id="room-invite"
            onClick={() => {
              setInviting(true)
            }}
          >
            <UserPlus aria-hidden="true" />
            {intl.formatMessage(rm.invitePeople)}
          </Button>
        ) : null}
      </div>
      <DataTable
        caption={intl.formatMessage(rm.colInvitees)}
        columns={columns}
        rows={invitees}
        getRowId={(row) => row.userId}
        state="ready"
        empty={<EmptyLine bordered>{intl.formatMessage(rm.nobodyInvited)}</EmptyLine>}
      />
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rm.removingNote)}</p>
      {inviting ? (
        <InviteDialog
          meeting={m}
          invitees={invitees}
          members={members}
          onClose={() => {
            setInviting(false)
          }}
        />
      ) : null}
      {removing ? (
        <RemoveInviteeDialog
          meeting={m}
          invitee={removing}
          onClose={() => {
            setRemoving(undefined)
          }}
        />
      ) : null}
    </div>
  )
}

/** "Remove {name}?": their access ends at once; their sign-offs stay. */
function RemoveInviteeDialog({
  meeting: m,
  invitee,
  onClose,
}: {
  meeting: CommitteeMeeting
  invitee: RoomInviteeResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  return (
    <FormDialog
      size="form"
      destructive
      title={intl.formatMessage(rmv.removePerson, { name: invitee.name })}
      description={intl.formatMessage(rm.removingNote)}
      submitLabel={intl.formatMessage(rm.remove)}
      cancelLabel={intl.formatMessage(rm.keep)}
      onSubmit={async (): Promise<Refusal | undefined> => {
        try {
          await removeRoomInvitee({ path: { meetingId: m.id, userId: invitee.userId }, throwOnError: true })
          await refreshRooms(queryClient, { meetingId: m.id, forumId: m.forumId })
          toast.show(intl.formatMessage(rmv.personRemoved, { name: invitee.name }), 'success')
          onClose()
          // Their row and its ⋯ are gone: focus goes to Invite people (review S13).
          focusAfterDialog(['room-invite'])
          return undefined
        } catch (problem) {
          return roomRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    />
  )
}

/**
 * "Invite people" (board R2): anyone in the organisation by the directory picker, and the committee's members in office
 * not yet invited ticked off a list (offered first, owner Q7). Someone not cleared for the room's classification is
 * refused by name.
 */
function InviteDialog({
  meeting: m,
  invitees,
  members,
  onClose,
}: {
  meeting: CommitteeMeeting
  invitees: RoomInviteeResponse[]
  members: MemberResponse[] | undefined
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const levels = useQuery(listClassificationLevelsOptions())
  const level = levels.data?.find((l) => l.id === m.classificationId)?.name ?? ''
  const invited = new Set(invitees.map((i) => i.userId))
  const offered = new Map<string, { name: string; role: MemberResponse['role'] }>()
  for (const x of members ?? []) {
    if (x.person && x.state === 'IN_OFFICE' && !invited.has(x.person.id) && !offered.has(x.person.id)) {
      offered.set(x.person.id, { name: x.person.name, role: x.role })
    }
  }
  const form = useAppForm<{ people: Picked[]; members: string[] }>({ defaultValues: { people: [], members: [] } })
  return (
    <FormDialog
      size="list"
      form={form}
      title={intl.formatMessage(rm.invitePeople)}
      description={intl.formatMessage(rm.inviteLead)}
      submitLabel={intl.formatMessage(rm.inviteSubmit)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        const ids = [...new Set([...value.people.map((p) => p.id), ...value.members])]
        if (!ids.length) return { fields: { people: intl.formatMessage(rm.choosePeople) } }
        const names = new Map([
          ...value.people.map((p) => [p.id, p.label] as const),
          ...[...offered].map(([id, o]) => [id, o.name] as const),
        ])
        try {
          await addRoomInvitees({ path: { meetingId: m.id }, body: { userIds: ids }, throwOnError: true })
          await refreshRooms(queryClient, { meetingId: m.id, forumId: m.forumId })
          toast.show(intl.formatMessage(rm.invited), 'success')
          onClose()
          return undefined
        } catch (problem) {
          if (isProblem(problem)) {
            const refused = (problem.errors ?? []).find((e) => e.code === 'NOT_CLEARED')
            if (refused) {
              const name = names.get(ids[Number(refused.field.split('/')[1])] ?? '')
              return name
                ? intl.formatMessage(rmv.notCleared, { name, level })
                : intl.formatMessage(rmv.notClearedPlain, { level })
            }
            if ((problem.errors ?? []).some((e) => e.code === 'TOO_MANY')) return intl.formatMessage(rm.tooMany)
          }
          return roomRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="people">
        {(field) => (
          <field.CustomField label={intl.formatMessage(rm.people)} hint={intl.formatMessage(rm.peopleHint)}>
            {(p) => (
              <ChosenPeople
                id={p.id}
                describedBy={p['aria-describedby']}
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      {offered.size ? (
        <form.AppField name="members">
          {(field) => (
            <field.CheckboxGroupField
              legend={intl.formatMessage(rm.membersNotInvited)}
              options={[...offered].map(([id, o]) => ({
                value: id,
                label: o.name,
                detail: intl.formatMessage(rm[`role${o.role}`]),
              }))}
            />
          )}
        </form.AppField>
      ) : null}
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rmv.inviteNote, { level })}</p>
    </FormDialog>
  )
}

/** The people chosen with the picker, each with its remove button, and the picker for the next. */
function ChosenPeople({
  id,
  describedBy,
  value,
  onChange,
}: {
  id: string | undefined
  describedBy: string | undefined
  value: Picked[]
  onChange: (next: Picked[]) => void
}) {
  const intl = useIntl()
  const [reset, setReset] = useState(0)
  return (
    <div className="flex flex-col gap-2">
      {value.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((p) => (
            <li key={p.id} className="flex items-center gap-1 rounded-full border bg-muted ps-2.5 text-sm">
              {p.label}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(rmv.unchoose, { name: p.label })}
                onClick={() => {
                  onChange(value.filter((x) => x.id !== p.id))
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <PeoplePicker
        key={reset}
        {...(id ? { id } : {})}
        kind="user"
        {...(describedBy ? { describedBy } : {})}
        onChange={(picked) => {
          if (picked && !value.some((x) => x.id === picked.id)) onChange([...value, picked])
          setReset((n) => n + 1)
        }}
      />
    </div>
  )
}

/**
 * The words and tone of one invitee's sign-off on one matter; "the documents changed since" when it came before that
 * matter's own last change ([changedIn], review S5), not any change of the room.
 */
function StateCell({ row, zone, changedIn }: { row: TrackerRowResponse; zone: string; changedIn: number | undefined }) {
  const intl = useIntl()
  const state = row.state
  const stale = signedBefore(row.revision, changedIn) && ['APPROVE', 'COMMENT', 'DECLINE'].includes(state)
  return (
    <span className="flex flex-col items-start gap-0.5">
      <Badge
        tone={TRACKER_TONE[state]}
        icon={state === 'PENDING' ? Clock3 : state === 'RECUSED' || state === 'REMOVED' ? null : undefined}
      >
        {intl.formatMessage(TRACKER_WORDS[state])}
      </Badge>
      {row.revision != null && row.at ? (
        <span className="text-xs text-muted-foreground">
          {intl.formatMessage(rmv.revisionAt, { revision: row.revision, when: stamp(intl, row.at, zone) })}
        </span>
      ) : null}
      {stale ? <span className="text-xs text-status-warn-fg">{intl.formatMessage(rm.changedSince)}</span> : null}
    </span>
  )
}

interface InviteeLine {
  userId: string
  name: string
  cells: Map<string, TrackerRowResponse>
}

/**
 * Sign-offs (board R4): per matter, how many approved, commented, declined, are pending and declared an interest; every
 * invitee's sign-off on each matter (a table; a list per invitee on phones); then each matter's comments and history. It
 * reads itself again while the room is open. An officer who declared an interest in a matter is told it is not shown.
 */
function TrackerPanel({
  meeting: m,
  summary: s,
  members,
}: {
  meeting: CommitteeMeeting
  summary: RoomSummaryResponse
  members: MemberResponse[] | undefined
}) {
  const intl = useIntl()
  const phone = usePhone()
  const open = s.state === 'OPEN'
  const interval = useLiveInterval(ROOM_POLL_MS, m.id)
  const tracker = useQuery({
    ...getReviewRoomTrackerOptions({ path: { meetingId: m.id } }),
    refetchInterval: open ? interval : false,
  })
  const published = useQuery(getMeetingAgendaOptions({ path: { meetingId: m.id } }))
  if (tracker.isPending) return <LoadingState rows={3} />
  if (tracker.isError) {
    return (
      <ErrorState
        title={intl.formatMessage(rm.trackerFailed)}
        error={tracker.error}
        onRetry={() => void tracker.refetch()}
      />
    )
  }
  const changed = changedItems(published.data)
  const changedIn = (itemId: string) =>
    lastChange(s.items.find((i) => i.itemId === itemId) ?? { itemId }, changed, published.data?.latestRevision)
  const matters = tracker.data.items
  const titleOf = (itemId: string) => s.items.find((i) => i.itemId === itemId)?.title ?? ''
  const numberFor = (mt: TrackerMatterResponse, i: number) => mt.number ?? String(i + 1)
  // Numbered by their place among the room's matters, not among the recused ones (review N2).
  const recused = s.items
    .map((item, n) => ({ item, number: item.number ?? String(n + 1) }))
    .filter(({ item }) => item.access === 'RECUSED')
    .map(({ number }) => number)
  const people = new Map<string, InviteeLine>()
  for (const mt of matters) {
    for (const row of mt.rows) {
      const line = people.get(row.userId) ?? { userId: row.userId, name: row.name, cells: new Map() }
      line.cells.set(mt.itemId, row)
      people.set(row.userId, line)
    }
  }
  const lines = [...people.values()]
  const what = (userId: string) => {
    const role = roleOf(members, userId)
    return role ? intl.formatMessage(rm[`role${role}`]) : intl.formatMessage(rm.notMember)
  }
  const columns: DataTableColumn<InviteeLine>[] = [
    {
      id: 'invitee',
      phone: 'title',
      header: intl.formatMessage(rm.colInvitee),
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{row.original.name}</span>
          <span className="text-xs text-muted-foreground">{what(row.original.userId)}</span>
        </span>
      ),
    },
    ...matters.map((mt, i): DataTableColumn<InviteeLine> => ({
      id: mt.itemId,
      phone: { line: 2 },
      header: intl.formatMessage(rmv.matterHead, { number: numberFor(mt, i), title: titleOf(mt.itemId) }),
      cell: ({ row }) => {
        const cell = row.original.cells.get(mt.itemId)
        return cell ? <StateCell row={cell} zone={s.timeZone} changedIn={changedIn(mt.itemId)} /> : '—'
      },
    })),
  ]
  return (
    <div className="flex flex-col gap-3">
      {matters.length ? (
        <ul className="flex flex-col gap-0.5">
          {matters.map((mt, i) => {
            const n = (st: TrackerState) => mt.rows.filter((r) => r.state === st).length
            return (
              <li key={mt.itemId} className="text-sm font-medium">
                {intl.formatMessage(rmv.counts, {
                  number: numberFor(mt, i),
                  approved: n('APPROVE'),
                  commented: n('COMMENT'),
                  declined: n('DECLINE'),
                  pending: n('PENDING'),
                  recused: n('RECUSED'),
                })}
              </li>
            )
          })}
        </ul>
      ) : null}
      {recused.length ? (
        <Callout icon={Info}>{intl.formatMessage(rmv.recusedOfficer, { numbers: intl.formatList(recused) })}</Callout>
      ) : null}
      {matters.length ? (
        phone ? (
          <ul
            aria-label={intl.formatMessage(rm.trackerPhone)}
            className="flex flex-col divide-y rounded-lg border bg-card"
          >
            {lines.map((line) => (
              <li key={line.userId} className="flex flex-col gap-1 px-4 py-3">
                <span className="font-medium">{line.name}</span>
                <span className="text-xs text-muted-foreground">{what(line.userId)}</span>
                <span className="mt-1.5 flex flex-col gap-2">
                  {matters.map((mt, i) => {
                    const cell = line.cells.get(mt.itemId)
                    return cell ? (
                      <span key={mt.itemId} className="flex flex-wrap items-start gap-x-2.5 gap-y-1.5">
                        <span className="w-18 text-meta text-muted-foreground">
                          {intl.formatMessage(rmv.matterN, { number: numberFor(mt, i) })}
                        </span>
                        <StateCell row={cell} zone={s.timeZone} changedIn={changedIn(mt.itemId)} />
                      </span>
                    ) : null
                  })}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <DataTable
            caption={intl.formatMessage(rm.tracker)}
            columns={columns}
            rows={lines}
            getRowId={(row) => row.userId}
            state="ready"
          />
        )
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(rm.noMattersTracked)}</p>
      )}
      <p className="text-meta text-muted-foreground">{intl.formatMessage(open ? rm.live : rm.final)}</p>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rmv.timesIn, { city: cityOf(s.timeZone) })}</p>
      {matters.map((mt, i) => (
        <History key={mt.itemId} number={numberFor(mt, i)} matter={mt} zone={s.timeZone} />
      ))}
    </div>
  )
}

/** "Matter {n}: comments and history": every sign-off given on it, newest first, with its comment. */
function History({ number, matter, zone }: { number: string; matter: TrackerMatterResponse; zone: string }) {
  const intl = useIntl()
  const given = matter.rows
    .flatMap((r) => [
      ...(r.revision != null && r.at && ['APPROVE', 'COMMENT', 'DECLINE'].includes(r.state)
        ? [{ name: r.name, choice: r.state, comment: r.comment, revision: r.revision, at: r.at }]
        : []),
      ...r.history.map((h) => ({ name: r.name, choice: h.choice, comment: h.comment, revision: h.revision, at: h.at })),
    ])
    .sort((a, b) => b.at.localeCompare(a.at))
  return (
    <details className="group rounded-lg border bg-card px-4 py-2.5 text-card-foreground">
      <summary className="cursor-pointer text-sm font-medium touch:min-h-11 touch:content-center">
        {intl.formatMessage(rmv.history, { number })}
      </summary>
      {given.length ? (
        <ul className="mt-1">
          {given.map((g, i) => (
            <li key={`${g.name}-${g.at}-${String(i)}`} className="flex flex-col gap-0.5 border-t border-hover py-2">
              <span className="text-sm font-medium">{g.name}</span>
              <span className="text-xs text-muted-foreground">
                {intl.formatMessage(rmv.historyLine, {
                  choice: g.choice,
                  revision: g.revision,
                  when: stamp(intl, g.at, zone),
                })}
              </span>
              {g.comment ? (
                <span className="text-sm" dir="auto">
                  {intl.formatMessage(rmv.quoted, { text: g.comment })}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-muted-foreground">{intl.formatMessage(rm.noComments)}</p>
      )}
      <p className="pt-1 text-xs text-muted-foreground">{intl.formatMessage(rm.historyNote)}</p>
    </details>
  )
}
