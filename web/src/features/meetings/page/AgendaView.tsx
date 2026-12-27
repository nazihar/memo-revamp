import { Link } from '@tanstack/react-router'
import { Check, ClipboardList, FileText, Lock, type LucideIcon } from 'lucide-react'
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type {
  ItemLink,
  MemberAgendaResponse,
  MemberItemResponse,
  MemberPaperResponse,
  MemberSectionResponse,
} from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { ListFooter } from '@/components/page/ListFooter'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { countsLine } from '@/features/actions/report-links'
import { ItemDecisionLine } from '@/features/decisions/MemberDecisions'
import { ItemVote } from '@/features/voting/item-votes'
import {
  ItemDeclarationNote,
  ItemDeclareButton,
  StandingDeclarations,
} from '@/features/meetings/declarations/ItemDeclaration'
import { mnv } from '@/features/minutes/messages'
import { day, meetingOf } from '@/features/minutes/words'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { NowBadge, RecusedNow } from '../live/Follow'
import { useLiveAgenda } from '../live/live-agenda'
import { MakeCurrent } from '../live/PresenterStrip'
import { ItemMemo } from '../memo/ItemMemo'
import { im } from '../memo/messages'
import { lm } from './layout-messages'
import { pm, pmv } from './messages'
import { itemTitle, lineName } from './words'

/** What the reader can do from the agenda; absent in a read-only rendering (a preview). */
export interface AgendaActions {
  onOpenPaper?: (paper: MemberPaperResponse, item: MemberItemResponse) => void
  onAsk?: (item: MemberItemResponse) => void
  onWithdraw?: (item: MemberItemResponse) => void
  /** The item whose request is being sent or withdrawn. */
  busyItem?: string
  /** A refused request or withdrawal, said under its item (never in a toast, Rules §11). */
  refused?: { itemId: string; text: string }
  /** For the officers: the paper each item carries, whose title then opens the paper's page. */
  paperPage?: { forumId: string; submissions: Map<string, string> }
  /** What follows an item the reader sees in full: what was agreed on it, at a meeting without a committee. */
  under?: (item: MemberItemResponse) => ReactNode
}

/** A time on the meeting's clock: "09:25". */
function clock(intl: IntlShape, at: string | number, timeZone: string): string {
  return intl.formatTime(at, { hour: 'numeric', minute: '2-digit', timeZone })
}

/** Whether any item has a time: a meeting without a committee may have none, and then no column stands empty. */
const hasTimes = (agenda: MemberAgendaResponse) => agenda.sections.some((s) => s.items.some((i) => i.startsAt))

/** A section's span on the meeting's clock, "09:25–10:10": from its first item's start to its last item's end. */
function sectionSpan(intl: IntlShape, section: MemberSectionResponse, timeZone: string): string | undefined {
  const starts = section.items.flatMap((i) => (i.startsAt ? [Date.parse(i.startsAt)] : []))
  if (!starts.length) return undefined
  const from = Math.min(...starts)
  const ends = section.items.flatMap((i) =>
    i.startsAt && i.minutes ? [Date.parse(i.startsAt) + i.minutes * 60_000] : [],
  )
  const to = ends.length ? Math.max(...ends) : undefined
  return to === undefined
    ? clock(intl, from, timeZone)
    : intl.formatMessage(lm.span, { from: clock(intl, from, timeZone), to: clock(intl, to, timeZone) })
}

/**
 * The agenda as one reader may see it (flow P1, design §1.9; the `Meeting` boards as redrawn on 2026-12-17): each
 * section a card with its time span (the consent section says it is taken together), and in it each item with its time
 * and length in a column at the start (in the line under its title on phones), its number and title, what it is for as
 * a badge (For decision in blue) with what changed, "Papers restricted" or the reader's interest beside it and who
 * presents it; what the committee is asked set apart; its papers, the earlier minutes and the action taken report as one
 * compact list; and its decision, once held, in a green box. "Declare an interest" or "My declaration" is a quiet button
 * at the end of the title (under the item on phones; E04 T6, flow S1), "Ask to discuss this item" a small one on consent
 * items. A title hidden from the reader reads "Restricted item". Print shows numbers, times and purposes.
 */
