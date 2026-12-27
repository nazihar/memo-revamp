import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, CircleCheck, Clock3, Info, Lock, TriangleAlert, X } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingAgendaOptions } from '@/api/generated/@tanstack/react-query.gen'
import { signOffRoomMatter } from '@/api/generated/sdk.gen'
import type { MemberItemResponse, RoomMatterResponse, RoomSummaryResponse } from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { isProblem } from '@/api/http'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { atMost, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { refreshMeetings } from '@/features/meetings/shared'
import { Callout } from '@/features/voting/VotePanel'
import { useKeyedWrite } from '@/features/voting/data'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { changedItems, lastChange, refreshRooms, roomRefusal, signedBefore, zoned } from './data'
import { changeId, focusAfterDialog, ROOM_HEADING, signOffLineId } from './focus'
import { rm, rmv } from './messages'
import { ForReview, MatterTitle, PaperList } from './parts'
import { dayOf, longWhen, shortWhen, stamp, TRACKER_TONE, type SignOffChoice } from './words'

const MAX_COMMENT = 4_000
const CHOICES: SignOffChoice[] = ['APPROVE', 'COMMENT', 'DECLINE']

/** A matter's number: the room's, else its place among the room's matters (never among a filtered list, review N2). */
function numberOf(s: RoomSummaryResponse, item: RoomMatterResponse): string {
  return item.number ?? String(s.items.indexOf(item) + 1)
}

/**
 * An invitee's room while it is open (board R3): what a sign-off is and who sees it; what is left to do by when; each
 * matter with its papers (Read opens the reader's own copy at the matter) and where their sign-off stands (Sign off,
 * or Change, with a warning when that matter's documents changed since). A matter they declared an interest in, or see
 * by its title only, is said so and cannot be signed off. [embedded]: an officer's own part of the room's page (review
 * B2), under the officers' tabs, without the opening lines the officer does not need.
 */
export function InviteeRoom({
  meeting: m,
  summary: s,
  embedded = false,
}: {
  meeting: CommitteeMeeting
  summary: RoomSummaryResponse
  embedded?: boolean
}) {
  const intl = useIntl()
  const agenda = useQuery(getMeetingAgendaOptions({ path: { meetingId: m.id } }))
  const [signing, setSigning] = useState<{ itemId: string; number: string }>()
  if (agenda.isPending) return <LoadingState rows={4} />
  if (agenda.isError) return <ErrorState error={agenda.error} onRetry={() => void agenda.refetch()} />
  const latest = agenda.data.latestRevision
  const changed = changedItems(agenda.data)
  const changedIn = (item: RoomMatterResponse) => lastChange(item, changed, latest)
  const stale = (item: RoomMatterResponse) => signedBefore(item.mine?.revision, changedIn(item))
  const published = new Map<string, MemberItemResponse>()
  for (const section of agenda.data.sections) for (const item of section.items) published.set(item.id, item)
  const zone = s.timeZone
  const due = zoned(intl, shortWhen(intl, s.closesAt, zone), zone)
  const reviewable = s.items.filter((i) => i.mayReview)
  const left = reviewable.filter((i) => !i.mine).length
  const firstStale = s.items.find((i) => i.mayReview && stale(i))
  const signingItem = signing ? s.items.find((i) => i.itemId === signing.itemId) : undefined
  return (
    <div className="flex flex-col gap-3.5">
      {embedded || !s.mySignOff ? null : (
        <Callout tone="info" icon={Info}>
          <span className="flex flex-col gap-0.5">
            <span>{intl.formatMessage(rm.intro)}</span>
            <span className="text-text-2">{intl.formatMessage(rm.officersOnly)}</span>
          </span>
        </Callout>
      )}
      {left ? (
        <LeftLine icon={Clock3} tone="warn">
          {intl.formatMessage(rmv.leftSome, { count: left, when: due })}
        </LeftLine>
      ) : firstStale ? (
        <LeftLine icon={Clock3} tone="warn">
          {intl.formatMessage(rmv.leftChanged, { number: numberOf(s, firstStale), when: due })}
        </LeftLine>
      ) : reviewable.length ? (
        <LeftLine icon={Check} tone="ok">
          {intl.formatMessage(rm.allDone)}
        </LeftLine>
      ) : null}
      <ForReview meta={intl.formatMessage(rmv.mattersRevision, { count: s.items.length, revision: latest })}>
        <ol className="flex flex-col">
          {s.items.map((item, i) => {
            const number = numberOf(s, item)
            const shown = published.get(item.itemId)
            const since = changedIn(item)
            return (
              <li key={item.itemId} className={cn('flex flex-col gap-2.5 p-4', i > 0 && 'border-t')}>
                <MatterTitle number={number} title={item.title ?? intl.formatMessage(rm.restrictedMatter)} />
                {since != null && since >= 2 ? (
                  <p className="text-meta text-muted-foreground">
                    {intl.formatMessage(rmv.changedIn, { revision: since })}
                  </p>
                ) : null}
                {item.access === 'FULL' || item.access === 'RECUSED' ? (
                  <PaperList meetingId={m.id} itemId={item.itemId} papers={shown?.papers ?? []} read />
                ) : null}
                <MatterSignOff
                  item={item}
                  number={number}
                  stale={stale(item)}
                  zone={zone}
                  onSign={() => {
                    setSigning({ itemId: item.itemId, number })
                  }}
                />
              </li>
            )
          })}
        </ol>
      </ForReview>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rm.copyNote)}</p>
      {signing && signingItem ? (
        <SignOffDialog
          meeting={m}
          summary={s}
          item={signingItem}
          number={signing.number}
          revision={latest}
          onClose={() => {
            setSigning(undefined)
          }}
        />
      ) : null}
    </div>
  )
}

