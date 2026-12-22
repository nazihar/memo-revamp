import { keepPreviousData, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { Info, Printer } from 'lucide-react'
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getAgendaDraftOptions,
  getMeetingAgendaOptions,
  getMeetingAgendaQueryKey,
  listAgendaRevisionsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { askToDiscuss, markAgendaSeen, withdrawDiscussionRequest } from '@/api/generated/sdk.gen'
import type {
  AgendaItemResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MemberItemResponse,
  MemberPaperResponse,
  WhatChangedResponse,
} from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { ErrorState, LoadingState } from '@/components/page/States'
import { useInDirectorFrame } from '@/features/director/mode'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'
import { FormDialog } from '@/components/ui/form-dialog'
import { DecisionsProvider } from '@/features/decisions/MemberDecisions'
import { VotesProvider } from '@/features/voting/item-votes'
import { DeclarationsProvider } from '@/features/meetings/declarations/DeclarationsContext'
import { DeclarationsPanel } from '@/features/meetings/declarations/DeclarationsPanel'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { FollowChip, FollowSwitch } from '../live/Follow'
import { LiveMeetingProvider } from '../live/LiveMeeting'
import { PresenterStrip } from '../live/PresenterStrip'
import { AgendaView } from './AgendaView'
import { lm } from './layout-messages'
import { AboutMeeting, AgendaRevisions, FromThisMeeting, MeetingGuests } from './MeetingAside'
import { pm, pmv } from './messages'
import { PaperViewer } from './PaperViewer'
import { ROOM_HEADING, ROOM_NOTE, ROOM_WARN } from './room'
import { keepTab } from './search'
import { WhatChangedDialog } from './WhatChanged'
import { countItems, lineName } from './words'
import './print.css'

const longDate = { day: 'numeric', month: 'long', year: 'numeric' } as const

// The officers' Board book panel (Phase 5 E01 T5) loads only for them, in a chunk of its own.
const BookPanel = lazy(() => import('./BookPanel'))
// The readers' "Your board book" card (Phase 5 E03 T5), for everyone else, in a chunk of its own too.
const BookCard = lazy(() => import('./BookCard'))

/** The latest revision's query key: consent requests answer it. */
const latestKey = (meetingId: string) => getMeetingAgendaQueryKey({ path: { meetingId } })

interface AgendaKey {
  _id?: string
  path?: { meetingId?: string }
  query?: { revision?: number }
}

/** Whether [key] is one of [meetingId]'s agenda queries; with [revision], one that reads it (or the latest). */
function agendaQuery(key: readonly unknown[], meetingId: string, revision?: number | null): boolean {
  const k = key[0] as AgendaKey | undefined
  if (k?._id !== 'getMeetingAgenda' || k.path?.meetingId !== meetingId) return false
  return revision === undefined || k.query?.revision === undefined || k.query.revision === revision
}

/** Puts the latest revision the server answered into every query that reads it. */
function putLatest(queryClient: QueryClient, meetingId: string, answer: MemberAgendaResponse): void {
  queryClient.setQueriesData<MemberAgendaResponse>(
    { predicate: (query) => agendaQuery(query.queryKey, meetingId, answer.revision) },
    answer,
  )
}

/** The paper [paperId] of [agenda], wherever it is. */
function findPaper(agenda: MemberAgendaResponse, paperId: string): MemberPaperResponse | undefined {
  const inItem = (i: MemberItemResponse): MemberPaperResponse | undefined =>
    i.papers.find((p) => p.id === paperId) ?? i.subItems.map(inItem).find(Boolean)
  return agenda.sections.flatMap((s) => s.items.map(inItem)).find(Boolean)
}

/** Reloads "My meetings" (the cards' "changes since you last looked"). */
function refreshMine(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (query) => (query.queryKey[0] as { _id?: string } | undefined)?._id === 'listMyMeetings',
  })
}