export function AgendaView({
  agenda,
  latest,
  actions = {},
}: {
  agenda: MemberAgendaResponse
  latest: boolean
  actions?: AgendaActions
}) {
  const intl = useIntl()
  const sections = agenda.sections.filter((s) => s.items.length)
  if (!sections.length) return <p>{intl.formatMessage(pm.nothingShown)}</p>
  return (
    <div className="flex flex-col gap-3">
      {sections.map((section) => (
        <Section key={section.id} agenda={agenda} section={section} latest={latest} actions={actions} />
      ))}
    </div>
  )
}

function Section({
  agenda,
  section,
  latest,
  actions,
}: {
  agenda: MemberAgendaResponse
  section: MemberSectionResponse
  latest: boolean
  actions: AgendaActions
}) {
  const intl = useIntl()
  const headingId = useId()
  const items = (
    <ol className="flex flex-col">
      {section.items.map((item) => (
        <Item key={item.id} agenda={agenda} item={item} latest={latest} actions={actions} />
      ))}
    </ol>
  )
  const card = 'min-w-0 rounded-md border bg-card text-card-foreground break-inside-avoid-page'
  // A members-only section shown to someone outside the membership has no heading (ADR-0061 amendment).
  if (!section.title) return <div className={card}>{items}</div>
  const span = sectionSpan(intl, section, agenda.timeZone)
  const lead =
    section.kind === 'CONSENT'
      ? agenda.status === 'SCHEDULED'
        ? intl.formatMessage(lm.consentLead)
        : intl.formatMessage(pm.consentHint)
      : undefined
  return (
    <section aria-labelledby={headingId} className={card}>
      <div className="flex items-start justify-between gap-3 rounded-t-md border-b bg-sidebar px-4 py-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 id={headingId} className="text-sm font-semibold">
              {section.title}
            </h3>
            {section.membersOnly ? <Badge tone="muted">{intl.formatMessage(pm.membersOnly)}</Badge> : null}
          </div>
          {lead ? <p className="text-meta text-muted-foreground">{lead}</p> : null}
        </div>
        {span ? <span className="text-meta whitespace-nowrap text-muted-foreground tabular-nums">{span}</span> : null}
      </div>
      {items}
    </section>
  )
}