function LeftLine({ icon: Icon, tone, children }: { icon: typeof Check; tone: 'ok' | 'warn'; children: string }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      <Icon
        aria-hidden="true"
        className={cn('mt-0.5 size-4 shrink-0', tone === 'ok' ? 'text-status-ok-fg' : 'text-status-warn-fg')}
      />
      <span>{children}</span>
    </p>
  )
}

/** Where the reader's sign-off on one matter stands, and its button. */
function MatterSignOff({
  item,
  number,
  stale,
  zone,
  onSign,
}: {
  item: RoomMatterResponse
  number: string
  stale: boolean
  zone: string
  onSign: () => void
}) {
  const intl = useIntl()
  const phone = usePhone()
  const row = cn('flex gap-x-3 gap-y-2', phone ? 'flex-col items-stretch' : 'flex-wrap items-center')
  const line = signOffLineId(item.itemId)
  if (item.access === 'RECUSED') {
    return (
      <p id={line} tabIndex={-1} className="text-sm text-text-2 outline-none">
        {intl.formatMessage(rm.recusedMatter)}
      </p>
    )
  }
  if (!item.mayReview) {
    // Seen by its title only (the paper rule): said so, rather than a matter with nothing to do (review N8).
    return item.access === 'TITLE' ? (
      <p id={line} tabIndex={-1} className="text-sm text-text-2 outline-none">
        {intl.formatMessage(rm.titleOnly)}
      </p>
    ) : null
  }
  const mine = item.mine
  if (!mine) {
    return (
      <div className={row}>
        <p id={line} tabIndex={-1} className="text-sm text-text-2 outline-none">
          {intl.formatMessage(rm.notYet)}
        </p>
        <Button aria-label={intl.formatMessage(rmv.signOffAria, { number })} onClick={onSign}>
          <Check aria-hidden="true" />
          {intl.formatMessage(rm.signOff)}
        </Button>
      </div>
    )
  }
  const change = (
    <Button
      id={changeId(item.itemId)}
      variant="outline"
      aria-label={intl.formatMessage(rmv.changeAria, { number })}
      onClick={onSign}
    >
      {intl.formatMessage(rm.change)}
    </Button>
  )
  if (stale) {
    return (
      <Callout tone="warn" icon={TriangleAlert}>
        <span className="flex flex-col items-start gap-2">
          <strong id={line} tabIndex={-1} className="font-semibold outline-none">
            {intl.formatMessage(rmv.changedSinceLine, { choice: mine.choice, revision: mine.revision })}
          </strong>
          {change}
        </span>
      </Callout>
    )
  }
  return (
    <div className={row}>
      <p id={line} tabIndex={-1} role="status" className="flex flex-1 items-start gap-2 text-sm outline-none">
        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-ok-fg" />
        {intl.formatMessage(rmv.done, {
          choice: mine.choice,
          revision: mine.revision,
          when: zoned(intl, stamp(intl, mine.at, zone), zone),
        })}
      </p>
      {change}
    </div>
  )
}

