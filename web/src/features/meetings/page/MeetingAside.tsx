import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ClipboardList, FileText, Gavel, ListChecks, Plus, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingActionsOptions, listClassificationLevelsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type {
  ItemLink,
  MeetingGuestResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MemberItemResponse,
} from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { Button } from '@/components/ui/button'
import { useMeetingDecisions } from '@/features/decisions/decisions-context'
import { CardFrame } from '@/features/memo/aside/state-card'
import { meetingOf } from '@/features/minutes/words'
import { useMinutesStanding } from '@/features/minutes/standing'
import { useTerms } from '@/features/terms/terms'
import { AddGuestDialog, RemoveGuestDialog } from '../MeetingDialogs'
import { mm, mms, mmv } from '../messages'
import { meetingName } from '../shared'
import { LinkedMeetings } from '../formal/CommitteeState'
import { cityOf, whenIn } from '../time'
import { lm } from './layout-messages'
import { pm } from './messages'
import { withTab } from './search'
import { itemTitle } from './words'

/** The meeting's statuses once it has started: "From this meeting" instead of "For this meeting". */
const STARTED: MeetingResponse['status'][] = ['IN_PROGRESS', 'HELD', 'MINUTES_APPROVED', 'CLOSED']

const LINK = 'w-fit underline underline-offset-4 hover:decoration-2'

/** A row of a card's facts: the label at the start, the value beside it (and a note under the value). */
function Row({ label, hint, children }: { label: string; hint?: string | undefined; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[108px_1fr] gap-2.5 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col break-words">
        {children}
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </dd>
    </div>
  )
}

/**
 * "About this meeting" in the right column (the `Meeting` boards, 2026-12-17): the committee, when (on the meeting's
 * clock), how and where with the joining instructions (the place and the link hidden from a reader outside the
 * audience), the kind, the title when the meeting has a number too, the classification, and [agenda]: the revision
 * shown, when it was published, and the other revisions as links.
 */
export function AboutMeeting({ meeting: m, agenda }: { meeting: CommitteeMeeting; agenda?: ReactNode }) {
  const intl = useIntl()
  const terms = useTerms()
  const levels = useQuery(listClassificationLevelsOptions())
  const level = levels.data?.find((l) => l.id === m.classificationId)?.name
  const reader = m.relation === 'READER'
  const { date, times } = whenIn(intl, m, m.timeZone)
  return (
    <CardFrame id="meeting-about" title={intl.formatMessage(pm.about)} className="text-sm print:hidden">
      <dl className="flex flex-col divide-y divide-border/60">
        <Row label={intl.formatMessage(lm.aboutCommittee, terms)}>
          <Link to="/committees/$forumId" params={{ forumId: m.forumId }} search={{ tab: 'meetings' }} className={LINK}>
            {m.forumName}
          </Link>
        </Row>
        <Row
          label={intl.formatMessage(lm.aboutWhen)}
          hint={intl.formatMessage(mmv.zoneTimes, { times, city: cityOf(m.timeZone) })}
        >
          {date}
        </Row>
        <Row label={intl.formatMessage(mm.how)}>{intl.formatMessage(mms[m.mode])}</Row>
        {reader ? (
          <Row label={intl.formatMessage(mm.where)}>{intl.formatMessage(mm.placeHidden)}</Row>
        ) : (
          <>
            {m.location ? <Row label={intl.formatMessage(mm.where)}>{m.location}</Row> : null}
            {m.joinDetails ? (
              <Row label={intl.formatMessage(mm.joinDetails)}>
                <span className="whitespace-pre-line">{m.joinDetails}</span>
              </Row>
            ) : null}
          </>
        )}
        <Row label={intl.formatMessage(mm.kind)}>{intl.formatMessage(mm[m.kind])}</Row>
        {m.title && m.label ? <Row label={intl.formatMessage(mm.title)}>{m.title}</Row> : null}
        {level ? <Row label={intl.formatMessage(mm.classification)}>{level}</Row> : null}
        {agenda ? <Row label={intl.formatMessage(lm.aboutAgenda)}>{agenda}</Row> : null}
        <LinkedMeetings
          meetingId={m.id}
          row={(key, label, children) => (
            <Row key={key} label={label}>
              {children}
            </Row>
          )}
        />
      </dl>
    </CardFrame>
  )
}

