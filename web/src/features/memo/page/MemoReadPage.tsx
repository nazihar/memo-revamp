import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMemoHistoryQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { claimTask, releaseTask } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { useToast } from '@/components/ui/toast-context'
import { MemoOrigins } from '@/features/actions/ActionLinks'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { Approvers, FirstCard, PhoneDecisionBar } from '../aside/AsideSlots'
import { PeopleWithAccess } from '../aside/PeopleWithAccess'
import type { DecisionKind } from '../decide/decision-kinds'
import { DoaPreviewDialog } from '../DoaPreviewDialog'
import { FinalRecord } from '../FinalRecord'
import { MemoAttachments } from '../MemoAttachments'
import { MemoCoauthors } from '../MemoCoauthors'
import { MemoCommittees } from '../MemoCommittees'
import { MemoDetails } from '../MemoDetails'
import { MemoHistory } from '../MemoHistory'
import { MemoInterests } from '../MemoInterests'
import { MemoLinks } from '../MemoLinks'
import { mm } from '../memo-messages'
import { QueuePosition } from '../next/QueuePosition'
import { useNextTaskContext } from '../next/useNextTask'
import type { Decided } from '../aside/DecisionBar'
import { NoteSheet } from '../notes/NoteSheet'
import { DocumentCard } from '../overview/DocumentCard'
import { LatestNote } from '../overview/LatestNote'
import { LeadCards } from '../overview/LeadCard'
import { OutcomeBar } from '../overview/OutcomeBar'
import { useOutcomeFacts } from '../overview/outcome-facts'
import { SinceVisit } from '../since/SinceCard'
import { useVisit } from '../since/useVisit'
import { MemoAside } from './MemoAside'
import { MemoHeader } from './MemoHeader'
import { ENDED, tabOf, type MemoTab, type PageModel } from './memo-page-state'
import type { MemoSearch } from './memo-search'
import { MemoTabs } from './MemoTabs'
import { tabCounts, tabSummaries } from './tab-summaries'

/** What the page's parts do through the page: the memo's refresh, refusals, and the dialogs `MemoPage` owns. */
export interface MemoPageApi {
  /** The memo the server answered with; what it touched is read again. */
  replace: (next: MemoView) => void
  /** Reads the memo again (after an upload). */
  refetch: () => void
  /** A refused change, in words. */
  onProblem: (problem: Problem | undefined) => void
  /** Opens a decision's dialog (`decide/DecisionDialog`). */
  openDialog: (kind: DecisionKind) => void
  /** Opens Edit details. */
  editDetails: () => void
  /** The signed-in person's id. */
  me: string | undefined
}

/**
 * The memo page for every status after submission (redesign E05 design §4): the header, the outcome bar, the five tabs
 * and the right column. Each later task fills **one slot** below, marked with its task:
 * - the header's queue (T13) and page actions;
 * - the outcome bar (T12);
 * - the Overview's parts: since you last looked (T14), the lead cards, final record, document, details and latest
 *   note (T12);
 * - the tabs: note sheet (T16), attachments, linked memos and history (T17), and the tab labels with counts (T17);
 * - the right column: the state's card and Approvers (T11), committees (T11), people with access, co-authors and
 *   interests (T15);
 * - the phone decision bar (T11).
 *
 * Until then each slot holds the part the page had before E05, as it was.
 */