function Item({
  agenda,
  item,
  latest,
  actions,
  sub = false,
}: {
  agenda: MemberAgendaResponse
  item: MemberItemResponse
  latest: boolean
  actions: AgendaActions
  sub?: boolean
}) {
  const intl = useIntl()
  const phone = usePhone()
  const name = lineName(intl, item)
  const title = itemTitle(intl, item)
  const full = item.access === 'FULL'
  const submissionId = actions.paperPage?.submissions.get(item.id)
  const paper = actions.paperPage && submissionId ? { forumId: actions.paperPage.forumId, submissionId } : undefined
  const time = item.startsAt ? clock(intl, item.startsAt, agenda.timeZone) : undefined
  const column = !sub && hasTimes(agenda)
  const length = item.minutes ? intl.formatMessage(lm.minutesLength, { minutes: item.minutes }) : undefined
  const heading =
    paper && !item.recused ? (
      <Link
        to="/committees/$forumId/submissions/$submissionId"
        params={{ forumId: paper.forumId, submissionId: paper.submissionId }}
        className="underline decoration-border-strong underline-offset-4 hover:decoration-foreground print:no-underline"
      >
        {title}
      </Link>
    ) : (
      title
    )
  // The live meeting (E07 T6, board B8): the item in progress is marked "Now"; a presenter can move to any other.
  const live = useLiveAgenda()
  const now = live?.current?.itemId === item.id
  const make = live ? <MakeCurrent itemId={item.id} className={phone ? '-mx-2 min-h-11 self-start' : '-my-1'} /> : null
  const declare = (
    <ItemDeclareButton
      item={item}
      name={name}
      latest={latest}
      className={phone ? '-mx-2 min-h-11 self-start' : '-my-1 -me-2'}
    />
  )
  return (
    <>
      <li
        data-agenda-item={item.id}
        aria-current={now ? 'step' : undefined}
        tabIndex={now ? -1 : undefined}
        className={cn(
          'scroll-mt-16 border-t border-hover px-4 py-3.5 break-inside-avoid first:border-t-0 focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:p-4',
          sub && 'ps-8 sm:ps-[100px]',
          column && 'sm:grid sm:grid-cols-[68px_1fr] sm:gap-4',
          now && 'bg-info-bg print:bg-transparent',
        )}
      >
        {column ? (
          <div className="hidden flex-col gap-px pt-px whitespace-nowrap tabular-nums sm:flex">
            {time ? <span className="text-sm font-medium">{time}</span> : null}
            {length ? <span className="text-xs text-muted-foreground">{length}</span> : null}
          </div>
        ) : null}
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h4 className="min-w-0 text-base leading-[22px] font-semibold">
                {item.number
                  ? intl.formatMessage(lm.numbered, {
                      number: (
                        <span
                          key="number"
                          className={cn(
                            'inline-block font-medium text-muted-foreground tabular-nums',
                            sub ? 'min-w-8' : 'min-w-6',
                          )}
                        >
                          {item.number}
                        </span>
                      ),
                      title: <Fragment key="title">{heading}</Fragment>,
                    })
                  : heading}
              </h4>
              {now ? <NowBadge /> : null}
            </div>
            {phone ? null : (
              <div className="flex shrink-0 items-center gap-1">
                {make}
                {declare}
              </div>
            )}
          </div>
          <Tags item={item} phone={phone} time={time} length={length} />
          <ItemMemo meetingId={agenda.meetingId} item={item} />
          {now && item.recused ? <RecusedNow /> : null}
          {full ? <Details item={item} name={name} latest={latest} agenda={agenda} actions={actions} /> : null}
          {item.access === 'TITLE' && !item.recused ? (
            <p className="text-meta text-muted-foreground">{intl.formatMessage(lm.restrictedHint)}</p>
          ) : null}
          {item.access !== 'HIDDEN' ? <ItemDecisionLine itemId={item.id} /> : null}
          <ItemVote item={item} />
          <ItemDeclarationNote item={item} />
          {full && item.kind !== 'BREAK' ? actions.under?.(item) : null}
          {phone ? make : null}
          {phone ? declare : null}
        </div>
      </li>
      {item.subItems.map((s) => (
        <Item key={s.id} agenda={agenda} item={s} latest={latest} actions={actions} sub />
      ))}
    </>
  )
}