/** The agenda's row of "About this meeting": the revision shown and when, then the others as links. */
export function AgendaRevisions({
  agenda,
  published,
  onRevision,
}: {
  agenda: MemberAgendaResponse
  published: { number: number; publishedAt: string }[]
  onRevision: (revision: number) => void
}) {
  const intl = useIntl()
  const revision = agenda.revision
  if (revision == null) return null
  const date = (at: string) =>
    intl.formatDate(at, { day: 'numeric', month: 'short', year: 'numeric', timeZone: agenda.timeZone })
  const others = [...published].filter((r) => r.number !== revision).sort((a, b) => b.number - a.number)
  return (
    <>
      <span>
        {intl.formatMessage(revision === agenda.latestRevision ? lm.revisionLatest : lm.revisionEarlier, {
          number: revision,
        })}
      </span>
      {agenda.publishedAt ? (
        <span className="text-xs text-muted-foreground">
          {intl.formatMessage(lm.publishedOn, { date: date(agenda.publishedAt) })}
        </span>
      ) : null}
      {others.map((r) => (
        <button
          key={r.number}
          type="button"
          onClick={() => {
            onRevision(r.number)
          }}
          className={`${LINK} mt-1 flex min-h-6 cursor-pointer items-center max-sm:min-h-11 text-start text-meta`}
        >
          {r.number === agenda.latestRevision
            ? intl.formatMessage(lm.revisionLatest, { number: r.number })
            : intl.formatMessage(lm.revisionOn, { number: r.number, date: date(r.publishedAt) })}
        </button>
      ))}
    </>
  )
}

