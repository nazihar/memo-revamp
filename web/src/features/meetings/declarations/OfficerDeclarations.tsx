import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Clock3, Info, Plus, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useCallback, useId, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getAgendaDraftOptions,
  getAgendaDraftQueryKey,
  getMeetingAgendaOptions,
  getMeetingDeclarationRegisterOptions,
  getMeetingDeclarationRegisterQueryKey,
  getMyDeclarationsQueryKey,
  listForumMembersOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { remindDeclarations } from '@/api/generated/sdk.gen'
import type {
  DeclarationResponse,
  MeetingDeclarationRegisterResponse,
  MeetingResponse,
  RegisterItemResponse,
} from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Badge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { useSession } from '@/features/auth/session'
import { cn } from '@/lib/utils'
import { ROOM_HEADING } from '../page/room'
import { dm, dmv } from './messages'
import { om, omv } from './officer-messages'
import {
  chairsOf,
  itemLabel,
  officerRefusal,
  officersAct,
  originWords,
  parentsOf,
  quorumWords,
  recordableItems,
  recusals,
  rulerOf,
  rulingWords,
  stateWords,
  type Chairs,
} from './officers'
import { RecordSheet, type Choice } from './RecordSheet'
import { RulingDialog, WithdrawForDialog } from './RulingDialog'

const TITLE_ID = 'officer-declarations-title'

type Dialog =
  | { kind: 'record'; opener: HTMLElement | null }
  | { kind: 'rule'; d: DeclarationResponse; item: string; onBehalf: boolean; opener: HTMLElement | null }
  | { kind: 'withdraw'; d: DeclarationResponse; item: string; opener: HTMLElement | null }

/** Gives focus back to [opener]; when it has gone with a change, to the tab's heading. */
function restoreFocus(opener: HTMLElement | null): void {
  window.setTimeout(() => {
    if (opener?.isConnected) opener.focus()
    else document.getElementById(TITLE_ID)?.focus()
  }, 0)
}

const tones: Record<DeclarationResponse['state'], Tone> = {
  RECUSED: 'neutral',
  AWAITING_RULING: 'warn',
  TAKING_PART: 'ok',
  NOT_VOTING: 'neutral',
  WITHDRAWN: 'neutral',
}

/**
 * The Declarations tab of a meeting (Phase 4 E04 T7, flow T1), for the committee's officers and its chair or
 * vice-chair: who has reviewed the agenda for interests, with "Remind them now"; the declarations by item with their
 * interest, how they were made and the chair's decision; "Decide…" for the person who rules, "Record the chair's
 * decision…" for the secretaries; withdrawals with a reason; the quorum warning and "also reads the memo"; and "Record a
 * declaration…" (flow T2). An officer recused from an item sees only their own declaration on it. In the room's column
 * size (redesign E09 §4.4), each item a card; Record a declaration is a side sheet, the chair's decision and Withdraw
 * centred dialogs (design §3.2).
 */