/** The item's line of facts: its time on phones, what it is for, what changed, its access, and who presents it. */
function Tags({
  item,
  phone,
  time,
  length,
}: {
  item: MemberItemResponse
  phone: boolean
  time: string | undefined
  length: string | undefined
}) {
  const intl = useIntl()
  const visible = item.access !== 'HIDDEN'
  const memo = item.memo
  const memoChanged = visible && Boolean(memo?.changedAt) && memo?.state !== 'WITHDRAWN'
  const presenters = item.access === 'FULL' ? item.presenters.map((p) => p.name).filter(Boolean) : []
  const changes = visible
    ? item.changes
        // A changed memo says so once, with what changed under it.
        .filter((f) => f !== 'LATE' && f !== 'TABLED')
        .filter((f) => !(memoChanged && f.startsWith('PAPER_')))
        .map((f) =>
          f === 'MOVED' && item.previousNumber
            ? intl.formatMessage(lm.movedFrom, { number: item.previousNumber })
            : intl.formatMessage(lm[f]),
        )
    : []
  const parts: ReactNode[] = [
    phone && time ? (
      <span key="time" className="font-medium text-foreground tabular-nums">
        {length ? intl.formatMessage(lm.timeLength, { time, length }) : time}
      </span>
    ) : null,
    memo && visible ? (
      <Badge key="memo" tone="muted" icon={FileText}>
        {intl.formatMessage(im.memo)}
      </Badge>
    ) : null,
    item.purpose && item.kind !== 'BREAK' && (visible || memo) ? (
      <Badge key="purpose" tone="muted">
        {intl.formatMessage(pm[item.purpose])}
      </Badge>
    ) : null,
    memoChanged ? (
      <Badge key="memo-changed" tone="warn">
        {intl.formatMessage(im.changed)}
      </Badge>
    ) : null,
    memo?.state === 'WITHDRAWN' && visible ? (
      <Badge key="memo-withdrawn" tone="danger">
        {intl.formatMessage(im.withdrawn)}
      </Badge>
    ) : null,
    visible && item.late !== 'NONE' ? (
      <Badge key="late" tone="warn">
        {intl.formatMessage(pm[item.late])}
      </Badge>
    ) : null,
    ...changes.map((c) => (
      <Badge key={c} tone="warn" className="print:hidden">
        {c}
      </Badge>
    )),
    item.access === 'TITLE' && !item.recused ? (
      <Badge key="restricted" tone="neutral" icon={Lock}>
        {intl.formatMessage(lm.restricted)}
      </Badge>
    ) : null,
    item.recused ? (
      <Badge key="recused" tone="neutral">
        {intl.formatMessage(item.myDeclaration?.state === 'AWAITING_RULING' ? lm.awaiting : lm.recused)}
      </Badge>
    ) : null,
    presenters.length ? (
      <span key="presenters">
        {intl.formatMessage(pmv.presenters, {
          count: presenters.length,
          names: intl.formatList(presenters, { type: 'conjunction' }),
        })}
      </span>
    ) : null,
  ].filter(Boolean)
  if (!parts.length) return null
  return <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-meta text-text-2">{parts}</div>
}