/** The guests for the whole meeting in the right column; its secretaries add and remove them until it is held. */
export function MeetingGuests({ meeting: m }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<MeetingGuestResponse>()
  const changeable = m.canManage && ['DRAFT', 'SCHEDULED', 'IN_PROGRESS'].includes(m.status)
  if (!m.guests.length && !changeable) return null
  return (
    <CardFrame
      id="meeting-guests"
      title={intl.formatMessage(mm.guests)}
      className="text-sm print:hidden"
      end={
        changeable ? (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:min-h-11"
            onClick={() => {
              setAdding(true)
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(mm.addGuest)}
          </Button>
        ) : undefined
      }
    >
      {m.guests.length ? (
        <ul className="flex flex-col divide-y divide-border/60">
          {m.guests.map((g) => (
            <li key={g.userId} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">{g.name}</span>
                {g.note ? <span className="text-xs text-muted-foreground">{g.note}</span> : null}
              </span>
              {changeable ? (
                // A row's one action is an outline button, never ghost words (owner feedback 2026-12-19).
                <Button
                  variant="outline"
                  size="sm"
                  className="max-sm:min-h-11"
                  aria-label={intl.formatMessage(mmv.removeGuest, { name: g.name })}
                  onClick={() => {
                    setRemoving(g)
                  }}
                >
                  {intl.formatMessage(mm.remove)}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p>{intl.formatMessage(mm.noGuests)}</p>
      )}
      <p className="text-xs text-muted-foreground">{intl.formatMessage(mm.guestsHint)}</p>
      {adding ? (
        <AddGuestDialog
          meeting={m}
          onClose={() => {
            setAdding(false)
          }}
        />
      ) : null}
      {removing ? (
        <RemoveGuestDialog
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

/** Every link the agenda's items carry, sub-items included. */
function linksOf(agenda: MemberAgendaResponse | undefined): ItemLink[] {
  const walk = (i: MemberItemResponse): ItemLink[] => [...(i.links ?? []), ...i.subItems.flatMap(walk)]
  return (agenda?.sections ?? []).flatMap((s) => s.items.flatMap(walk)).filter((l) => l.meetingId)
}

/** An item of [agenda] by its id, wherever it is. */
function itemOf(agenda: MemberAgendaResponse | undefined, itemId: string): MemberItemResponse | undefined {
  const walk = (i: MemberItemResponse): MemberItemResponse | undefined =>
    i.id === itemId ? i : i.subItems.map(walk).find(Boolean)
  return (agenda?.sections ?? []).flatMap((s) => s.items.map(walk)).find(Boolean)
}

/** One row of "From this meeting": an icon, a small label, and what it says. */
function Line({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <li className="flex gap-2.5 py-2.5 first:pt-0 last:pb-0">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-text-2" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {children}
      </div>
    </li>
  )
}

const sub = (text: string) => <span className="text-xs text-muted-foreground">{text}</span>

/**
 * What the meeting was given and what it gave, in one place for every reader (the owner, 2026-12-17: decisions, actions
 * and minutes come from the meeting, and a member could not reach them from it). Before it starts, "For this meeting":
 * the earlier minutes it notes and the action taken report. Once it starts, "From this meeting": its minutes and where
 * they stand (a member reads "Not shared yet" until they are sent to them or approved), its resolutions by number (and
 * for the secretaries "See every decision", the Decisions tab), the actions raised (the committee's actions, shown for
 * this meeting) and the action taken report.
 */
export function FromThisMeeting({
  meeting: m,
  agenda,
}: {
  meeting: CommitteeMeeting
  agenda: MemberAgendaResponse | undefined
}) {
  const intl = useIntl()
  const terms = useTerms()
  const navigate = useNavigate({ from: '/meetings/$meetingId' })
  const started = STARTED.includes(m.status)
  const standing = useMinutesStanding(m)
  const decisions = useMeetingDecisions()
  const actions = useQuery({
    ...getMeetingActionsOptions({ path: { meetingId: m.id } }),
    enabled: started,
    retry: false,
  })
  const links = linksOf(agenda)
  const earlier = links.filter((l) => l.kind === 'MINUTES')
  const report = links.find((l) => l.kind === 'ACTION_REPORT')
  const name = meetingName(m)
  const officer = m.relation === 'OFFICER'
  const reportLine = report ? (
    <Line icon={ClipboardList} label={intl.formatMessage(lm.rowReport)}>
      <Link to="/meetings/$meetingId/action-report" params={{ meetingId: report.meetingId ?? m.id }} className={LINK}>
        {intl.formatMessage(lm.reportFor, { meeting: report.meetingLabel ?? name })}
      </Link>
      {report.at
        ? sub(
            intl.formatMessage(lm.reportPublished, {
              date: intl.formatDate(report.at, { day: 'numeric', month: 'short', year: 'numeric' }),
            }),
          )
        : null}
    </Line>
  ) : null

  if (!started) {
    if (!earlier.length && !report) return null
    return (
      <CardFrame id="meeting-for" title={intl.formatMessage(lm.forTitle)} className="text-sm print:hidden">
        <ul className="flex flex-col divide-y divide-border/60">
          {earlier.length ? (
            <Line icon={FileText} label={intl.formatMessage(lm.rowLastMinutes)}>
              {earlier.map((l) => (
                <span key={l.meetingId} className="flex flex-col">
                  <Link to="/meetings/$meetingId/minutes" params={{ meetingId: l.meetingId ?? '' }} className={LINK}>
                    {intl.formatMessage(lm.minutesOf, { meeting: meetingOf(intl, l) })}
                  </Link>
                  {sub(
                    intl.formatMessage(l.at || l.state === 'APPROVED' ? lm.minutesApproved : lm.minutesDraft) +
                      ' · ' +
                      intl.formatMessage(lm.yourCopy),
                  )}
                </span>
              ))}
            </Line>
          ) : null}
          {reportLine}
        </ul>
      </CardFrame>
    )
  }

  // The minutes: a link for whoever may read them (the secretaries, and a member once they are sent or approved).
  const readable =
    m.status !== 'IN_PROGRESS' &&
    (officer || (standing !== undefined && (standing.approved || standing.mine || standing.readerCard)))
  const resolutions = (decisions ?? []).filter((d) => d.resolutionId)
  const raised = actions.data?.actions.length ?? 0
  const drafts = actions.data?.drafts ?? 0
  const tracker = m.relation !== 'GUEST' && m.relation !== 'ATTENDEE'
  return (
    <CardFrame id="meeting-from" title={intl.formatMessage(lm.fromTitle)} className="text-sm print:hidden">
      <ul className="flex flex-col divide-y divide-border/60">
        <Line icon={FileText} label={intl.formatMessage(lm.rowMinutes)}>
          {m.status === 'IN_PROGRESS' ? (
            <span>{intl.formatMessage(lm.minutesLater)}</span>
          ) : readable ? (
            <>
              <Link to="/meetings/$meetingId/minutes" params={{ meetingId: m.id }} className={LINK}>
                {intl.formatMessage(lm.minutesOf, { meeting: name })}
              </Link>
              {standing ? sub(standing.line) : null}
            </>
          ) : (
            <>
              <span>{intl.formatMessage(lm.minutesNotShared)}</span>
              {sub(intl.formatMessage(lm.minutesNotSharedHint))}
            </>
          )}
        </Line>
        {decisions ? (
          <Line icon={Gavel} label={intl.formatMessage(lm.rowDecisions)}>
            <span>
              {resolutions.length
                ? intl.formatMessage(lm.resolutions, { count: resolutions.length })
                : intl.formatMessage(lm.decisions, { count: decisions.length })}
            </span>
            {resolutions.map((d) => {
              const item = itemOf(agenda, d.itemId)
              return (
                <Link
                  key={d.id}
                  to="/resolutions/$resolutionId"
                  params={{ resolutionId: d.resolutionId ?? '' }}
                  // One under the other: 24 px each to press (WCAG 2.5.8).
                  className={`${LINK} py-0.5`}
                >
                  {item
                    ? intl.formatMessage(lm.numbered, {
                        number: (
                          <span key="number" className="font-mono text-meta">
                            {d.resolutionNumber}
                          </span>
                        ),
                        title: itemTitle(intl, item),
                      })
                    : d.resolutionNumber}
                </Link>
              )
            })}
            {officer ? (
              <button
                type="button"
                className={`${LINK} mt-0.5 flex min-h-6 cursor-pointer items-center max-sm:min-h-11 text-start text-meta`}
                onClick={() => {
                  void navigate({ search: (prev) => withTab(prev, 'decisions') })
                }}
              >
                {intl.formatMessage(lm.seeDecisions)}
              </button>
            ) : null}
          </Line>
        ) : null}
        {actions.data ? (
          <Line icon={ListChecks} label={intl.formatMessage(lm.rowActions)}>
            {raised ? (
              tracker ? (
                <Link
                  to="/committees/$forumId"
                  params={{ forumId: m.forumId }}
                  search={{ tab: 'actions', meeting: m.id }}
                  className={LINK}
                >
                  {intl.formatMessage(lm.actionsRaised, { count: raised })}
                </Link>
              ) : (
                <span>{intl.formatMessage(lm.actionsRaised, { count: raised })}</span>
              )
            ) : (
              <span>{intl.formatMessage(lm.actionsNone)}</span>
            )}
            {drafts ? sub(intl.formatMessage(lm.actionsDrafts, { count: drafts })) : null}
            {raised && tracker ? sub(intl.formatMessage(lm.actionsHint, terms)) : null}
          </Line>
        ) : null}
        {reportLine}
      </ul>
    </CardFrame>
  )
}
