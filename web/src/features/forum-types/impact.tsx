import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { TriangleAlert } from 'lucide-react'
import type { Ref } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listForumTypeCommitteesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { CommitteeImpact, ForumTypeImpactView, TypeCommitteesView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { TableScroll } from '@/components/page/TableScroll'
import { SectionError } from '@/components/page/States'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHead,
} from '@/components/ui/table'
import { useTerms } from '@/features/terms/terms'
import { formatIsoDay } from '@/lib/day'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import type { useTypeImpact } from './impact-query'
import { fti, ftt } from './messages'

/** The id of "Who this affects", which "See the impact" moves the focus to. */
const IMPACT_HEADING = 'type-impact'

/** The committees a type's impact reaches: those the viewer is cleared for and those only counted. */
const reach = (impact: ForumTypeImpactView) => impact.committees.length + impact.restricted

/**
 * The version panel's lines (the shell's `notes` slot, design §5): "Changes apply …" on a draft or in review, "Used by
 * {n} committees: …" with their names, and, when the type is used, the draft's "Impact: {n} committees from their next
 * meeting · {w} warnings" with "See the impact". A draft or a version in review names its committees from the impact;
 * a published or retired version from `listForumTypeCommittees`.
 */
export function TypeNotes({
  typeId,
  open,
  impact,
  onSeeImpact,
}: {
  typeId: string
  /** The version shown is a draft or in review. */
  open: boolean
  impact: ForumTypeImpactView | undefined
  onSeeImpact: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const committees = useQuery({ ...listForumTypeCommitteesOptions({ path: { typeId } }), enabled: !open })
  const used: TypeCommitteesView | undefined = open
    ? impact && { committees: impact.committees.map((c) => c.committee), restricted: impact.restricted }
    : committees.data
  const warnings = impact?.warnings ?? 0

  return (
    <div className="flex flex-col gap-1 text-sm">
      {open ? <p>{intl.formatMessage(ftt.appliesTo, terms)}</p> : null}
      {used ? <p className="text-muted-foreground">{usedByLine(intl, terms, used)}</p> : null}
      {open && impact && reach(impact) > 0 ? (
        <p
          data-impact-line=""
          className={cn('flex flex-wrap items-center gap-x-2 gap-y-1', warnings > 0 && 'text-status-warn-fg')}
        >
          {warnings > 0 ? <TriangleAlert aria-hidden="true" className="size-4 shrink-0" /> : null}
          <span>
            {intl.formatMessage(warnings > 0 ? fti.impactWarnings : fti.impact, {
              ...terms,
              count: reach(impact),
              warnings,
            })}
          </span>
          <button
            type="button"
            onClick={onSeeImpact}
            className="rounded-sm font-medium text-foreground underline underline-offset-4"
          >
            {intl.formatMessage(fti.seeImpact, terms)}
          </button>
        </p>
      ) : null}
    </div>
  )
}

/** "Used by 3 committees: A, B and C.", with those the viewer is not cleared for only counted. */
function usedByLine(intl: IntlShape, terms: Record<string, string>, used: TypeCommitteesView): string {
  const names = intl.formatList(
    used.committees.map((c) => c.name),
    { type: 'conjunction' },
  )
  const count = used.committees.length + used.restricted
  if (count === 0) return intl.formatMessage(fti.usedByNone, terms)
  if (used.committees.length === 0) return intl.formatMessage(fti.usedByHidden, { ...terms, count })
  if (used.restricted === 0) return intl.formatMessage(fti.usedBy, { ...terms, count, names })
  return intl.formatMessage(fti.usedByRestricted, { ...terms, count, names, restricted: used.restricted })
}

/**
 * "Who this affects" (IMPROVEMENTS 33, NOTES 15, design §5), first on the Changes tab of a draft or a version in review:
 * each committee the viewer is cleared for with its next meeting (which keeps the current rules: it pinned the published
 * version when it was scheduled), the papers deadline under the new rule and whether the new quorum can be met; the
 * open actions when the draft changes the actions policy; the committees not cleared for, only counted.
 */
export function WhoThisAffects({
  impact,
  unsaved,
  headingRef,
}: {
  impact: ReturnType<typeof useTypeImpact>
  /** The draft has changes not saved: the impact is the saved draft's. */
  unsaved: boolean
  /** "See the impact" moves the focus here. */
  headingRef?: Ref<HTMLHeadingElement>
}) {
  const intl = useIntl()
  const terms = useTerms()
  const data = impact.data
  // A version that has moved on (409 WRONG_STATE) has no impact: the page is reading the versions again.
  const movedOn = impact.isError && isProblem(impact.error) && impact.error.reason === 'WRONG_STATE'
  if (movedOn) return null

  return (
    <section
      aria-labelledby={IMPACT_HEADING}
      aria-busy={impact.isPending || undefined}
      data-impact=""
      className="flex flex-col gap-3"
    >
      <h3 id={IMPACT_HEADING} ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none">
        {intl.formatMessage(fti.title, terms)}
      </h3>
      {impact.isError ? (
        <SectionError
          title={intl.formatMessage(fti.failed, terms)}
          error={impact.error}
          onRetry={() => void impact.refetch()}
        />
      ) : !data ? (
        <div aria-hidden="true" className="flex flex-col gap-2">
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : reach(data) === 0 ? (
        <p className="text-sm">{intl.formatMessage(fti.none, terms)}</p>
      ) : (
        <ImpactBody impact={data} unsaved={unsaved} />
      )}
    </section>
  )
}

function ImpactBody({ impact, unsaved }: { impact: ForumTypeImpactView; unsaved: boolean }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const actions = impact.committees.some((c) => c.openActions != null)
  const listed = impact.committees.length > 0

  const rows = impact.committees.map((c) => ({
    id: c.committee.id,
    committee: (
      <span className="flex flex-col">
        <Link
          to="/committees/$forumId"
          params={{ forumId: c.committee.id }}
          className="font-medium underline-offset-4 hover:underline"
        >
          {c.committee.name}
        </Link>
        <code className="font-mono text-xs text-muted-foreground">{c.committee.code}</code>
      </span>
    ),
    meeting: <MeetingCell impact={c} />,
    deadline: <DeadlineCell impact={c} />,
    quorum: <QuorumCell quorate={c.quorate} />,
    actions: c.openActions != null ? intl.formatMessage(fti.openActions, { count: c.openActions }) : '—',
  }))

  const head = {
    meeting: intl.formatMessage(fti.colMeeting, terms),
    deadline: intl.formatMessage(fti.colDeadline, terms),
    quorum: intl.formatMessage(fti.colQuorum, terms),
    actions: intl.formatMessage(fti.colActions, terms),
  }

  return (
    <>
      <p className="text-sm text-muted-foreground">{intl.formatMessage(fti.lead, terms)}</p>
      {unsaved ? <p className="text-sm text-status-warn-fg">{intl.formatMessage(fti.unsaved, terms)}</p> : null}
      {impact.warnings > 0 ? (
        <div
          role="note"
          className="flex items-start gap-2 rounded-lg border border-status-warn-border bg-status-warn-bg px-3 py-2.5 text-sm text-status-warn-fg"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{intl.formatMessage(fti.warning, { ...terms, count: impact.warnings })}</span>
        </div>
      ) : null}
      {!listed ? null : phone ? (
        <ul aria-label={intl.formatMessage(fti.caption, terms)} className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-sm">
              {r.committee}
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-muted-foreground">{head.meeting}</dt>
                <dd className="min-w-0">{r.meeting}</dd>
                <dt className="text-muted-foreground">{head.deadline}</dt>
                <dd className="min-w-0">{r.deadline}</dd>
                <dt className="text-muted-foreground">{head.quorum}</dt>
                <dd className="min-w-0">{r.quorum}</dd>
                {actions ? (
                  <>
                    <dt className="text-muted-foreground">{head.actions}</dt>
                    <dd className="min-w-0">{r.actions}</dd>
                  </>
                ) : null}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <TableScroll className="rounded-lg border bg-card">
          <Table>
            <TableCaption className="sr-only">{intl.formatMessage(fti.caption, terms)}</TableCaption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{intl.formatMessage(fti.colCommittee, terms)}</TableHead>
                <TableHead>{head.meeting}</TableHead>
                <TableHead>{head.deadline}</TableHead>
                <TableHead>{head.quorum}</TableHead>
                {actions ? <TableHead>{head.actions}</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableRowHead>{r.committee}</TableRowHead>
                  <TableCell className="whitespace-normal">{r.meeting}</TableCell>
                  <TableCell className="whitespace-normal">{r.deadline}</TableCell>
                  <TableCell className="whitespace-normal">{r.quorum}</TableCell>
                  {actions ? <TableCell>{r.actions}</TableCell> : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableScroll>
      )}
      {actions ? <p className="text-sm text-muted-foreground">{intl.formatMessage(fti.actionsNote, terms)}</p> : null}
      {impact.restricted > 0 ? (
        <p className="text-sm">
          {intl.formatMessage(listed ? fti.restricted : fti.restrictedOnly, { ...terms, count: impact.restricted })}
        </p>
      ) : null}
    </>
  )
}

/** The next meeting on its own clock ("Wed, 16 Dec, 10:00"), which keeps the current rules; or none scheduled. */
function MeetingCell({ impact }: { impact: CommitteeImpact }) {
  const intl = useIntl()
  const terms = useTerms()
  const meeting = impact.nextMeeting
  if (!meeting) return <span className="text-muted-foreground">{intl.formatMessage(fti.noMeeting, terms)}</span>
  return (
    <span className="flex flex-col">
      <span>
        {intl.formatDate(meeting.startsAt, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: meeting.timeZone,
        })}
      </span>
      {meeting.pinned ? (
        <span className="text-xs text-muted-foreground">{intl.formatMessage(fti.keepsRules, terms)}</span>
      ) : null}
    </span>
  )
}

/** "5 working days before (was 3)", and the day that would give for the next meeting. */
function DeadlineCell({ impact }: { impact: CommitteeImpact }) {
  const intl = useIntl()
  const { workingDays: days, was, date } = impact.papersDeadline
  return (
    <span className="flex flex-col">
      <span>
        {was != null && was !== days
          ? intl.formatMessage(fti.deadlineWas, { days, was })
          : intl.formatMessage(fti.deadline, { days })}
      </span>
      {date ? (
        <span className="text-xs text-muted-foreground">
          {intl.formatMessage(fti.deadlineDate, { date: formatIsoDay(intl.locale, date) })}
        </span>
      ) : null}
    </span>
  )
}

function QuorumCell({ quorate }: { quorate: boolean }) {
  const intl = useIntl()
  const terms = useTerms()
  if (quorate) return <span>{intl.formatMessage(fti.quorate, terms)}</span>
  return (
    <span className="flex items-start gap-1.5 font-medium text-status-warn-fg">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {intl.formatMessage(fti.notQuorate, terms)}
    </span>
  )
}
