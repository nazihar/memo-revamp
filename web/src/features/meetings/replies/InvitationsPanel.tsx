import { useQuery } from '@tanstack/react-query'
import { Send, UserRound } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { getMeetingInvitationsOptions, getMeetingRsvpsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { InviteeResponse, MeetingResponse, ReplyResponse } from '@/api/generated/types.gen'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Badge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { RowActions } from '@/components/page/RowActions'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from '@/components/ui/table'
import { useSession } from '@/features/auth/session'
import { QuorumForecast } from '@/features/meetings/attendance/QuorumForecast'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { rm, rmv } from './messages'
import { RecordDialog } from './RecordDialog'
import { ResendDialog } from './ResendDialog'
import { howWords, replyWords, shortWhen } from './words'

/** Every invited person, each alternate standing in right after the member they stand in for (flow W1). */
function inOrder(people: InviteeResponse[]): InviteeResponse[] {
  const standing = (p: InviteeResponse) => p.reply?.standingInFor?.userId
  const placed = new Set<string>()
  const ordered: InviteeResponse[] = []
  for (const p of people) {
    if (standing(p) && people.some((m) => m.userId === standing(p))) continue
    ordered.push(p)
    placed.add(p.userId)
    for (const a of people) {
      if (standing(a) === p.userId) {
        ordered.push(a)
        placed.add(a.userId)
      }
    }
  }
  return ordered.concat(people.filter((p) => !placed.has(p.userId)))
}

/** "Member", "Alternate for Demo Director", "Guest". */
function roleWords(intl: IntlShape, p: InviteeResponse): string {
  if (p.reply?.standingInFor) return intl.formatMessage(rmv.alternateFor, { name: p.reply.standingInFor.name })
  if (p.reply) return intl.formatMessage(rm[p.reply.capacity])
  return intl.formatMessage(p.guest ? rm.GUEST : rm.MEMBER)
}

/** Where the person's invitation stands, with the relay's answer: "Sent 3 Dec, 15:40 (update)"; a failed one apart. */
function invitationWords(intl: IntlShape, p: InviteeResponse): { text: string; failed?: boolean } {
  const at = p.lastSentAt ? shortWhen(intl, p.lastSentAt) : ''
  switch (p.state) {
    case 'NOT_INVITED':
      // A member who answers but cannot hold the invitation (no sign-in, or not cleared): the secretary records for them.
      return { text: intl.formatMessage(p.invitable ? rm.notSent : rm.notInvitable) }
    case 'UNINVITED':
      return { text: intl.formatMessage(rmv.withdrawnOn, { at }) }
    case 'CANCELLED':
      return { text: intl.formatMessage(rmv.cancelSentOn, { at }) }
    case 'INVITED':
      break
  }
  const kind = intl.formatMessage(rm[p.lastKind ?? 'INVITATION'])
  if (p.emailOff || !p.delivery) return { text: intl.formatMessage(rm.appOnly) }
  switch (p.delivery.state) {
    case 'SENT':
      return {
        text: intl.formatMessage(rmv.sentOn, { kind, at: shortWhen(intl, p.delivery.sentAt ?? p.lastSentAt ?? '') }),
      }
    case 'FAILED':
      return { text: intl.formatMessage(rmv.failedDetail, { kind, at }), failed: true }
    case 'PENDING':
      return {
        text:
          p.delivery.attempts > 0
            ? intl.formatMessage(rmv.retrying, { attempts: p.delivery.attempts })
            : intl.formatMessage(rm.waiting),
      }
  }
}

/** The reply's badge: a yes green, apologies grey, not yet (or for the old time) amber. */
function replyTone(reply: ReplyResponse | null | undefined): Tone {
  if (!reply?.answer || reply.stale) return 'warn'
  return reply.answer === 'APOLOGIES' ? 'neutral' : 'ok'
}

/** One of the replies' tiles: "Yes 5 · 5 in person · 0 online". */
function Tile({ label, value, sub, className }: { label: string; value: string; sub?: string; className?: string }) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-0.5 rounded-[10px] border bg-card px-3 py-2.5 sm:px-4 sm:py-3',
        className,
      )}
    >
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className="text-2xl font-semibold tabular-nums sm:text-figure">{value}</span>
      {sub ? <span className="text-xs text-muted-foreground">{sub}</span> : null}
    </div>
  )
}

/**
 * The "Invitations and replies" tab of the meeting page for its officers (flow W1; the `Meeting` boards as redrawn on
 * 2026-12-17): when the invitations went out and the last message, with "Resend" (to those who have not replied or to
 * everyone); the replies so far as tiles (Yes with in person and online, Apologies with the alternates sent, Not yet,
 * For the old time when any, Members attending); the quorum forecast in one box while the meeting is scheduled; and per
 * person their name with their role under it (an alternate indented under the member they stand in for), the reply as
 * a badge with their note, how it reached memo (with who recorded it), and where their invitation stands, a failed one
 * a red "Not delivered". Each row's ⋯ menu records an answer given by email, phone or in person (W2) and resends the
 * invitation (W3). The chair reads only. A table in a card on desktop, one card per person on phones (Rules §6), the
 * row's ⋯ a bottom sheet "Actions for {name}" there.
 */