/** One sentence for a refused consent request or withdrawal. */
function refusal(intl: IntlShape, problem: unknown): string {
  if (!isProblem(problem)) return intl.formatMessage(pm.failed)
  switch (problem.reason) {
    case 'ALREADY_ASKED':
      return intl.formatMessage(pm.ALREADY_ASKED)
    case 'NO_REQUEST':
      return intl.formatMessage(pm.NO_REQUEST)
    case 'WRONG_STATE':
      return intl.formatMessage(pm.WRONG_STATE)
  }
  if (problem.status === 403) return intl.formatMessage(pm.forbidden)
  if (problem.status === 404 || problem.status === 409) return intl.formatMessage(pm.WRONG_STATE)
  return intl.formatMessage(pm.failed)
}

/**
 * The agenda tab of the meeting page (flow P; the `Meeting` boards as redrawn on 2026-12-17), in two columns: the
 * agenda, and beside it (under it on phones) "Your declarations" (above the agenda on phones), "For this meeting" or
 * "From this meeting", "About this meeting" with the agenda's revisions, and the guests. [below] follows the agenda in
 * its column ("Actions from this meeting" for the officers). The agenda part (flow P): the revision the reader is on (the latest, or an earlier one they chose),
 * "What changed since you last looked" with "Show changes" (P2), the agenda itself, papers in the PDF viewer, and
 * consent requests. A revision shown is marked seen once, after it is on screen. Above it, the Declarations panel, and
 * on its items declaring an interest (E04 T6, flow S) for everyone in the audience and the officers once the agenda is
 * published; a `forum.read` holder outside the audience declares nothing. The `Meeting` board's look (redesign E09
 * T5): the kit's sizes, 32 px buttons (44 px on phones); a refused consent request or withdrawal is said under its item,
 * never in a toast. For the officers, once the agenda is published, the "Board book" panel above it (Phase 5 E01
 * T5); for the others, their own book's card (E03 T5). While the meeting is in progress (E07 T6, board B8), the live
 * mode wraps the column: the presenter strip for the secretaries and the presiding chair, "Follow the meeting" and the
 * "Now" chip for everyone else.
 */