/** The refusals after which the page is read again (review S2): the room or the reader's place in it moved on. */
const MOVED_ON = new Set(['ROOM_NOT_OPEN', 'WRONG_STATE', 'NOT_ELIGIBLE', 'SIGNOFF_CONFLICT'])

/**
 * "Sign off on matter {n}" (board R3): Approve, Comment or Decline (each with what it means; none chosen for a first
 * sign-off, review S4), a comment (required to comment or decline), who sees it, and Continue, then the step-up where
 * the committee type asks for a fresh second factor; without it, Sign off records it at once (S3). The same sign-off
 * sent twice (a retry) is one. A refusal reads the room again; when the room closed or the matter is no longer the
 * reader's, the dialog closes and says why; when another window signed off meanwhile, it shows what stands now.
 */
function SignOffDialog({
  meeting: m,
  summary: s,
  item,
  number,
  revision,
  onClose,
}: {
  meeting: CommitteeMeeting
  summary: RoomSummaryResponse
  item: RoomMatterResponse
  number: string
  revision: number
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const write = useKeyedWrite()
  const withStepUp = useWithStepUp()
  // What stood when the dialog opened: another window's sign-off meanwhile is shown (SIGNOFF_CONFLICT).
  const [opened] = useState(item.mine?.at)
  const stepUp = s.policy.stepUpToSignOff
  const zone = s.timeZone
  const form = useAppForm<{ choice: SignOffChoice | ''; comment: string }>({
    defaultValues: { choice: item.mine?.choice ?? '', comment: item.mine?.comment ?? '' },
  })
  const now = item.mine && item.mine.at !== opened ? item.mine : undefined
  const room = { meetingId: m.id, forumId: m.forumId }
  return (
    <FormDialog
      size="list"
      form={form}
      title={intl.formatMessage(rmv.signOffTitle, { number })}
      description={intl.formatMessage(rmv.signOffLead, { title: item.title ?? '', revision })}
      submitLabel={intl.formatMessage(stepUp ? rm.continue : rm.signOff)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        if (!value.choice) return { fields: { choice: intl.formatMessage(rm.chooseOne) } }
        const choice = value.choice
        const comment = value.comment.trim()
        if (choice !== 'APPROVE' && !comment) return { fields: { comment: intl.formatMessage(rm.commentRequired) } }
        const body = { choice, ...(comment ? { comment } : {}) }
        try {
          await write([m.id, item.itemId, body], (key) =>
            withStepUp(() =>
              signOffRoomMatter({
                path: { meetingId: m.id, itemId: item.itemId },
                headers: { 'Idempotency-Key': key },
                body,
                throwOnError: true,
              }),
            ),
          )
          await refreshRooms(queryClient, room)
          toast.show(intl.formatMessage(rmv.recorded, { number }), 'success')
          onClose()
          focusAfterDialog([changeId(item.itemId), signOffLineId(item.itemId)])
          return undefined
        } catch (problem) {
          const reason = isProblem(problem) ? problem.reason : undefined
          if (reason && MOVED_ON.has(reason)) {
            await Promise.all([
              refreshRooms(queryClient, room),
              reason === 'ROOM_NOT_OPEN' || reason === 'WRONG_STATE' ? refreshMeetings(queryClient) : undefined,
            ])
          }
          if (reason === 'ROOM_NOT_OPEN' || reason === 'WRONG_STATE' || reason === 'NOT_ELIGIBLE') {
            // Nothing more to do here: the page now says where the room or the matter stands.
            toast.show(
              intl.formatMessage(reason === 'NOT_ELIGIBLE' ? rm.refusedNotEligible : rm.refusedRoomClosed),
              'error',
            )
            onClose()
            focusAfterDialog([signOffLineId(item.itemId), ROOM_HEADING])
            return undefined
          }
          if (isProblem(problem) && (problem.errors ?? []).some((e) => e.field === 'comment')) {
            return { fields: { comment: intl.formatMessage(rm.commentRequired) } }
          }
          return roomRefusal(intl, problem, s)
        }
      }}
      onClose={onClose}
    >
      {now ? (
        <p role="status" className="text-sm font-medium">
          {intl.formatMessage(rmv.nowOnRecord, {
            choice: now.choice,
            revision: now.revision,
            when: zoned(intl, stamp(intl, now.at, zone), zone),
          })}
        </p>
      ) : null}
      <form.AppField
        name="choice"
        validators={{ onDynamic: ({ value }) => (value ? undefined : intl.formatMessage(rm.chooseOne)) }}
      >
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(rm.yourSignOff)}
            required
            options={CHOICES.map((c) => ({
              value: c,
              label: <span className="font-medium">{intl.formatMessage(rm[`choice${c}`])}</span>,
              detail: intl.formatMessage(rm[`hint${c}`]),
            }))}
          />
        )}
      </form.AppField>
      <form.AppField
        name="comment"
        validators={{
          // Required to comment or decline (the board's "Write a comment."); at most 4,000 characters always.
          onDynamic: ({ value, fieldApi }) => {
            const choice = fieldApi.form.getFieldValue('choice')
            return (choice === 'COMMENT' || choice === 'DECLINE') && !value.trim()
              ? intl.formatMessage(rm.commentRequired)
              : atMost(MAX_COMMENT)({ value })
          },
        }}
      >
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(rm.comment)}
            hint={intl.formatMessage(rm.commentHint)}
            rows={3}
            dir="auto"
          />
        )}
      </form.AppField>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rm.commentOfficers)}</p>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(stepUp ? rm.confirmNext : rm.changeUntil)}</p>
    </FormDialog>
  )
}