/** What a reader who sees the item in full reads under its line. */
function Details({
  agenda,
  item,
  name,
  latest,
  actions,
}: {
  agenda: MemberAgendaResponse
  item: MemberItemResponse
  name: string
  latest: boolean
  actions: AgendaActions
}) {
  const intl = useIntl()
  const terms = useTerms()
  const discussion = item.discussion
  const asking = actions.busyItem === item.id
  const refused = actions.refused?.itemId === item.id ? actions.refused.text : undefined
  const minutes = (item.links ?? []).filter((l) => l.kind === 'MINUTES' && l.meetingId)
  const reports =
    item.standingKind === 'MATTERS_ARISING'
      ? (item.links ?? []).filter((l) => l.kind === 'ACTION_REPORT' && l.meetingId)
      : []
  const canAsk = discussion?.canAsk === true && actions.onAsk !== undefined
  const canWithdraw = discussion?.mine === true && actions.onWithdraw !== undefined
  return (
    <>
      {item.resolutionSought ? (
        <div className="flex flex-col gap-0.5 rounded-e-md border-s-[3px] border-info-border bg-sidebar px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">{intl.formatMessage(lm.asked, terms)}</span>
          <p className="text-sm leading-[21px]">{item.resolutionSought}</p>
        </div>
      ) : null}
      {item.description ? (
        <p className="text-sm leading-[21px] whitespace-pre-line text-text-2">{item.description}</p>
      ) : null}
      {discussion?.requestedBy.length ? (
        <p className="text-sm font-medium">
          {intl.formatMessage(pmv.liftedBy, {
            names: intl.formatList(
              discussion.requestedBy.map((p) => p.name),
              { type: 'conjunction' },
            ),
          })}
        </p>
      ) : null}
      {item.standingKind === 'DECLARATIONS' ? <StandingDeclarations agenda={agenda} /> : null}
      <PaperList item={item} name={name} actions={actions} minutes={minutes} reports={reports} />
      {latest && discussion && agenda.status === 'SCHEDULED' && (canAsk || canWithdraw) ? (
        <div className="flex flex-wrap gap-2 print:hidden">
          {canAsk ? (
            <Button
              variant="outline"
              size="sm"
              className="h-auto whitespace-normal max-sm:min-h-11"
              disabled={asking}
              aria-label={intl.formatMessage(pmv.askNamed, { item: name })}
              onClick={() => actions.onAsk?.(item)}
            >
              {intl.formatMessage(pm.askItem)}
            </Button>
          ) : null}
          {canWithdraw ? (
            <Button
              variant="outline"
              size="sm"
              className="h-auto whitespace-normal max-sm:min-h-11"
              disabled={asking}
              aria-label={intl.formatMessage(pmv.withdrawNamed, { item: name })}
              onClick={() => actions.onWithdraw?.(item)}
            >
              {intl.formatMessage(pm.withdraw)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {/* Under its item, in the kit's "Not done" alert (owner feedback 2026-12-19). */}
      <FormRefusal sentences={refused ? [refused] : []} />
    </>
  )
}

/** How many earlier minutes an item shows before "Show N more". */
const MINUTES_SHOWN = 3

/** A link in a paper row; the whole row answers a click or a tap. */
const ROW_LINK =
  "flex min-h-6 cursor-pointer items-center text-start text-sm leading-5 underline max-sm:min-h-11 decoration-border-strong underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:decoration-foreground"

/**
 * The item's papers as one compact list (the `Meeting` boards, 2026-12-17): each its name (opening the PDF viewer), its
 * pages, and Opened, Added or New version; then the earlier minutes the item notes (Draft or Approved, the reader's own
 * copy), the first three and "Show 9 more"; then, on "Matters arising", the action taken report with the reader's
 * counts. Not printed.
 */
function PaperList({
  item,
  name,
  actions,
  minutes,
  reports,
}: {
  item: MemberItemResponse
  name: string
  actions: AgendaActions
  minutes: ItemLink[]
  reports: ItemLink[]
}) {
  const intl = useIntl()
  const [all, setAll] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  // "Show N more" goes once pressed: focus moves to the first minutes it showed.
  useEffect(() => {
    if (all)
      Array.from(list.current?.querySelectorAll<HTMLElement>('[data-minutes]') ?? [])
        .at(MINUTES_SHOWN)
        ?.focus()
  }, [all])
  const above = item.hiddenPapers ?? 0
  if (!item.papers.length && !minutes.length && !reports.length && !above) return null
  const hidden = all ? 0 : Math.max(0, minutes.length - MINUTES_SHOWN)
  const shownMinutes = hidden ? minutes.slice(0, MINUTES_SHOWN) : minutes
  return (
    // The list's foot is the kit's (owner feedback 2026-12-19): "Show 9 more" on the right, inside the card.
    <div className="flex w-full flex-col rounded-lg border bg-background print:hidden">
      <ul ref={list} aria-label={intl.formatMessage(pmv.papersOf, { item: name })} className="flex w-full flex-col">
        {item.papers.map((paper) => (
          <Paper key={paper.id} paper={paper} item={item} actions={actions} />
        ))}
        {/* A meeting without a committee says that there is a paper above the reader's level, and nothing about it. */}
        {above ? (
          <Row
            icon={Lock}
            link={<span className="text-text-2">{intl.formatMessage(lm.papersAbove, { count: above })}</span>}
          />
        ) : null}
        {shownMinutes.map((l) => (
          <Row
            key={`${l.meetingId ?? ''}-minutes`}
            icon={FileText}
            link={
              <Link
                to="/meetings/$meetingId/minutes"
                params={{ meetingId: l.meetingId ?? '' }}
                data-minutes=""
                className={ROW_LINK}
              >
                {intl.formatMessage(lm.minutesOf, { meeting: meetingOf(intl, l) })}
              </Link>
            }
            sub={
              l.at ? intl.formatMessage(lm.minutesNoted, { date: day(intl, l.at) }) : intl.formatMessage(lm.yourCopy)
            }
            badges={
              l.at ? null : l.state === 'APPROVED' ? (
                <Badge tone="ok">{intl.formatMessage(lm.minutesApproved)}</Badge>
              ) : (
                <Badge tone="neutral">{intl.formatMessage(lm.minutesDraft)}</Badge>
              )
            }
          />
        ))}
        {reports.map((l) => (
          <Row
            key={`${l.meetingId ?? ''}-report`}
            icon={ClipboardList}
            link={
              <Link
                to="/meetings/$meetingId/action-report"
                params={{ meetingId: l.meetingId ?? '' }}
                className={ROW_LINK}
              >
                {intl.formatMessage(lm.reportRow)}
              </Link>
            }
            sub={countsLine(intl, l)}
            meta={
              l.at
                ? intl.formatMessage(lm.publishedOn, {
                    date: intl.formatDate(l.at, { day: 'numeric', month: 'short' }),
                  })
                : undefined
            }
          />
        ))}
      </ul>
      {hidden ? (
        <ListFooter
          hasMore
          showMoreLabel={intl.formatMessage(mnv.previousMinutesMore, { count: hidden })}
          onShowMore={() => {
            setAll(true)
          }}
        />
      ) : null}
    </div>
  )
}

/** One row of an item's papers: an icon, the link with a quieter line under it, then its size and its badges. */
function Row({
  icon: Icon,
  link,
  sub,
  meta,
  badges,
}: {
  icon: LucideIcon
  link: ReactNode
  sub?: string | undefined
  meta?: string | undefined
  badges?: ReactNode
}) {
  return (
    <li className="relative flex flex-col items-start gap-1 border-t border-hover px-3 py-2.5 first:border-t-0 sm:flex-row sm:items-center sm:gap-2.5 sm:py-2">
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        <Icon aria-hidden="true" className="size-4 shrink-0 text-text-2" />
        <span className="flex min-w-0 flex-col">
          {link}
          {sub ? <span className="text-xs leading-[18px] text-muted-foreground">{sub}</span> : null}
        </span>
      </span>
      {meta || badges ? (
        <span className="flex flex-wrap items-center gap-1.5 ps-[26px] sm:ps-0">
          {meta ? <span className="text-xs whitespace-nowrap text-muted-foreground">{meta}</span> : null}
          {badges}
        </span>
      ) : null}
    </li>
  )
}

function Paper({
  paper,
  item,
  actions,
}: {
  paper: MemberPaperResponse
  item: MemberItemResponse
  actions: AgendaActions
}) {
  const intl = useIntl()
  const changes = paper.changes.filter((f) => f !== 'LATE' && f !== 'TABLED')
  const late = paper.late !== 'NONE' && item.late === 'NONE' ? intl.formatMessage(pm[paper.late]) : undefined
  const open = actions.onOpenPaper
  return (
    <Row
      icon={FileText}
      link={
        open ? (
          <button
            type="button"
            data-paper-id={paper.id}
            className={ROW_LINK}
            onClick={() => {
              open(paper, item)
            }}
          >
            {paper.title}
          </button>
        ) : (
          <span className="text-sm leading-5">{paper.title}</span>
        )
      }
      sub={paper.ready ? undefined : intl.formatMessage(pm.notReadyHint)}
      meta={paper.pages ? intl.formatMessage(lm.pages, { pages: paper.pages }) : undefined}
      badges={
        paper.opened || late || changes.length ? (
          <>
            {paper.opened ? (
              <Badge tone="ok" icon={Check}>
                {intl.formatMessage(pm.opened)}
              </Badge>
            ) : null}
            {late ? <Badge tone="warn">{late}</Badge> : null}
            {changes.map((f) => (
              <Badge key={f} tone="warn" className="print:hidden">
                {intl.formatMessage(lm[f])}
              </Badge>
            ))}
          </>
        ) : null
      }
    />
  )
}
