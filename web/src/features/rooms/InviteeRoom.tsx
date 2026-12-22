import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, CircleCheck, Clock3, Info, Lock, TriangleAlert, X } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingAgendaOptions } from '@/api/generated/@tanstack/react-query.gen'
import { signOffRoomMatter } from '@/api/generated/sdk.gen'
import type {
  MeetingResponse,
  MemberItemResponse,
  RoomMatterResponse,
  RoomSummaryResponse,
} from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { atMost, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { Callout } from '@/features/voting/VotePanel'
import { useKeyedWrite } from '@/features/voting/data'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { changedItems, refreshRooms, roomRefusal } from './data'
import { rm, rmv } from './messages'
import { ForReview, MatterTitle, PaperList } from './OfficerRoom'
import { dayOf, longWhen, shortWhen, stamp, TRACKER_TONE, type SignOffChoice } from './words'

const MAX_COMMENT = 4_000
const CHOICES: SignOffChoice[] = ['APPROVE', 'COMMENT', 'DECLINE']

/** A matter's number: the room's, else its place. */
function numberOf(item: Pick<RoomMatterResponse, 'number'>, index: number): string {
  return item.number ?? String(index + 1)
}

/** Whether [item]'s sign-off is on an earlier revision than the one published now ("the documents changed since"). */
function stale(item: RoomMatterResponse, latest: number | undefined): boolean {
  return item.mine != null && latest != null && item.mine.revision < latest
}

/**
 * An invitee's room while it is open (board R3): what a sign-off is and who sees it; what is left to do by when; each
 * matter with its papers (Read opens the reader's own copy at the matter) and where their sign-off stands (Sign off,
 * or Change, with a warning when the documents changed since). A matter they declared an interest in, or may not see
 * in full, is said so and cannot be signed off.
 */
export function InviteeRoom({ meeting: m, summary: s }: { meeting: MeetingResponse; summary: RoomSummaryResponse }) {
  const intl = useIntl()
  const agenda = useQuery(getMeetingAgendaOptions({ path: { meetingId: m.id } }))
  const [signing, setSigning] = useState<{ item: RoomMatterResponse; number: string }>()
  if (agenda.isPending) return <LoadingState rows={4} />
  if (agenda.isError) return <ErrorState error={agenda.error} onRetry={() => void agenda.refetch()} />
  const latest = agenda.data.latestRevision
  const changed = changedItems(agenda.data)
  const published = new Map<string, MemberItemResponse>()
  for (const section of agenda.data.sections) for (const item of section.items) published.set(item.id, item)
  const zone = s.timeZone
  const due = shortWhen(intl, s.closesAt, zone)
  const reviewable = s.items.filter((i) => i.mayReview)
  const left = reviewable.filter((i) => !i.mine).length
  const firstStale = s.items.findIndex((i) => i.mayReview && stale(i, latest))
  return (
    <div className="flex flex-col gap-3.5">
      <Callout tone="info" icon={Info}>
        <span className="flex flex-col gap-0.5">
          <span>{intl.formatMessage(rm.intro)}</span>
          <span className="text-text-2">{intl.formatMessage(rm.officersOnly)}</span>
        </span>
      </Callout>
      {left ? (
        <LeftLine icon={Clock3} tone="warn">
          {intl.formatMessage(rmv.leftSome, { count: left, when: due })}
        </LeftLine>
      ) : firstStale >= 0 ? (
        <LeftLine icon={Clock3} tone="warn">
          {intl.formatMessage(rmv.leftChanged, {
            number: numberOf(s.items[firstStale] ?? { number: null }, firstStale),
            when: due,
          })}
        </LeftLine>
      ) : reviewable.length ? (
        <LeftLine icon={Check} tone="ok">
          {intl.formatMessage(rm.allDone)}
        </LeftLine>
      ) : null}
      <ForReview meta={intl.formatMessage(rmv.mattersRevision, { count: s.items.length, revision: latest })}>
        <ol className="flex flex-col">
          {s.items.map((item, i) => {
            const number = numberOf(item, i)
            const shown = published.get(item.itemId)
            return (
              <li key={item.itemId} className={cn('flex flex-col gap-2.5 p-4', i > 0 && 'border-t')}>
                <MatterTitle number={number} title={item.title ?? intl.formatMessage(rm.restrictedMatter)} />
                {changed.has(item.itemId) ? (
                  <p className="text-meta text-muted-foreground">
                    {intl.formatMessage(rmv.changedIn, { revision: latest })}
                  </p>
                ) : null}
                {item.access === 'FULL' || item.access === 'RECUSED' ? (
                  <PaperList meetingId={m.id} itemId={item.itemId} papers={shown?.papers ?? []} read />
                ) : null}
                <MatterSignOff
                  item={item}
                  number={number}
                  latest={latest}
                  zone={zone}
                  onSign={() => {
                    setSigning({ item, number })
                  }}
                />
              </li>
            )
          })}
        </ol>
      </ForReview>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rm.copyNote)}</p>
      {signing ? (
        <SignOffDialog
          meeting={m}
          item={signing.item}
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

/** Where the invitee's sign-off on one matter stands, and its button. */
function MatterSignOff({
  item,
  number,
  latest,
  zone,
  onSign,
}: {
  item: RoomMatterResponse
  number: string
  latest: number
  zone: string
  onSign: () => void
}) {
  const intl = useIntl()
  const phone = usePhone()
  const row = cn('flex gap-x-3 gap-y-2', phone ? 'flex-col items-stretch' : 'flex-wrap items-center')
  if (item.access === 'RECUSED') {
    return <p className="text-sm text-text-2">{intl.formatMessage(rm.recusedMatter)}</p>
  }
  if (!item.mayReview) return null
  const mine = item.mine
  if (!mine) {
    return (
      <div className={row}>
        <p className="text-sm text-text-2">{intl.formatMessage(rm.notYet)}</p>
        <Button aria-label={intl.formatMessage(rmv.signOffAria, { number })} onClick={onSign}>
          <Check aria-hidden="true" />
          {intl.formatMessage(rm.signOff)}
        </Button>
      </div>
    )
  }
  const change = (
    <Button variant="outline" aria-label={intl.formatMessage(rmv.changeAria, { number })} onClick={onSign}>
      {intl.formatMessage(rm.change)}
    </Button>
  )
  if (stale(item, latest)) {
    return (
      <Callout tone="warn" icon={TriangleAlert}>
        <span className="flex flex-col items-start gap-2">
          <strong className="font-semibold">
            {intl.formatMessage(rmv.changedSinceLine, { choice: mine.choice, revision: mine.revision })}
          </strong>
          {change}
        </span>
      </Callout>
    )
  }
  return (
    <div className={row}>
      <p role="status" className="flex flex-1 items-start gap-2 text-sm">
        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-ok-fg" />
        {intl.formatMessage(rmv.done, {
          choice: mine.choice,
          revision: mine.revision,
          when: stamp(intl, mine.at, zone),
        })}
      </p>
      {change}
    </div>
  )
}

/**
 * "Sign off on matter {n}" (board R3): Approve, Comment or Decline (each with what it means), a comment (required to
 * comment or decline), who sees it, and Continue, then the step-up where the committee type asks for a fresh second
 * factor. The same sign-off sent twice (a retry) is one.
 */
function SignOffDialog({
  meeting: m,
  item,
  number,
  revision,
  onClose,
}: {
  meeting: MeetingResponse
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
  const form = useAppForm<{ choice: SignOffChoice; comment: string }>({
    defaultValues: { choice: item.mine?.choice ?? 'APPROVE', comment: item.mine?.comment ?? '' },
  })
  return (
    <FormDialog
      size="list"
      form={form}
      title={intl.formatMessage(rmv.signOffTitle, { number })}
      description={intl.formatMessage(rmv.signOffLead, { title: item.title ?? '', revision })}
      submitLabel={intl.formatMessage(rm.continue)}
      onSubmit={async (value): Promise<Refusal | undefined> => {
        const comment = value.comment.trim()
        if (value.choice !== 'APPROVE' && !comment)
          return { fields: { comment: intl.formatMessage(rm.commentRequired) } }
        const body = { choice: value.choice, ...(comment ? { comment } : {}) }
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
          await refreshRooms(queryClient)
          toast.show(intl.formatMessage(rmv.recorded, { number }), 'success')
          onClose()
          return undefined
        } catch (problem) {
          if (isProblem(problem) && problem.reason === 'ROOM_NOT_OPEN') return intl.formatMessage(rm.refusedRoomClosed)
          if (isProblem(problem) && (problem.errors ?? []).some((e) => e.field === 'comment')) {
            return { fields: { comment: intl.formatMessage(rm.commentRequired) } }
          }
          return roomRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="choice">
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(rm.yourSignOff)}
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
          onDynamic: ({ value, fieldApi }) =>
            fieldApi.form.getFieldValue('choice') !== 'APPROVE' && !value.trim()
              ? intl.formatMessage(rm.commentRequired)
              : atMost(MAX_COMMENT)({ value }),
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
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rm.confirmNext)}</p>
    </FormDialog>
  )
}

const CHOICE_ICON = { APPROVE: CircleCheck, COMMENT: Info, DECLINE: X } as const

/**
 * A room that has closed, or was withdrawn after it opened, as its invitee sees it (board R3): the documents are gone;
 * their sign-offs stay, listed under a closed room ("Matter 1 · Approved on revision 2, 25 Nov, 10:12").
 */
export function EndedRoomBody({ summary: s }: { summary: RoomSummaryResponse }) {
  const intl = useIntl()
  const zone = s.timeZone
  const when = s.endedAt ?? s.closesAt
  if (s.state === 'WITHDRAWN') {
    return (
      <Callout tone="danger" icon={X} role="status">
        <span className="flex flex-col gap-0.5">
          <strong className="font-semibold">
            {intl.formatMessage(rmv.withdrawnCallout, { when: dayOf(intl, when, zone) })}
          </strong>
          <span className="text-text-2">{intl.formatMessage(rm.withdrawnStays)}</span>
        </span>
      </Callout>
    )
  }
  const given = s.items.filter((i) => i.mine)
  return (
    <div className="flex flex-col gap-3.5">
      <Callout icon={Lock} role="status">
        <span className="flex flex-col gap-0.5">
          <strong className="font-semibold">
            {intl.formatMessage(rmv.closedCallout, { when: longWhen(intl, when, zone) })}
          </strong>
          <span className="text-text-2">{intl.formatMessage(rm.closedStays)}</span>
        </span>
      </Callout>
      <section aria-labelledby="room-mine" className="flex flex-col gap-1.5 rounded-[10px] border bg-card p-4">
        <h2 id="room-mine" className="text-base font-semibold">
          {intl.formatMessage(rm.yourSignOffs)}
        </h2>
        {given.length ? (
          <ul aria-label={intl.formatMessage(rm.yourSignOffs)}>
            {given.map((item, i) => {
              const mine = item.mine
              if (!mine) return null
              return (
                <li
                  key={item.itemId}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-hover py-2.5 text-sm"
                >
                  <span>{intl.formatMessage(rmv.matterN, { number: numberOf(item, i) })}</span>
                  <Badge tone={TRACKER_TONE[mine.choice]} icon={CHOICE_ICON[mine.choice]}>
                    {intl.formatMessage(rmv.mineLine, {
                      choice: mine.choice,
                      revision: mine.revision,
                      when: stamp(intl, mine.at, zone),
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
    </div>
  )
}