export function InvitationsPanel({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const session = useSession()
  const phone = usePhone()
  const listId = useId()
  const me = session.data?.user?.id
  const panel = useQuery(getMeetingInvitationsOptions({ path: { meetingId: m.id } }))
  const replies = useQuery(getMeetingRsvpsOptions({ path: { meetingId: m.id } }))
  const [recording, setRecording] = useState<ReplyResponse>()
  const [resending, setResending] = useState<{ only?: InviteeResponse }>()

  if (panel.isPending || replies.isPending) return <LoadingState rows={4} />
  if (panel.isError || replies.isError) {
    return (
      <ErrorState
        error={panel.error ?? replies.error}
        onRetry={() => {
          void panel.refetch()
          void replies.refetch()
        }}
      />
    )
  }
  const data = panel.data
  const counts = replies.data.counts
  const members = replies.data.members
  const canRecord = replies.data.canRecord
  const people = inOrder(data.people)
  const invitation = m.invitation
  const title = intl.formatMessage(rm.tabReplies)
  const standIns = people.flatMap((p) =>
    p.reply?.standingInFor
      ? [intl.formatMessage(rmv.standsFor, { name: p.name, member: p.reply.standingInFor.name })]
      : [],
  )

  const rows = people.map((p) => {
    const reply = p.reply
    const record = canRecord && reply != null && p.userId !== me ? reply : undefined
    const resend = data.canResend && p.state === 'INVITED'
    const recorded =
      reply?.recordedBy && reply.how !== 'IN_APP' && reply.answeredAt
        ? reply.howNote
          ? intl.formatMessage(rmv.recordedNote, {
              name: reply.recordedBy.name,
              at: shortWhen(intl, reply.answeredAt),
              note: reply.howNote,
            })
          : intl.formatMessage(rmv.recordedOn, { name: reply.recordedBy.name, at: shortWhen(intl, reply.answeredAt) })
        : undefined
    const menu: ReactNode =
      record || resend ? (
        <ResponsiveMenu label={intl.formatMessage(rmv.actionsFor, { name: p.name })}>
          {record ? (
            <ResponsiveMenuItem
              onSelect={() => {
                setRecording(record)
              }}
            >
              {intl.formatMessage(rm.record)}
            </ResponsiveMenuItem>
          ) : null}
          {resend ? (
            <ResponsiveMenuItem
              onSelect={() => {
                setResending({ only: p })
              }}
            >
              {intl.formatMessage(rm.resendPerson)}
            </ResponsiveMenuItem>
          ) : null}
        </ResponsiveMenu>
      ) : null
    return {
      person: p,
      alternate: reply?.standingInFor != null,
      role: roleWords(intl, p),
      reply: reply ? replyWords(intl, reply) : intl.formatMessage(rm.none),
      tone: replyTone(reply),
      note: reply?.note ? intl.formatMessage(rmv.memberNote, { note: reply.note }) : undefined,
      how: reply?.how ? howWords(intl, reply.how) : undefined,
      recorded,
      invitation: invitationWords(intl, p),
      menu,
    }
  })
  const notDelivered = <Badge tone="danger">{intl.formatMessage(rm.notDelivered)}</Badge>

  return (
    <section aria-labelledby="meeting-replies" className="flex flex-col gap-4 text-sm">
      <h2 id="meeting-replies" className="sr-only">
        {title}
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-col gap-0.5 text-meta text-muted-foreground">
          {!data.created ? (
            <p>{intl.formatMessage(rm.notCreated)}</p>
          ) : invitation?.sentAt ? (
            <p>
              {invitation.lastSentAt && invitation.lastSentAt !== invitation.sentAt
                ? intl.formatMessage(rmv.sentWithLast, {
                    at: shortWhen(intl, invitation.sentAt),
                    last: shortWhen(intl, invitation.lastSentAt),
                  })
                : intl.formatMessage(rmv.invitationsSent, { at: shortWhen(intl, invitation.sentAt) })}
            </p>
          ) : null}
          {data.cancelled ? <p>{intl.formatMessage(rm.cancelledSent)}</p> : null}
          {data.pending && !data.cancelled ? <p>{intl.formatMessage(rm.pending)}</p> : null}
        </div>
        {data.canResend ? (
          <Button
            variant="outline"
            onClick={() => {
              setResending({})
            }}
          >
            <Send aria-hidden="true" />
            {intl.formatMessage(rm.resendAction)}
          </Button>
        ) : null}
      </div>
      <div
        role="group"
        aria-label={intl.formatMessage(rm.tilesLabel)}
        className="grid grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))] sm:gap-3"
      >
        <Tile
          label={intl.formatMessage(rm.tileYes)}
          value={intl.formatNumber(counts.inPerson + counts.remote)}
          sub={intl.formatMessage(rmv.tileYesSub, { inPerson: counts.inPerson, remote: counts.remote })}
        />
        <Tile
          label={intl.formatMessage(rm.tileApologies)}
          value={intl.formatNumber(counts.apologies)}
          {...(standIns.length ? { sub: intl.formatMessage(rmv.tileAlternates, { count: standIns.length }) } : {})}
        />
        <Tile label={intl.formatMessage(rm.tileNotYet)} value={intl.formatNumber(counts.noAnswer)} />
        {counts.stale ? (
          <Tile
            label={intl.formatMessage(rm.tileStale)}
            value={intl.formatNumber(counts.stale)}
            sub={intl.formatMessage(rm.tileStaleSub)}
          />
        ) : null}
        {members.total ? (
          <Tile
            className="max-sm:hidden"
            label={intl.formatMessage(rm.tileMembers)}
            value={intl.formatMessage(rmv.tileMembersValue, {
              attending: members.inPerson + members.remote,
              total: members.total,
            })}
            {...(standIns.length ? { sub: intl.formatList(standIns) } : {})}
          />
        ) : null}
      </div>
      {m.status === 'SCHEDULED' ? <QuorumForecast meeting={m} /> : null}
      {!rows.length ? (
        data.created ? (
          <div className="rounded-lg border bg-card">
            <EmptyState icon={UserRound} title={intl.formatMessage(rm.nobody)} />
          </div>
        ) : null
      ) : phone ? (
        <>
          <h3 id={listId} className="sr-only">
            {title}
          </h3>
          <ul aria-labelledby={listId} className="flex flex-col rounded-lg border bg-card">
            {rows.map((r) => (
              <li
                key={r.person.userId}
                className={cn('flex items-start gap-2 border-t py-3 ps-3 pe-1 first:border-t-0', r.alternate && 'ps-7')}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col">
                      <span className="font-medium">{r.person.name}</span>
                      <span className="text-xs text-muted-foreground">{r.role}</span>
                    </div>
                    <Badge tone={r.tone}>{r.reply}</Badge>
                  </div>
                  {r.note ? <span className="text-xs text-muted-foreground">{r.note}</span> : null}
                  <span className="text-xs text-muted-foreground">
                    {[r.how, r.recorded, r.invitation.failed ? undefined : r.invitation.text]
                      .filter((w) => w !== undefined)
                      .join(' · ')}
                  </span>
                  {r.invitation.failed ? (
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {notDelivered}
                      {r.invitation.text}
                    </span>
                  ) : null}
                </div>
                {r.menu}
              </li>
            ))}
          </ul>
        </>
      ) : (
        // The kit's table on DataTable's card, its header in the kit's own look (owner feedback 2026-12-19).
        <div className="rounded-lg border bg-card text-card-foreground">
          <Table className="min-w-[45rem]">
            <caption className="sr-only">{title}</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {[rm.colName, rm.colReply, rm.colHow, rm.colInvitation].map((col, i) => (
                  <TableHead key={col.id} scope="col" className={i === 0 ? 'ps-4' : 'w-[14rem]'}>
                    {intl.formatMessage(col)}
                  </TableHead>
                ))}
                <TableHead scope="col" className="w-12">
                  <span className="sr-only">{intl.formatMessage(rm.colActions)}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.person.userId} className="hover:bg-transparent">
                  <TableRowHead className={cn('py-3 ps-4 align-top', r.alternate && 'ps-8')}>
                    <span className={cn('flex flex-col gap-px', r.alternate && 'border-s-2 border-border ps-4')}>
                      <span className="font-medium">{r.person.name}</span>
                      <span className="text-xs font-normal text-muted-foreground">{r.role}</span>
                    </span>
                  </TableRowHead>
                  <TableCell className="py-3 align-top">
                    <span className="flex flex-col items-start gap-1">
                      <Badge tone={r.tone}>{r.reply}</Badge>
                      {r.note ? <span className="text-xs text-muted-foreground">{r.note}</span> : null}
                    </span>
                  </TableCell>
                  <TableCell className="py-3 align-top">
                    <span className="block first-letter:uppercase">{r.how ?? intl.formatMessage(rm.none)}</span>
                    {r.recorded ? <span className="block text-xs text-muted-foreground">{r.recorded}</span> : null}
                  </TableCell>
                  <TableCell className="py-3 align-top text-meta text-text-2">
                    {r.invitation.failed ? (
                      <span className="flex flex-col items-start gap-1">
                        {notDelivered}
                        <span className="text-xs text-muted-foreground">{r.invitation.text}</span>
                      </span>
                    ) : (
                      r.invitation.text
                    )}
                  </TableCell>
                  <TableCell className="py-2 pe-2 align-top">
                    <RowActions>{r.menu}</RowActions>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {recording ? (
        <RecordDialog
          meeting={m}
          reply={recording}
          onClose={() => {
            setRecording(undefined)
          }}
        />
      ) : null}
      {resending ? (
        <ResendDialog
          meetingId={m.id}
          people={data.people}
          {...(resending.only ? { only: resending.only } : {})}
          onClose={() => {
            setResending(undefined)
          }}
        />
      ) : null}
    </section>
  )
}
