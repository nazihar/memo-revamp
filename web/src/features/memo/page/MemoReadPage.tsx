import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMemoHistoryOptions, getMemoHistoryQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { claimTask, releaseTask } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { useToast } from '@/components/ui/toast-context'
import { MemoOrigins } from '@/features/actions/ActionLinks'
import { MemoActions } from '@/features/actions/open/MemoActions'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { Approvers, FirstCard, PhoneDecisionBar } from '../aside/AsideSlots'
import { PeopleWithAccess } from '../aside/PeopleWithAccess'
import type { DecisionKind } from '../decide/decision-kinds'
import { DoaPreviewDialog } from '../DoaPreviewDialog'
import { EndedApprovers } from '../ended/EndedApprovers'
import { EndedBar, WhatNext } from '../ended/EndedParts'
import { HowItEnded } from '../ended/HowItEnded'
import { FinalRecord } from '../FinalRecord'
import { MemoAttachments } from '../MemoAttachments'
import { MemoCoauthors } from '../MemoCoauthors'
import { MemoCommittees } from '../MemoCommittees'
import { MemoMeetingsCard } from '../meeting/MemoMeetingsCard'
import { ShallTheySee } from '../meeting/ShallTheySee'
import { TakeToMeetingDialog } from '../meeting/TakeToMeetingDialog'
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
import { ProgressTimeline, StatusLine } from '../progress/ProgressTimeline'
import { useMemoPapers } from '../progress/use-memo-papers'
import { timelineOf } from '../progress/progress-model'
import { ReturnedApprovers } from '../returned/ReturnedApprovers'
import { SignatureNote } from '../signatures/SignatureNote'
import { AttachmentsRow, ChangeMark, ResubmitBar, WhyItCameBack } from '../returned/ReturnedParts'
import { useSinceReturn } from '../returned/since-return'
import { ReviewApprovers } from '../review/ReviewApprovers'
import { TaskBanner } from '../review/TaskBanner'
import { focusProblem } from '../submit/focus-problem'
import { useSubmitCheck } from '../submit/submit-check'
import { SubmitProblems } from '../submit/SubmitProblems'
import { SinceVisit } from '../since/SinceCard'
import { useVisit } from '../since/useVisit'
import { CopyMemoDialog } from './CopyMemoDialog'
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
  const [copying, setCopying] = useState(false)
  const [sending, setSending] = useState(false)
  const allowed = new Set(view.allowedActions)
  const tab = tabOf(model, search.tab)
  // One visit per mount (T14, design §9.1): the since card and the note sheet's New tags read the same answer.
  const visit = useVisit(view.id)
  // Next task (T13): its offer goes into the decision dialogs of the right column and the phone bar.
  const nextTask = useNextTaskContext()
  // The history and the stamps the outcome bar, the lead cards and the phone rows read (T12, design §3).
  const facts = useOutcomeFacts(view, api.me)
  // The initiator's page in review (the `Sent` board): the same history, read once, drawn as the progress timeline.
  const progress = model.progress
  // The initiator's page while it is back with them (the `Returned` board): what changed since, on each part.
  const returned = model.returned
  const sinceReturn = useSinceReturn(view, returned)
  // Every reader's page once it has ended (the ended boards): how it ended, the round as it went, what next.
  const ended = model.ended
  const author = model.reader === 'author'
  // Anyone but its authors while it is in review (the `Memo` board): what is asked of them, then the approvals so far.
  const reviewing = model.reviewing
  const rounds = useQuery({
    ...getMemoHistoryOptions({ path: { id: view.id } }),
    enabled: progress || returned || ended || reviewing,
  })
  const papers = useMemoPapers(view)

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
  // Resubmit, as Submit on a draft (owner's update 13): what is missing is said beside its part before the form opens.
  const check = useSubmitCheck({
    view,
    fields: view.details,
    onReady: () => {
      api.openDialog('resubmit')
    },
    onFound: () => {
      selectTab('overview')
      focusProblem()
    },
  })
  const act = (kind: DecisionKind) => {
    if (kind === 'resubmit') void check.run()
    else api.openDialog(kind)
  }
  /** What the menu offers whatever the memo's state: the copy, and taking it to a meeting. */
  const always = {
    onCopy: () => {
      setCopying(true)
    },
    onMeeting: () => {
      setSending(true)
    },
  }
  const close = () => {
    api.openDialog('close')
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
  const outcome: ReactNode =
    model.outcome && !ended ? <OutcomeBar view={view} model={model.outcome} facts={facts} me={api.me} /> : null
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
  const lead: ReactNode = <LeadCards lead={model.lead} facts={facts} />
  // The final record of approved and closed memos (T12 restyles `FinalRecord`): first in the right column, first in
  // the Overview on phones (the `Approved` board).
  const finalRecord: ReactNode =
    view.rendition !== 'NONE' ? <FinalRecord memo={view} onProblem={api.onProblem} /> : null
  // Overview: the document (T12, `overview/DocumentCard`).
  const document: ReactNode = (
    <>
      <DocumentCard
        view={view}
        returnedVersion={facts?.returnedVersion}
        inReview={reviewing}
        {...(returned ? { mark: sinceReturn ? <ChangeMark changed={sinceReturn.document.changed} yet /> : null } : {})}
        onReplace={api.replace}
        onUploaded={api.refetch}
        onProblem={api.onProblem}
      />
      <SignatureNote memo={view} />
    </>
  )
  // Overview: the details (T12).
  const details: ReactNode = (
    <MemoDetails
      memo={view}
      onEdit={view.status === 'RETURNED' && allowed.has('EDIT') ? api.editDetails : undefined}
      {...(returned ? { mark: sinceReturn && !sinceReturn.details ? <ChangeMark changed={false} /> : null } : {})}
    />
  )
  // Overview: the latest note (T12, `overview/LatestNote`).
  const latestNote: ReactNode = ENDED.has(view.status) ? null : (
    <LatestNote
      memoId={view.id}
      plainOnly={reviewing}
      onOpen={() => {
        selectTab('notes')
      }}
    />
  )
  // Tab: the note sheet (T16; T14 passes `newSince`).
  const notes: ReactNode = (
    <NoteSheet
      memoId={view.id}
      documentVersion={view.document?.number}
      stage={ENDED.has(view.status) ? 'ended' : returned || model.outcome?.toYou ? 'returnedToYou' : 'live'}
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
      onAction={act}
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
  // Right column: the meetings it is on (ADR-0086), then committees (T11 restyles `MemoCommittees`).
  const committees: ReactNode = (
    <>
      <MemoMeetingsCard view={view} />
      <MemoCommittees memoId={view.id} />
    </>
  )
  // Whether people at a meeting may read it (ADR-0086, memo board 3): asked of its author, co-authors and approvers.
  const shallTheySee: ReactNode = <ShallTheySee memoId={view.id} />
  // Right column: the memo's actions (ADR-0087).
  const memoActions: ReactNode = <MemoActions memo={view} />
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
  const phoneBar: ReactNode = !phone ? null : ended ? (
    <EndedBar view={view} author={author} onClose={close} />
  ) : returned ? (
    <ResubmitBar
      view={view}
      since={sinceReturn}
      onResubmit={() => {
        act('resubmit')
      }}
    />
  ) : (
    <PhoneDecisionBar view={view} model={model} me={api.me} onDecided={decided} nextTask={nextTask?.offer} />
  )
  // The initiator's page in review: where it is now, above the tabs, and the timeline as the Overview. Anyone else's in
  // review: what is asked of them, or where it is now for a reader with no task.
  const statusLine: ReactNode =
    reviewing && view.myTask ? (
      <TaskBanner view={view} me={api.me} facts={facts} busy={claiming} onClaim={(release) => void claim(release)} />
    ) : progress || reviewing ? (
      <StatusLine
        view={view}
        papers={papers}
        onReminded={api.replace}
        onProblem={api.onProblem}
        onRecall={() => {
          api.openDialog('recall')
        }}
      />
    ) : null
  const timeline: ReactNode = progress ? (
    <ProgressTimeline
      view={view}
      me={api.me}
      timeline={timelineOf(view, rounds.data, api.me, visit.data?.previousSeenAt ?? undefined)}
      papers={papers}
    />
  ) : null
  // The initiator's page while it is back with them: why it came back above the tabs, and in the Overview what
  // can change, each marked, then the round as it went.
  const why: ReactNode = returned ? <WhyItCameBack ending={facts?.ending} /> : null
  // An ended memo's page: how it ended above the tabs, and in the Overview the document, details and attachments, then
  // the round as it went.
  const howItEnded: ReactNode = ended ? (
    <HowItEnded view={view} tone={model.outcome?.tone ?? 'neutral'} facts={facts} me={api.me} />
  ) : null
  const endedOverview: ReactNode = ended ? (
    <>
      {phone ? finalRecord : null}
      {document}
      {details}
      <AttachmentsRow
        view={view}
        since={undefined}
        readOnly
        onAdd={() => {
          selectTab('attachments')
        }}
      />
      <EndedApprovers
        view={view}
        me={api.me}
        timeline={timelineOf(view, rounds.data, api.me, undefined)}
        papers={papers}
        facts={facts}
      />
    </>
  ) : null
  const reviewOverview: ReactNode = reviewing ? (
    <>
      {since}
      {document}
      {details}
      <AttachmentsRow
        view={view}
        since={undefined}
        readOnly
        onAdd={() => {
          selectTab('attachments')
        }}
      />
      {latestNote}
      <ReviewApprovers
        view={view}
        me={api.me}
        timeline={timelineOf(view, rounds.data, api.me, visit.data?.previousSeenAt ?? undefined)}
        papers={papers}
      />
    </>
  ) : null
  const returnedOverview: ReactNode = returned ? (
    <>
      <SubmitProblems messages={check.at('other')} />
      <SubmitProblems messages={check.at('document')} />
      {document}
      <SubmitProblems messages={check.at('details')} />
      {details}
      <SubmitProblems messages={check.at('attachments')} />
      <AttachmentsRow
        view={view}
        since={sinceReturn}
        onAdd={() => {
          selectTab('attachments')
        }}
      />
      <SubmitProblems messages={check.at('approvers')} />
      <ReturnedApprovers
        view={view}
        me={api.me}
        timeline={timelineOf(view, rounds.data, api.me, undefined)}
        papers={papers}
        since={sinceReturn}
        onSaved={routeSaved}
        onProblem={api.onProblem}
        onPreview={preview}
      />
    </>
  ) : null
  // ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  const main = (
    <div className="flex min-w-0 flex-col gap-6">
      {statusLine}
      {why}
      {howItEnded}
      <MemoTabs
        model={model}
        tab={tab}
        onTab={selectTab}
        counts={counts}
        summaries={summaries}
        panels={{
          overview: progress ? (
            timeline
          ) : returned ? (
            returnedOverview
          ) : ended ? (
            endedOverview
          ) : reviewing ? (
            reviewOverview
          ) : (
            <>
              {since}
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
  const rest = ended ? (
    // The ended boards' right column: the final record and what next (phones: the Overview and the bottom bar), then
    // the committees and the people.
    <>
      {phone ? null : finalRecord}
      {phone ? null : <WhatNext view={view} author={author} onClose={close} />}
      {committees}
      {memoActions}
      {access}
      {coauthors}
      {interests}
    </>
  ) : returned ? (
    // The `Returned` board's right column: Back with you, then the people; the Overview holds the approvers.
    <>
      {committees}
      {memoActions}
      {access}
      {coauthors}
      {interests}
    </>
  ) : progress ? (
    // The `Sent` board's right column: the document, the details and the people; the timeline holds the approvers.
    <>
      {document}
      <MemoDetails memo={view} compact />
      {committees}
      {memoActions}
      {access}
      {coauthors}
      {interests}
    </>
  ) : (
    <>
      {approvers}
      {committees}
      {memoActions}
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
        actions={
          ended
            ? // The ended boards: the menu holds Use as a starting point alone; Watch only while news can still come (approved, not yet closed), for those
              // who don't get the memo's updates anyway.
              { ...always, noWatch: view.status !== 'APPROVED' || author }
            : returned
              ? {
                  // The `Returned` board: Edit sits on Details, and the menu holds the copy and Withdraw.
                  ...always,
                  onWithdraw: () => {
                    api.openDialog('withdraw')
                  },
                  noWatch: true,
                }
              : {
                  ...always,
                  onEdit: api.editDetails,
                  onClose: () => {
                    api.openDialog('close')
                  },
                  onClaim: (release) => void claim(release),
                  busy: claiming,
                  ...(progress
                    ? {
                        onRecall: () => {
                          api.openDialog('recall')
                        },
                        onWithdraw: () => {
                          api.openDialog('withdraw')
                        },
                        noWatch: true,
                      }
                    : {}),
                }
        }
      />
      {outcome}
      <MemoOrigins labels={view.followsUp} />
      {/* From 1024 px the right column sits beside the tabs; narrower it drops below them, and on phones the state's
          card comes first (§4.4, §4.5). */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,23.75rem)]">
        {/* In review the banner says what is asked, and the phone's bar holds the decisions (the `Memo` board). */}
        {phone ? shallTheySee : null}
        {phone && !returned && !reviewing ? stateCard : null}
        {main}
        <MemoAside sticky={returned || reviewing}>
          {phone ? null : shallTheySee}
          {phone ? null : stateCard}
          {rest}
        </MemoAside>
      </div>
      {phoneBar}
      {copying ? (
        <CopyMemoDialog
          memo={view}
          onClose={() => {
            setCopying(false)
          }}
        />
      ) : null}
      {sending ? (
        <TakeToMeetingDialog
          view={view}
          onClose={() => {
            setSending(false)
          }}
        />
      ) : null}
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
