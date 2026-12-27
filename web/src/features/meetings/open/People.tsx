import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock3, UserPlus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import { getMeetingRsvpsOptions, listGuestMemosOptions } from '@/api/generated/@tanstack/react-query.gen'
import { addMeetingGuest, removeMeetingGuest } from '@/api/generated/sdk.gen'
import type { MeetingGuestResponse, MeetingResponse, ReplyResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Initials } from '@/components/ui/initials'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { useSession } from '@/features/auth/session'
import { CardFrame } from '@/features/memo/aside/state-card'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { useTerms } from '@/features/terms/terms'
import { cn } from '@/lib/utils'
import { meetingFieldProblems } from '../form'
import { refreshReplies } from '../replies/words'
import { imv } from '../memo/messages'
import { Notice } from '../memo/Notice'
import { om, omv } from './messages'
import { useStep } from './use-step'
import { openRefusal, organises } from './words'

/** Someone's answer in the words of the People card. */
function answerWords(reply: ReplyResponse | undefined, sent: boolean, me: boolean): MessageDescriptor {
  if (!sent) return om.notInvited
  if (!reply?.answer || reply.stale) return me ? om.youNotReplied : om.notReplied
  if (reply.answer === 'APOLOGIES') return om.notAttending
  return reply.answer === 'REMOTE' ? om.attendingOnline : om.attending
}

/**
 * "People (4)" (board 4): the organiser, then everyone invited with their answer, which everyone at the meeting sees. The
 * organiser invites and removes people here until the meeting has ended.
 */
export function People({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const session = useSession()
  const me = session.data?.user?.id
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<MeetingGuestResponse>()
  const sent = m.status !== 'DRAFT'
  const replies = useQuery({ ...getMeetingRsvpsOptions({ path: { meetingId: m.id } }), enabled: sent })
  const byId = new Map((replies.data?.people ?? []).map((p) => [p.userId, p]))
  const changeable = organises(m) && ['DRAFT', 'SCHEDULED', 'IN_PROGRESS'].includes(m.status)
  const guests = [...m.guests].sort((a, b) => a.name.localeCompare(b.name, intl.locale))
  return (
    <CardFrame
      id="meeting-people"
      title={intl.formatMessage(omv.people, { count: guests.length + 1 })}
      className="text-sm print:hidden"
      end={
        changeable ? (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:min-h-11"
            onClick={() => {
              setInviting(true)
            }}
          >
            <UserPlus aria-hidden="true" />
            {intl.formatMessage(om.invite)}
          </Button>
        ) : undefined
      }
    >
      <ul className="flex flex-col divide-y divide-border/60">
        <PersonRow name={m.organiser?.name ?? ''} words={intl.formatMessage(om.organiser)} />
        {guests.map((g) => {
          const words = answerWords(byId.get(g.userId), sent, g.userId === me)
          return (
            <PersonRow
              key={g.userId}
              name={g.name}
              words={sent && replies.isPending ? '' : intl.formatMessage(words)}
              late={words === om.notReplied || words === om.youNotReplied}
            >
              {changeable ? (
                <ResponsiveMenu size="icon-sm" label={intl.formatMessage(omv.actionsFor, { name: g.name })}>
                  <ResponsiveMenuItem
                    destructive
                    onSelect={() => {
                      setRemoving(g)
                    }}
                  >
                    {intl.formatMessage(om.remove)}
                  </ResponsiveMenuItem>
                </ResponsiveMenu>
              ) : null}
            </PersonRow>
          )
        })}
      </ul>
      {inviting ? (
        <InviteDialog
          meeting={m}
          onClose={() => {
            setInviting(false)
          }}
        />
      ) : null}
      {removing ? (
        <RemoveDialog
          meeting={m}
          guest={removing}
          onClose={() => {
            setRemoving(undefined)
          }}
        />
      ) : null}
    </CardFrame>
  )
}

function PersonRow({
  name,
  words,
  late = false,
  children,
}: {
  name: string
  words: string
  late?: boolean
  children?: ReactNode
}) {
  return (
    <li className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
      <span className="flex min-w-0 items-center gap-3">
        <Initials name={name} size="md" />
        <span className="flex min-w-0 flex-col">
          <span dir="auto" className="font-medium">
            {name}
          </span>
          <span className={cn('text-xs', late ? 'text-status-warn-fg' : 'text-muted-foreground')}>{words}</span>
        </span>
      </span>
      {children}
    </li>
  )
}

function InviteDialog({ meeting: m, onClose }: { meeting: MeetingResponse; onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const queryClient = useQueryClient()
  const { run } = useStep()
  const form = useAppForm<{ person: Picked | undefined }>({ defaultValues: { person: undefined } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(om.invite)}
      description={intl.formatMessage(m.status === 'DRAFT' ? om.inviteText : om.inviteSends)}
      submitLabel={intl.formatMessage(om.inviteSubmit)}
      problemMessage={(problem) => {
        const field = meetingFieldProblems(intl, terms, problem).userId
        return field ? { fields: { person: field } } : openRefusal(intl, terms, problem)
      }}
      onSubmit={async ({ person }) => {
        // Refusals about the person go under the field, so the call is made here and only the rest by the step.
        await addMeetingGuest({ path: { meetingId: m.id }, body: { userId: person?.id ?? '' }, throwOnError: true })
        await run(() => refreshReplies(queryClient, false), intl.formatMessage(om.invited))
        onClose()
        return undefined
      }}
      onClose={onClose}
    >
      <form.AppField name="person" validators={{ onDynamic: required }}>
        {(field) => (
          <field.CustomField label={intl.formatMessage(om.person)} required>
            {(p) => (
              <PeoplePicker
                id={p.id}
                kind="user"
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                  field.handleBlur()
                }}
                invalid={p['aria-invalid']}
                describedBy={p['aria-describedby']}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.Subscribe selector={(s) => s.values.person}>
        {(person) => (person ? <GuestMemos meetingId={m.id} person={person} /> : null)}
      </form.Subscribe>
    </FormDialog>
  )
}

/** Someone invited later never gets in through an old answer (memo board 3): said before they are invited. */
function GuestMemos({ meetingId, person }: { meetingId: string; person: Picked }) {
  const intl = useIntl()
  const memos = useQuery(listGuestMemosOptions({ path: { meetingId, userId: person.id } }))
  if (!memos.data?.count) return null
  const { count, authors } = memos.data
  return (
    <div role="status">
      <Notice look="warn" icon={Clock3}>
        {intl.formatMessage(imv.guest, {
          name: person.label,
          count,
          authors: intl.formatList(
            authors.map((a) => a.name),
            { type: 'conjunction' },
          ),
          authorCount: authors.length,
        })}
      </Notice>
    </div>
  )
}

function RemoveDialog({
  meeting: m,
  guest,
  onClose,
}: {
  meeting: MeetingResponse
  guest: MeetingGuestResponse
  onClose: () => void
}) {
  const intl = useIntl()
  const { run } = useStep()
  return (
    <FormDialog
      title={intl.formatMessage(omv.removeTitle, { name: guest.name })}
      description={intl.formatMessage(om.removeText)}
      submitLabel={intl.formatMessage(om.remove)}
      destructive
      onSubmit={async () => {
        const refused = await run(
          () => removeMeetingGuest({ path: { meetingId: m.id, userId: guest.userId }, throwOnError: true }),
          intl.formatMessage(om.removed),
        )
        if (refused === undefined) onClose()
        return refused
      }}
      onClose={onClose}
    />
  )
}
