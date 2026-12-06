import { useQuery } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { getMeetingInvitationsOptions, getMeetingRsvpsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { InviteeResponse, MeetingResponse, ReplyResponse } from '@/api/generated/types.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from '@/components/ui/table'
import { useSession } from '@/features/auth/session'
import { ForecastLines } from '@/features/meetings/attendance/ForecastLines'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { mmv } from '@/features/meetings/messages'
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

/** Where the person's invitation stands, with the relay's answer: "Sent 3 Dec, 15:40 (update)", "Not delivered …". */
function invitationWords(intl: IntlShape, p: InviteeResponse): string {
  const at = p.lastSentAt ? shortWhen(intl, p.lastSentAt) : ''
  switch (p.state) {
    case 'NOT_INVITED':
      // A member who answers but cannot hold the invitation (no sign-in, or not cleared): the secretary records for them.
      return intl.formatMessage(p.invitable ? rm.notSent : rm.notInvitable)
    case 'UNINVITED':
      return intl.formatMessage(rmv.withdrawnOn, { at })
    case 'CANCELLED':
      return intl.formatMessage(rmv.cancelSentOn, { at })
    case 'INVITED':
      break
  }
  const kind = intl.formatMessage(rm[p.lastKind ?? 'INVITATION'])
  if (p.emailOff || !p.delivery) return intl.formatMessage(rm.appOnly)
  switch (p.delivery.state) {
    case 'SENT':
      return intl.formatMessage(rmv.sentOn, { kind, at: shortWhen(intl, p.delivery.sentAt ?? p.lastSentAt ?? '') })
    case 'FAILED':
      return intl.formatMessage(rmv.failedOn, { kind, at })
    case 'PENDING':
      return p.delivery.attempts > 0
        ? intl.formatMessage(rmv.retrying, { attempts: p.delivery.attempts })
        : intl.formatMessage(rm.waiting)
  }
}

/**
 * The "Invitations and replies" tab of the meeting page for its officers (flow W1): when the invitations went out and
 * the last message, the replies counted ("5 yes (3 in person, 2 online) · 1 apology · 1 not yet · 1 for the old time"),
 * and per person their role, reply with their note, how it reached memo (with who recorded it), and where their
 * invitation stands. Each row's ⋯ menu records an answer given by email, phone or in person (W2) and resends the
 * invitation (W3); "Resend…" resends to those who have not replied or to everyone. The chair reads only.
 *
 * Redesign E09 T6 (design §4.3, the `Meeting` boards): a table in a card on desktop, one card per person on phones
 * (Rules §6), the row's ⋯ a bottom sheet "Actions for {name}" there.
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
        <ResponsiveMenu size="room" label={intl.formatMessage(rmv.actionsFor, { name: p.name })}>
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
      note: reply?.note ? intl.formatMessage(rmv.memberNote, { note: reply.note }) : undefined,
      how: reply?.how ? howWords(intl, reply.how) : intl.formatMessage(rm.none),
      recorded,
      invitation: invitationWords(intl, p),
      menu,
    }
  })

  return (
    <section aria-labelledby="meeting-replies" className="flex flex-col gap-4 text-room">
      <h2 id="meeting-replies" className="sr-only">
        {title}
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5 text-sm">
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
            size="room"
            onClick={() => {
              setResending({})
            }}
          >
            <Send aria-hidden="true" />
            {intl.formatMessage(rm.resendAction)}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <p className="font-semibold">
          {intl.formatMessage(rmv.repliesLine, {
            yes: counts.inPerson + counts.remote,
            inPerson: counts.inPerson,
            remote: counts.remote,
            apologies: counts.apologies,
            noAnswer: counts.noAnswer,
            stale: counts.stale,
          })}
        </p>
        {members.total ? (
          <p>
            {intl.formatMessage(rmv.membersLine, {
              attending: members.inPerson + members.remote,
              total: members.total,
            })}
          </p>
        ) : null}
        {m.status === 'SCHEDULED' ? <ForecastLines meeting={m} /> : null}
      </div>
      {!rows.length ? (
        data.created ? (
          <p className="text-sm">{intl.formatMessage(rm.nobody)}</p>
        ) : null
      ) : phone ? (
        <>
          <h3 id={listId} className="sr-only">
            {title}
          </h3>
          <ul aria-labelledby={listId} className="flex flex-col border-t border-border/70">
            {rows.map((r) => (
              <li
                key={r.person.userId}
                className={cn('flex items-start gap-2 border-b border-border/70 py-3', r.alternate && 'ps-4')}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-medium">{r.person.name}</span>
                  <span className="text-xs text-muted-foreground">{r.role}</span>
                  <span className="font-semibold">{r.reply}</span>
                  {r.note ? <span className="text-sm text-muted-foreground">{r.note}</span> : null}
                  <span className="text-sm">
                    {r.recorded ? intl.formatMessage(mmv.dot, { first: r.how, second: r.recorded }) : r.how}
                  </span>
                  <span className="text-[0.8125rem] text-muted-foreground">{r.invitation}</span>
                </div>
                {r.menu}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="overflow-hidden rounded-[10px] border bg-card text-card-foreground">
          <Table className="min-w-[48rem]">
            <caption className="sr-only">{title}</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {[rm.colName, rm.colRole, rm.colReply, rm.colHow, rm.colInvitation].map((col, i) => (
                  <TableHead key={col.id} scope="col" className={cn('text-[0.8125rem]', i === 0 && 'ps-4')}>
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
                  <TableRowHead className={cn('py-2.5 ps-4 align-top', r.alternate && 'ps-8')}>
                    {r.person.name}
                  </TableRowHead>
                  <TableCell className="py-2.5 align-top">{r.role}</TableCell>
                  <TableCell className="py-2.5 align-top">
                    <span className="block">{r.reply}</span>
                    {r.note ? <span className="block text-muted-foreground">{r.note}</span> : null}
                  </TableCell>
                  <TableCell className="py-2.5 align-top">
                    <span className="block">{r.how}</span>
                    {r.recorded ? <span className="block text-xs text-muted-foreground">{r.recorded}</span> : null}
                  </TableCell>
                  <TableCell className="py-2.5 align-top text-[0.8125rem]">{r.invitation}</TableCell>
                  <TableCell className="py-1.5 text-end align-top">{r.menu}</TableCell>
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