export function OfficerDeclarations({ meeting }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const session = useSession()
  const me = session.data?.user?.id
  const officer = meeting.relation === 'OFFICER'
  const meetingId = meeting.id
  const register = useQuery(getMeetingDeclarationRegisterOptions({ path: { meetingId } }))
  const members = useQuery(listForumMembersOptions({ path: { forumId: meeting.forumId } }))
  const draft = useQuery({ ...getAgendaDraftOptions({ path: { meetingId } }), enabled: officer })
  const agenda = useQuery({ ...getMeetingAgendaOptions({ path: { meetingId } }), enabled: !officer })
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [reminding, setReminding] = useState(false)
  const [status, setStatus] = useState<{ text: string; problem: boolean }>()

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getMeetingDeclarationRegisterQueryKey({ path: { meetingId } }) }),
      queryClient.invalidateQueries({ queryKey: getAgendaDraftQueryKey({ path: { meetingId } }) }),
      queryClient.invalidateQueries({ queryKey: getMyDeclarationsQueryKey({ path: { meetingId } }) }),
      queryClient.invalidateQueries({
        predicate: (query) => {
          const k = query.queryKey[0] as { _id?: string; path?: { meetingId?: string } } | undefined
          return k?._id === 'getMeetingAgenda' && k.path?.meetingId === meetingId
        },
      }),
    ])
  }, [queryClient, meetingId])

  const chairs = chairsOf(members.data)
  const names = new Map<string, string>()
  for (const m of members.data ?? []) if (m.person) names.set(m.person.id, m.person.name)
  const people = ((): Choice[] => {
    const map = new Map<string, Choice>()
    for (const m of members.data ?? []) {
      if (m.person && m.state === 'IN_OFFICE') map.set(m.person.id, { id: m.person.id, name: m.person.name })
    }
    for (const g of meeting.guests) map.set(g.userId, { id: g.userId, name: g.name })
    for (const s of draft.data?.sections ?? []) {
      for (const i of s.items.flatMap((x) => [x, ...x.subItems])) {
        for (const a of i.attendees) map.set(a.id, { id: a.id, name: a.name })
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, intl.locale))
  })()
  const items: Choice[] = recordableItems(draft.data).map((i) => ({
    id: i.id,
    name: itemLabel(intl, i.number, i.title),
  }))

  if (register.isPending) return <LoadingState rows={4} />
  if (register.isError) {
    return isProblem(register.error) && register.error.status === 403 ? (
      <p className="text-base">{intl.formatMessage(om.forbidden)}</p>
    ) : (
      <ErrorState
        title={intl.formatMessage(om.loadFailed)}
        error={register.error}
        onRetry={() => void register.refetch()}
      />
    )
  }
  const data = register.data
  const parents = parentsOf(officer ? draft.data : agenda.data)
  const recusedFrom = recusals(data.items, parents)
  const acting = officersAct(meeting.status)
  const correcting = meeting.status === 'HELD' && meeting.canManage
  const canRecord = officer && (acting || correcting)
  const timeZone = meeting.timeZone
  const meetingDate = intl.formatDate(meeting.startsAt, { day: 'numeric', month: 'long', year: 'numeric', timeZone })

  const close = () => {
    const opener = dialog?.opener ?? null
    setDialog(null)
    restoreFocus(opener)
  }

  const remind = async () => {
    setReminding(true)
    setStatus(undefined)
    try {
      const answer = await remindDeclarations({ path: { meetingId }, throwOnError: true })
      const reminded = answer.data.reminded
      setStatus({
        text: reminded.length
          ? intl.formatMessage(omv.reminded, {
              count: reminded.length,
              names: intl.formatList(reminded.map((p) => p.name)),
            })
          : intl.formatMessage(om.remindedNone),
        problem: false,
      })
      await refresh()
    } catch (problem) {
      setStatus({ text: officerRefusal(intl, problem), problem: true })
      await refresh()
    } finally {
      setReminding(false)
    }
  }

  return (
    <section aria-labelledby={TITLE_ID} className="flex flex-col gap-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-0.5">
          <h2 id={TITLE_ID} tabIndex={-1} className={cn(ROOM_HEADING, 'outline-none')}>
            {intl.formatMessage(dm.panelTitle)}
          </h2>
          {data.latestRevision > 0 ? (
            <span className="text-meta text-muted-foreground">
              {intl.formatMessage(omv.revision, { revision: data.latestRevision })}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link
            to="/declarations"
            search={{ forumId: meeting.forumId }}
            className="inline-flex min-h-6 items-center text-meta underline decoration-border-strong underline-offset-4 hover:decoration-foreground max-sm:min-h-11"
          >
            {intl.formatMessage(om.registerLink)}
          </Link>
          {canRecord ? (
            <Button
              variant="outline"
              onClick={(e) => {
                setDialog({ kind: 'record', opener: e.currentTarget })
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(om.record)}
            </Button>
          ) : null}
        </div>
      </div>
      <Reviews data={data} reminding={reminding} onRemind={() => void remind()} status={status} />
      {data.items.length === 0 ? (
        // Every list has the kit's empty state (owner feedback 2026-12-19), on a card as the items are.
        <div className="rounded-lg border bg-card">
          <EmptyState icon={ShieldCheck} title={intl.formatMessage(om.none)} />
        </div>
      ) : null}
      {data.items.map((item) => (
        <ItemDeclarations
          key={item.itemId}
          item={item}
          me={me}
          chairs={chairs}
          names={names}
          meeting={meeting}
          recusedFrom={recusedFrom}
          onRule={(d, onBehalf, opener) => {
            setDialog({ kind: 'rule', d, item: itemLabel(intl, item.number, item.title), onBehalf, opener })
          }}
          onWithdraw={(d, opener) => {
            setDialog({ kind: 'withdraw', d, item: itemLabel(intl, item.number, item.title), opener })
          }}
        />
      ))}
      {dialog?.kind === 'record' ? (
        <RecordSheet
          meetingId={meetingId}
          status={meeting.status}
          people={people}
          items={items}
          refresh={refresh}
          onDone={close}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === 'rule' ? (
        <RulingDialog
          declaration={dialog.d}
          item={dialog.item}
          meetingDate={meetingDate}
          timeZone={timeZone}
          onBehalf={dialog.onBehalf}
          ruler={(() => {
            const id = rulerOf(dialog.d, chairs, recusedFrom)
            return id ? names.get(id) : undefined
          })()}
          chairDeclared={chairs.chair !== undefined && dialog.d.user.id === chairs.chair}
          refresh={refresh}
          onDone={close}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === 'withdraw' ? (
        <WithdrawForDialog declaration={dialog.d} item={dialog.item} refresh={refresh} onDone={close} onClose={close} />
      ) : null}
    </section>
  )
}

/**
 * Who has reviewed the agenda for interests, in a card (flow T1): "Reviewed the agenda for interests · 3 of 5" with a
 * bar, "Not yet: N. Rahman (reminded), K. Hossain" and Remind them now, and what reminding did.
 */
function Reviews({
  data,
  reminding,
  onRemind,
  status,
}: {
  data: MeetingDeclarationRegisterResponse
  reminding: boolean
  onRemind: () => void
  status: { text: string; problem: boolean } | undefined
}) {
  const intl = useIntl()
  const titleId = useId()
  // A refused reminder in the kit's "Not done" alert; the done one as a polite status (owner feedback 2026-12-19).
  const said = status?.problem ? (
    <FormRefusal sentences={[status.text]} />
  ) : status ? (
    <p role="status" className="text-status-ok-fg">
      {status.text}
    </p>
  ) : null
  if (data.latestRevision === 0) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-muted-foreground">{intl.formatMessage(om.notPublished)}</p>
        {said}
      </div>
    )
  }
  const waiting = data.reviews.filter((r) => r.toReview > 0)
  const total = data.reviews.length
  const done = total - waiting.length
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2.5 rounded-[10px] border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={titleId} className="font-semibold">
          {intl.formatMessage(om.reviewsTitle)}
        </h3>
        <span className="font-semibold tabular-nums">
          {intl.formatMessage(omv.reviewedCount, { reviewed: done, total })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-labelledby={titleId}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-status-ok-fg"
          style={{ width: `${String(total ? (done / total) * 100 : 100)}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="min-w-0 text-meta text-text-2">
          {waiting.length
            ? intl.formatMessage(omv.notYet, {
                names: intl.formatList(
                  waiting.map((r) =>
                    r.remindedRevision === data.latestRevision
                      ? intl.formatMessage(omv.remindedName, { name: r.user.name })
                      : r.user.name,
                  ),
                ),
              })
            : intl.formatMessage(om.everyoneReviewed)}
        </p>
        {data.canRemind && waiting.length ? (
          <Button variant="outline" disabled={reminding} onClick={onRemind}>
            {intl.formatMessage(om.remind)}
          </Button>
        ) : null}
      </div>
      {said}
    </section>
  )
}

/**
 * One item of the register, as a card with a head like the agenda's sections (the `Meeting` boards as redrawn on
 * 2026-12-17): per declaration the name and its state, how and when it was made, the interest set apart, the chair's
 * decision, and while it waits an amber line with "Decide" (the person who rules) or "Record the chair's decision"
 * (the secretaries); Withdraw a quiet red button at the row's end. Then the memo flag and the quorum warning.
 */
function ItemDeclarations({
  item,
  me,
  chairs,
  names,
  meeting,
  recusedFrom,
  onRule,
  onWithdraw,
}: {
  item: RegisterItemResponse
  me: string | undefined
  chairs: Chairs
  names: Map<string, string>
  meeting: MeetingResponse
  recusedFrom: (itemId: string) => Set<string>
  onRule: (d: DeclarationResponse, onBehalf: boolean, opener: HTMLElement) => void
  onWithdraw: (d: DeclarationResponse, opener: HTMLElement) => void
}) {
  const intl = useIntl()
  const label = itemLabel(intl, item.number, item.title)
  const headingId = `declarations-item-${item.itemId}`
  const short = item.number ?? label
  const acting = officersAct(meeting.status)
  const officer = meeting.relation === 'OFFICER'
  return (
    <section aria-labelledby={headingId} className="min-w-0 rounded-[10px] border bg-card text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-t-[10px] border-b bg-sidebar px-4 py-2.5">
        <h3 id={headingId} dir="auto" className="font-semibold">
          {intl.formatMessage(omv.item, { name: label })}
        </h3>
        {item.declarations.length ? (
          <span className="text-xs text-muted-foreground">
            {intl.formatMessage(omv.declarationCount, { count: item.declarations.length })}
          </span>
        ) : null}
      </div>
      {item.recused ? <p className="px-4 pt-3 text-muted-foreground">{intl.formatMessage(om.youRecused)}</p> : null}
      {item.declarations.length ? (
        <ul className="flex flex-col">
          {item.declarations.map((d) => {
            const open = d.state !== 'WITHDRAWN'
            const own = d.user.id === me
            const ruler = rulerOf(d, chairs, recusedFrom)
            const rules = open && acting && !own && !item.recused && ruler !== undefined && ruler === me
            const records = open && acting && !own && !item.recused && !rules && meeting.canManage
            const decision =
              d.state === 'AWAITING_RULING' ||
              d.state === 'TAKING_PART' ||
              d.state === 'NOT_VOTING' ||
              (d.state === 'RECUSED' && d.ruling)
            const withdraws =
              open &&
              (own || !item.recused) &&
              ((officer && acting) || (meeting.status === 'HELD' && meeting.canManage))
            const values = { name: d.user.name, item: short }
            const awaiting = d.state === 'AWAITING_RULING'
            const decide =
              (rules || records) && decision ? (
                <Button
                  variant={awaiting ? 'default' : 'outline'}
                  className="h-auto whitespace-normal"
                  aria-label={intl.formatMessage(
                    rules ? (awaiting ? omv.decideNamed : omv.changeNamed) : omv.recordRulingNamed,
                    values,
                  )}
                  onClick={(e) => {
                    onRule(d, !rules, e.currentTarget)
                  }}
                >
                  {intl.formatMessage(rules ? (awaiting ? om.decide : om.changeDecision) : om.recordRuling)}
                </Button>
              ) : null
            return (
              <li key={d.id} className="flex flex-col gap-2 border-t px-4 py-3.5 first:border-t-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium">{d.user.name}</span>
                      <Badge tone={tones[d.state]}>{stateWords(intl, d.state)}</Badge>
                    </p>
                    <p className="text-xs text-muted-foreground">{originWords(intl, d, meeting.timeZone)}</p>
                  </div>
                  {withdraws ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="-me-2 shrink-0 text-destructive hover:text-destructive"
                      aria-label={intl.formatMessage(omv.withdrawNamed, values)}
                      onClick={(e) => {
                        onWithdraw(d, e.currentTarget)
                      }}
                    >
                      {intl.formatMessage(om.withdraw)}
                    </Button>
                  ) : null}
                </div>
                {d.correction ? <p>{intl.formatMessage(om.correction)}</p> : null}
                <blockquote
                  dir="auto"
                  className="rounded-e-md border-s-[3px] border-border-strong bg-sidebar px-3 py-2 whitespace-pre-line"
                >
                  {intl.formatMessage(dmv.nature, { nature: d.nature })}
                </blockquote>
                {d.ruling && !awaiting ? (
                  <p className="text-meta text-text-2">
                    {rulingWords(intl, d.ruling, meeting.timeZone)}
                    {d.ruling.note ? <> {intl.formatMessage(omv.rulingNote, { note: d.ruling.note })}</> : null}
                  </p>
                ) : null}
                {awaiting ? (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-status-warn-border bg-status-warn-bg py-2 ps-3 pe-2">
                    <p className="flex items-center gap-2 text-meta">
                      <Clock3 aria-hidden="true" className="size-3.5 shrink-0 text-status-warn-fg" />
                      {ruler === undefined
                        ? intl.formatMessage(om.noRuler)
                        : ruler === me
                          ? intl.formatMessage(om.waitingYou)
                          : intl.formatMessage(omv.waitingFor, { name: names.get(ruler) ?? '' })}
                    </p>
                    {decide}
                  </div>
                ) : decide ? (
                  <div>{decide}</div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
      {item.alsoReadsMemo.length || item.quorumWarning ? (
        <div className="flex flex-col gap-3 border-t px-4 py-3.5">
          {item.alsoReadsMemo.length ? (
            <p className="flex gap-2">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>
                {intl.formatMessage(omv.alsoReads, {
                  names: intl.formatList(item.alsoReadsMemo.map((p) => p.name)),
                  count: item.alsoReadsMemo.length,
                })}
              </span>
            </p>
          ) : null}
          {item.quorumWarning ? (
            <div className="flex gap-2 rounded-lg border border-status-warn-border bg-status-warn-bg p-3 text-status-warn-fg">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <div className="flex flex-col gap-1">
                <p>{quorumWords(intl, short, item.quorumWarning)}</p>
                <p>{intl.formatMessage(om.quorumTip)}</p>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