export function MeetingAgenda({ meeting, below }: { meeting: MeetingResponse; below?: ReactNode }) {
  const { id: meetingId, forumId, relation } = meeting
  // In director mode's frame an officer gets the member's view (design D7, review S2): their own book's card, no
  // agenda-draft read, no guests, no running the votes. The officers' tools are one press away (Open in the full app).
  const inFrame = useInDirectorFrame()
  const officerTools = relation === 'OFFICER' && !inFrame
  const asShown = useMemo(
    () => (inFrame && meeting.canManage ? { ...meeting, canManage: false } : meeting),
    [inFrame, meeting],
  )
  const intl = useIntl()
  const phone = usePhone()
  const queryClient = useQueryClient()
  const toast = useToast()
  const titleId = useId()
  const router = useRouter()
  const navigate = useNavigate({ from: '/meetings/$meetingId' })
  const search = useSearch({ from: '/_shell/_signedIn/meetings/$meetingId' })
  // The latest revision asked for by its number reads the same as the latest, so it shares the latest's cache (opening
  // a paper puts its revision in the address without reloading the agenda).
  const latestKnown = queryClient.getQueryData<MemberAgendaResponse>(latestKey(meetingId))?.latestRevision
  const chosen = search.revision !== undefined && search.revision !== latestKnown ? search.revision : undefined
  const options = getMeetingAgendaOptions({
    path: { meetingId },
    ...(chosen === undefined ? {} : { query: { revision: chosen } }),
  })
  const agenda = useQuery({ ...options, placeholderData: keepPreviousData })
  const data = agenda.data
  const latest = data ? data.revision == null || data.revision === data.latestRevision : true
  // For the officers, a paper on the agenda opens the paper's page (the `Meeting` boards, 2026-12-16): the draft knows
  // which paper each item carries, under the same item ids.
  const draft = useQuery({
    ...getAgendaDraftOptions({ path: { meetingId } }),
    enabled: officerTools,
    retry: false,
  })
  const submissions = useMemo(() => {
    const byItem = new Map<string, string>()
    const walk = (items: AgendaItemResponse[]) => {
      for (const item of items) {
        if (item.submissionId) byItem.set(item.id, item.submissionId)
        walk(item.subItems)
      }
    }
    for (const section of draft.data?.sections ?? []) walk(section.items)
    return byItem
  }, [draft.data])
  const revisions = useQuery({
    ...listAgendaRevisionsOptions({ path: { meetingId } }),
    enabled: (data?.latestRevision ?? 0) > 1,
  })

  // "What changed" as it was when the page opened: marking the revision seen empties it on the next read.
  const [changes, setChanges] = useState<WhatChangedResponse | null>(null)
  if (data?.whatChanged?.count && changes === null) setChanges(data.whatChanged)

  // Mark the revision shown as seen, once it is on screen (it only ever moves forward).
  const posted = useRef(0)
  const shown = data && !data.preview ? (data.revision ?? 0) : 0
  const lastSeen = data?.lastSeenRevision ?? 0
  useEffect(() => {
    if (!shown || shown <= lastSeen || shown <= posted.current) return
    posted.current = shown
    markAgendaSeen({ path: { meetingId }, body: { revision: shown }, throwOnError: true }).then(
      () => refreshMine(queryClient),
      () => {
        posted.current = 0
      },
    )
  }, [meetingId, shown, lastSeen, queryClient])

  // The open paper is in the address (`?paper=`), so Back closes the viewer. [pushed] says this page opened it (closing
  // goes back), not a link or a reload (closing replaces the address). When the paper leaves the address, however it
  // left, focus returns to its button.
  const pushed = useRef(false)
  const lastPaper = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (search.paper) {
      lastPaper.current = search.paper
      return
    }
    pushed.current = false
    const id = lastPaper.current
    lastPaper.current = undefined
    if (id) document.querySelector<HTMLElement>(`[data-paper-id="${id}"]`)?.focus()
  }, [search.paper])

  const [showChanges, setShowChanges] = useState(false)
  const [asking, setAsking] = useState<MemberItemResponse>()
  const [busyItem, setBusyItem] = useState<string>()
  const [refused, setRefused] = useState<{ itemId: string; text: string }>()

  if (agenda.isPending) return <LoadingState rows={4} />
  if (agenda.isError || !data) return <ErrorState error={agenda.error} onRetry={() => void agenda.refetch()} />

  const markOpened = (paperId: string) => {
    queryClient.setQueriesData<MemberAgendaResponse>(
      { predicate: (query) => agendaQuery(query.queryKey, meetingId) },
      (current) => (current ? withPaperOpened(current, paperId) : current),
    )
  }

  /** The address without the paper: the revision stays only when it is an earlier one. */
  const reading = data.revision != null && data.revision !== data.latestRevision ? data.revision : undefined
  const openPaper = (p: MemberPaperResponse) => {
    pushed.current = true
    void navigate({
      search: { ...keepTab(search), paper: p.id, ...(data.revision != null ? { revision: data.revision } : {}) },
    })
  }
  const closePaper = () => {
    if (pushed.current) {
      pushed.current = false
      router.history.back()
    } else {
      void navigate({
        search: { ...keepTab(search), ...(reading === undefined ? {} : { revision: reading }) },
        replace: true,
      })
    }
  }
  const paper = search.paper ? findPaper(data, search.paper) : undefined

  const withdraw = async (item: MemberItemResponse) => {
    setBusyItem(item.id)
    setRefused(undefined)
    try {
      const answer = await withdrawDiscussionRequest({
        path: { meetingId, itemId: item.id },
        throwOnError: true,
      })
      putLatest(queryClient, meetingId, answer.data)
      toast.show(intl.formatMessage(pm.withdrawn), 'success')
    } catch (problem) {
      await queryClient.invalidateQueries({ predicate: (query) => agendaQuery(query.queryKey, meetingId) })
      setRefused({ itemId: item.id, text: refusal(intl, problem) })
    } finally {
      setBusyItem(undefined)
    }
  }

  const revision = data.revision
  const published = data.publishedAt
    ? intl.formatDate(data.publishedAt, { ...longDate, timeZone: data.timeZone })
    : undefined
  const span = intl.formatDateTimeRange(new Date(data.startsAt), new Date(data.endsAt), {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: data.timeZone,
  })
  const goRevision = (next: number) => {
    void navigate({
      search: { ...keepTab(search), ...(next === data.latestRevision ? {} : { revision: next }) },
      replace: true,
    })
  }
  const agendaPart = (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={titleId} className={ROOM_HEADING}>
            {intl.formatMessage(pm.agenda)}
          </h2>
          {revision != null ? (
            <p className="text-meta text-muted-foreground tabular-nums">
              {[
                intl.formatMessage(lm.revisionN, { number: revision }),
                intl.formatMessage(lm.itemCount, { count: countItems(data) }),
                span,
              ].join(' · ')}
            </p>
          ) : null}
        </div>
        {revision != null ? (
          <Button
            variant="outline"
            className="max-sm:hidden print:hidden"
            onClick={() => {
              window.print()
            }}
          >
            <Printer aria-hidden="true" />
            {intl.formatMessage(pm.print)}
          </Button>
        ) : null}
      </div>
      {revision == null ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(pm.notPublished)}</p>
      ) : (
        <>
          {published ? (
            <p className="hidden print:block">
              {intl.formatMessage(pmv.printedRevision, { number: revision, date: published })}
            </p>
          ) : null}
          {search.paper && !paper ? (
            <p role="status" className={ROOM_WARN}>
              {intl.formatMessage(pm.paperMissing)}
            </p>
          ) : null}
          {!latest ? (
            <div className={`${ROOM_WARN} flex-wrap items-center gap-3 print:hidden`}>
              <p className="min-w-0 flex-1">
                {intl.formatMessage(pmv.readingEarlier, { number: revision, date: published ?? '' })}
              </p>
              <Button
                variant="outline"
                className="max-sm:min-h-11"
                onClick={() => {
                  void navigate({ search: keepTab(search), replace: true })
                }}
              >
                {intl.formatMessage(pm.readLatest)}
              </Button>
            </div>
          ) : changes?.count ? (
            <div
              role="note"
              className="flex flex-col gap-x-3.5 gap-y-2.5 rounded-md border border-info-border bg-info-bg px-3.5 py-2.5 text-sm sm:flex-row sm:items-center print:hidden"
            >
              <div className="flex min-w-0 flex-1 gap-2.5">
                <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info-fg" />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="font-semibold">{intl.formatMessage(pmv.changesSince, { count: changes.count })}</p>
                  <p className="text-text-2">
                    {[
                      intl.formatMessage(pmv.changedOn, { number: revision, date: published ?? '' }),
                      data.note ? intl.formatMessage(pmv.note, { note: data.note }) : undefined,
                      intl.formatMessage(lm.eachMarked),
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                className="shrink-0 max-sm:min-h-11"
                onClick={() => {
                  setShowChanges(true)
                }}
              >
                {intl.formatMessage(pm.showChanges)}
              </Button>
            </div>
          ) : revision > 1 || data.note ? (
            <div role="note" className={`${ROOM_NOTE} print:hidden`}>
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <p>
                {[
                  intl.formatMessage(revision > 1 ? pmv.changedOn : pmv.publishedOn, {
                    number: revision,
                    date: published ?? '',
                  }),
                  data.note ? intl.formatMessage(pmv.note, { note: data.note }) : undefined,
                ]
                  .filter(Boolean)
                  .join(' ')}
              </p>
            </div>
          ) : null}
          <AgendaView
            agenda={data}
            latest={latest}
            actions={{
              onOpenPaper: openPaper,
              ...(submissions.size ? { paperPage: { forumId, submissions } } : {}),
              onAsk: (item) => {
                setAsking(item)
              },
              onWithdraw: (item) => void withdraw(item),
              ...(busyItem ? { busyItem } : {}),
              ...(refused ? { refused } : {}),
            }}
          />
        </>
      )}
      {paper && revision != null ? (
        <PaperViewer
          key={paper.id}
          meetingId={meetingId}
          revision={revision}
          paper={paper}
          onOpened={() => {
            markOpened(paper.id)
          }}
          onClose={closePaper}
        />
      ) : null}
      {showChanges && changes ? (
        <WhatChangedDialog
          changes={changes}
          onClose={() => {
            setShowChanges(false)
          }}
        />
      ) : null}
      {asking ? (
        <AskDialog
          meetingId={meetingId}
          item={asking}
          onClose={() => {
            setAsking(undefined)
          }}
        />
      ) : null}
    </section>
  )
  // The live meeting (E07 T6, board B8): while it runs, on the latest revision, for its audience and officers.
  const liveOn =
    meeting.status === 'IN_PROGRESS' &&
    meeting.kind !== 'CIRCULATION' &&
    relation !== 'READER' &&
    latest &&
    revision != null &&
    !data.preview
  const column = (
    <div className="flex max-w-[780px] min-w-0 flex-[999_1_520px] flex-col gap-4">
      {phone ? <DeclarationsPanel /> : null}
      {officerTools && data.latestRevision ? (
        <Suspense fallback={null}>
          <BookPanel meeting={meeting} />
        </Suspense>
      ) : null}
      {!officerTools && data.latestRevision ? (
        <Suspense fallback={null}>
          <BookCard meeting={meeting} />
        </Suspense>
      ) : null}
      {liveOn ? (
        <>
          <PresenterStrip />
          <FollowSwitch />
        </>
      ) : null}
      {agendaPart}
      {below}
      {liveOn ? <FollowChip /> : null}
    </div>
  )
  return (
    <DeclarationsProvider agenda={data} enabled={relation !== 'READER' && revision != null && !data.preview}>
      <DecisionsProvider agenda={latest ? data : undefined}>
        <VotesProvider meeting={asShown} current={meeting.kind === 'CIRCULATION' || (latest && !data.preview)}>
          <div className="flex flex-wrap items-start gap-6">
            {liveOn ? (
              <LiveMeetingProvider meeting={meeting} agenda={data} paperOpen={search.paper !== undefined}>
                {column}
              </LiveMeetingProvider>
            ) : (
              column
            )}
            <aside
              aria-label={intl.formatMessage(lm.asideLabel)}
              className="flex max-w-[360px] min-w-0 flex-[1_1_300px] flex-col gap-4 max-sm:max-w-none print:hidden"
            >
              {phone ? null : <DeclarationsPanel />}
              <FromThisMeeting meeting={meeting} agenda={data} />
              <AboutMeeting
                meeting={meeting}
                agenda={
                  revision != null ? (
                    <AgendaRevisions agenda={data} published={revisions.data ?? []} onRevision={goRevision} />
                  ) : undefined
                }
              />
              {officerTools || asShown.canManage ? <MeetingGuests meeting={meeting} /> : null}
            </aside>
          </div>
        </VotesProvider>
      </DecisionsProvider>
    </DeclarationsProvider>
  )
}