export function MemoReadPage({
  view,
  model,
  search,
  api,
}: {
  view: MemoView
  model: PageModel
  search: MemoSearch
  api: MemoPageApi
}) {
  const intl = useIntl()
  const toast = useToast()
  const phone = usePhone()
  const navigate = useNavigate({ from: '/memos/$memoId' })
  const queryClient = useQueryClient()
  const [claiming, setClaiming] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const allowed = new Set(view.allowedActions)
  const tab = tabOf(model, search.tab)
  // One visit per mount (T14, design §9.1): the since card and the note sheet's New tags read the same answer.
  const visit = useVisit(view.id)
  // Next task (T13): its offer goes into the decision dialogs of the right column and the phone bar.
  const nextTask = useNextTaskContext()
  // The history and the stamps the outcome bar, the lead cards and the phone rows read (T12, design §3).
  const facts = useOutcomeFacts(view, api.me)

  /** Claim or release a shared task (design E04 §4.2): no remark, so no dialog. */
  const claim = async (release: boolean) => {
    const taskId = view.myTask?.id
    if (!taskId) return
    setClaiming(true)
    try {
      const options = {
        path: { taskId },
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        throwOnError: true as const,
      }
      const next = release ? await releaseTask(options) : await claimTask(options)
      toast.show(intl.formatMessage(mm.done), 'success')
      api.replace(next.data)
    } catch (problem) {
      api.onProblem(problem as Problem | undefined)
    } finally {
      setClaiming(false)
    }
  }
  /**
   * A decision from the right column or the phone bar goes to the next task (T13): once the task has left the reader,
   * the next one opens, the toast offers it, or the page goes back. Outside the memo page's next task, back to My tasks.
   */
  const decided: Decided = (taskId, next, kind) => {
    if (nextTask) nextTask.decided(view, next, kind)
    else if (next.myTask?.id !== taskId) void navigate({ to: '/inbox', search: { tab: 'tasks' } })
  }
  const selectTab = (next: MemoTab) => {
    void navigate({
      search: (prev) => ({ ...prev, tab: next === 'overview' ? undefined : next }),
      replace: true,
      resetScroll: false,
    })
  }

  // ── Slots ───────────────────────────────────────────────────────────────────────────────────────────────────────
  // Header: the queue position (T13).
  const queue: ReactNode = <QueuePosition from={search.from} />
  // Under the header: the outcome bar (T12, `overview/OutcomeBar`).
  const outcome: ReactNode = model.outcome ? (
    <OutcomeBar view={view} model={model.outcome} facts={facts} me={api.me} />
  ) : null
  // Overview: since you last looked (T14, `since/SinceCard`).
  const since: ReactNode = (
    <SinceVisit
      memoId={view.id}
      visit={visit.data}
      onRead={() => {
        selectTab('notes')
      }}
    />
  )
  // Overview: the lead cards of `model.lead` (T12, `overview/LeadCard`).
  const lead: ReactNode = <LeadCards view={view} lead={model.lead} facts={facts} />
  // Overview: the final record of approved and closed memos (T12 restyles `FinalRecord`).
  const finalRecord: ReactNode =
    view.rendition !== 'NONE' ? <FinalRecord memo={view} onProblem={api.onProblem} /> : null
  // Overview: the document (T12, `overview/DocumentCard`).
  const document: ReactNode = (
    <DocumentCard
      view={view}
      returnedVersion={facts?.returnedVersion}
      onReplace={api.replace}
      onUploaded={api.refetch}
      onProblem={api.onProblem}
    />
  )
  // Overview: the details (T12).
  const details: ReactNode = (
    <MemoDetails memo={view} onEdit={view.status === 'RETURNED' && allowed.has('EDIT') ? api.editDetails : undefined} />
  )
  // Overview: the latest note (T12, `overview/LatestNote`).
  const latestNote: ReactNode = ENDED.has(view.status) ? null : (
    <LatestNote
      memoId={view.id}
      onOpen={() => {
        selectTab('notes')
      }}
    />
  )
  // Tab: the note sheet (T16; T14 passes `newSince`).
  const notes: ReactNode = (
    <NoteSheet
      memoId={view.id}
      stage={ENDED.has(view.status) ? 'ended' : model.outcome?.toYou ? 'returnedToYou' : 'live'}
      newSince={visit.data?.previousSeenAt ?? undefined}
      onChanged={() =>
        void queryClient.invalidateQueries({ queryKey: getMemoHistoryQueryKey({ path: { id: view.id } }) })
      }
    />
  )
  // Tab: attachments (T17).
  const attachments: ReactNode = <MemoAttachments memo={view} onProblem={api.onProblem} />
  // Tab: linked memos (T17).
  const links: ReactNode = (
    <MemoLinks
      memo={view}
      onChanged={api.replace}
      onProblem={api.onProblem}
      onDone={(message) => {
        toast.show(message, 'success')
      }}
    />
  )
  // Tab: history (T17, `MemoHistory`).
  const history: ReactNode = <MemoHistory memo={view} />
  // Tabs: the counts, and the phone rows' summaries (T17).
  const counts = tabCounts(view)
  const summaries = tabSummaries(intl, view, view.status === 'RETURNED' ? facts?.ending?.action.occurredAt : undefined)
  // Right column: the state's card (T11, `aside/DecisionCard`, `WaitingCard`, `BackWithYouCard`, …).
  const stateCard: ReactNode = (
    <FirstCard
      view={view}
      model={model}
      me={api.me}
      bar={phone}
      onAction={api.openDialog}
      onDecided={decided}
      nextTask={nextTask?.offer}
    />
  )
  // Right column: Approvers (T11, `aside/RouteProgress`).
  const routeSaved = (saved: MemoView) => {
    toast.show(intl.formatMessage(mm.routeSaved), 'success')
    api.replace(saved)
  }
  const preview = () => {
    setPreviewing(true)
  }
  const approvers: ReactNode = (
    <Approvers
      view={view}
      model={model}
      me={api.me}
      onSaved={routeSaved}
      onProblem={api.onProblem}
      onPreview={preview}
    />
  )
  // Right column: committees (T11 restyles `MemoCommittees`).
  const committees: ReactNode = <MemoCommittees memoId={view.id} />
  // Right column: people with access (T15, `aside/PeopleWithAccess`).
  const access: ReactNode = <PeopleWithAccess memo={view} me={api.me} onProblem={api.onProblem} />
  // Right column: co-authors (T15), while a draft or when it has any.
  const coauthors: ReactNode = (
    <MemoCoauthors memo={view} me={api.me} onChanged={api.replace} onProblem={api.onProblem} />
  )
  // Right column: declared interests (T15), while editable or when it has any.
  const interests: ReactNode = (
    <MemoInterests memo={view} editable={allowed.has('EDIT')} onChanged={api.replace} onProblem={api.onProblem} />
  )
  // Phones: the decision bar (T11, `aside/DecisionBar`).
  const phoneBar: ReactNode = phone ? (
    <PhoneDecisionBar view={view} model={model} onDecided={decided} nextTask={nextTask?.offer} />
  ) : null
  // ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  const main = (
    <div className="flex min-w-0 flex-col gap-6">
      <MemoTabs
        model={model}
        tab={tab}
        onTab={selectTab}
        counts={counts}
        summaries={summaries}
        panels={{
          overview: (
            <>
              {since}
              {finalRecord}
              {lead}
              {document}
              {details}
              {latestNote}
            </>
          ),
          notes,
          attachments,
          links,
          history,
        }}
      />
    </div>
  )
  const rest = (
    <>
      {approvers}
      {committees}
      {access}
      {coauthors}
      {interests}
    </>
  )

  return (
    <section aria-labelledby="memo-title" className="pb-24 md:pb-0">
      <MemoHeader
        view={view}
        from={search.from}
        queue={queue}
        actions={{
          onEdit: api.editDetails,
          onClose: () => {
            api.openDialog('close')
          },
          onClaim: (release) => void claim(release),
          busy: claiming,
        }}
      />
      {outcome}
      <MemoOrigins labels={view.followsUp} />
      {/* From 1024 px the right column sits beside the tabs; narrower it drops below them, and on phones the state's
          card comes first (§4.4, §4.5). */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,23.75rem)]">
        {phone ? stateCard : null}
        {main}
        <MemoAside>
          {phone ? null : stateCard}
          {rest}
        </MemoAside>
      </div>
      {phoneBar}
      {previewing ? (
        <DoaPreviewDialog
          memoId={view.id}
          onClose={() => {
            setPreviewing(false)
          }}
        />
      ) : null}
    </section>
  )
}