const CHOICE_ICON = { APPROVE: CircleCheck, COMMENT: Info, DECLINE: X } as const

/**
 * A room that has closed, or was withdrawn after it opened, as its invitee sees it (board R3): the documents are gone;
 * their sign-offs stay, listed under the callout ("Matter 1 · Approved on revision 2, 25 Nov, 10:12 Dhaka time"), for
 * a withdrawn room too (review N9), which says they stay.
 */
export function EndedRoomBody({ summary: s }: { summary: RoomSummaryResponse }) {
  const intl = useIntl()
  const zone = s.timeZone
  const when = s.endedAt ?? s.closesAt
  return (
    <div className="flex flex-col gap-3.5">
      {s.state === 'WITHDRAWN' ? (
        <Callout tone="danger" icon={X} role="status">
          <span className="flex flex-col gap-0.5">
            <strong className="font-semibold">
              {intl.formatMessage(rmv.withdrawnCallout, { when: dayOf(intl, when, zone) })}
            </strong>
            <span className="text-text-2">{intl.formatMessage(rm.withdrawnStays)}</span>
          </span>
        </Callout>
      ) : (
        <Callout icon={Lock} role="status">
          <span className="flex flex-col gap-0.5">
            <strong className="font-semibold">
              {intl.formatMessage(rmv.closedCallout, { when: zoned(intl, longWhen(intl, when, zone), zone) })}
            </strong>
            <span className="text-text-2">{intl.formatMessage(rm.closedStays)}</span>
          </span>
        </Callout>
      )}
      <MySignOffs summary={s} />
    </div>
  )
}

/** "Your sign-offs": the reader's latest sign-off on each matter of an ended room, or that they gave none. */
export function MySignOffs({ summary: s }: { summary: RoomSummaryResponse }) {
  const intl = useIntl()
  const zone = s.timeZone
  const given = s.items.filter((i) => i.mine)
  return (
    <section aria-labelledby="room-mine" className="flex flex-col gap-1.5 rounded-lg border bg-card p-4">
      <h2 id="room-mine" className="text-base font-semibold">
        {intl.formatMessage(rm.yourSignOffs)}
      </h2>
      {given.length ? (
        <ul aria-label={intl.formatMessage(rm.yourSignOffs)}>
          {given.map((item) => {
            const mine = item.mine
            if (!mine) return null
            return (
              <li
                key={item.itemId}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-hover py-2.5 text-sm"
              >
                <span>{intl.formatMessage(rmv.matterN, { number: numberOf(s, item) })}</span>
                <Badge tone={TRACKER_TONE[mine.choice]} icon={CHOICE_ICON[mine.choice]}>
                  {intl.formatMessage(rmv.mineLine, {
                    choice: mine.choice,
                    revision: mine.revision,
                    when: zoned(intl, stamp(intl, mine.at, zone), zone),
                  })}
                </Badge>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(rm.noneGiven)}</p>
      )}
    </section>
  )
}