/** The agenda with [paperId] marked as opened, wherever it is. */
function withPaperOpened(current: MemberAgendaResponse, paperId: string): MemberAgendaResponse {
  const item = (i: MemberItemResponse): MemberItemResponse => ({
    ...i,
    papers: i.papers.map((p) => (p.id === paperId ? { ...p, opened: true } : p)),
    subItems: i.subItems.map(item),
  })
  return { ...current, sections: current.sections.map((s) => ({ ...s, items: s.items.map(item) })) }
}

/**
 * "Ask for item 7 to be discussed separately?" (flow P1): the secretary and the chair are told, and the reader may
 * withdraw it until the meeting starts. One Idempotency-Key per dialog, so a retry is the same request.
 */
function AskDialog({ meetingId, item, onClose }: { meetingId: string; item: MemberItemResponse; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [key] = useState(newIdempotencyKey)
  const submit = async (): Promise<string | undefined> => {
    try {
      const answer = await askToDiscuss({
        path: { meetingId, itemId: item.id },
        headers: { 'Idempotency-Key': key },
        throwOnError: true,
      })
      putLatest(queryClient, meetingId, answer.data)
      toast.show(intl.formatMessage(pm.asked), 'success')
      onClose()
      return undefined
    } catch (problem) {
      if (isProblem(problem) && (problem.status === 409 || problem.status === 404)) {
        await queryClient.invalidateQueries({ predicate: (query) => agendaQuery(query.queryKey, meetingId) })
      }
      return refusal(intl, problem)
    }
  }
  return (
    <FormDialog
      title={intl.formatMessage(pmv.askTitle, { number: item.number ?? lineName(intl, item) })}
      description={intl.formatMessage(pm.askExplain)}
      submitLabel={intl.formatMessage(pm.askSubmit)}
      cancelLabel={intl.formatMessage(pm.cancel)}
      onSubmit={submit}
      onClose={onClose}
    />
  )
}
