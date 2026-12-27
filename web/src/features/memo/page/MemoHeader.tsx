import { useQuery } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { CalendarPlus, Pencil } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getForumOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { pmv } from '@/features/forums/papers-messages'
import { useTerms } from '@/features/terms/terms'
import { cm } from '../aside/aside-messages'
import { drm } from '../draft/draft-messages'
import { FollowToggle } from '../FollowToggle'
import { lm } from '../legacy-messages'
import { unnumberedNote } from '../memo-details'
import { referenceOf } from '../memo-fields'
import { actionButtons, mmv, statusLabels } from '../memo-messages'
import { statusIcon, statusTone } from '../memo-status'
import { backTargetOf, type MemoFrom } from './memo-search'
import { tm } from '../meeting/meeting-messages'
import { usePhone } from '@/lib/use-media-query'
import { prm } from '../progress/progress-messages'
import { rtm } from '../returned/returned-messages'
import { cpm } from './copy-messages'
import { pm } from './page-messages'
import { PageTitle } from '@/components/page/PageHeader'

/** What the header's page actions do; each shows only when the memo allows it and the page passes its handler. */
export interface MemoHeaderActions {
  /** EDIT: Edit details. */
  onEdit?: () => void
  /** CLOSE: Close memo (the initiator of an approved memo). */
  onClose?: () => void
  /** CLAIM and RELEASE of a shared task, in More options. */
  onClaim?: (release: boolean) => void
  /** RECLASSIFY (imported memos), in More options. */
  onReclassify?: () => void
  /** CORRECT_LEGACY (imported memos): Correct a legacy detail, a page action (design §11). */
  onCorrectLegacy?: () => void
  /** A claim or release is on its way. */
  busy?: boolean
  /**
   * RECALL and WITHDRAW in More options (the initiator's page in review, the `Sent` board). Once approvers have acted,
   * Recall stays in the menu, greyed, saying why. The `Returned` board passes Withdraw alone.
   */
  onRecall?: () => void
  onWithdraw?: () => void
  /** `canCopy`: Use as a starting point (owner's update 26), in More options. */
  onCopy?: () => void
  /** Take to a meeting (ADR-0086), for every reader of a memo that was sent; a button, on phones in More options. */
  onMeeting?: () => void
  /** Leaves out the bell: the initiator and co-authors always follow their memo (2026-12-14). */
  noWatch?: boolean
}

/**
 * "‹ Back to …" from the address's `from` (design §4.1): the Inbox tab it came from, Search (back through the history,
 * so the search's words stay in its fragment), Home, Notifications or the committee.
 */
export function MemoBackLink({ from }: { from: MemoFrom | undefined }) {
  const intl = useIntl()
  const terms = useTerms()
  const router = useRouter()
  const target = backTargetOf(from)
  const forumId = target.kind === 'committee' ? target.forumId : ''
  const forum = useQuery({ ...getForumOptions({ path: { forumId } }), enabled: forumId !== '' })
  switch (target.kind) {
    case 'search':
      return (
        <BackLink
          to="/search"
          onClick={(event) => {
            if (router.history.canGoBack()) {
              event.preventDefault()
              router.history.back()
            }
          }}
        >
          {intl.formatMessage(pm.backSearch)}
        </BackLink>
      )
    case 'home':
      return <BackLink to="/">{intl.formatMessage(pm.backHome)}</BackLink>
    case 'notifications':
      return <BackLink to="/notifications">{intl.formatMessage(pm.backNotifications)}</BackLink>
    case 'committee':
      return (
        <BackLink to={`/committees/${target.forumId}`}>
          {forum.data
            ? intl.formatMessage(pm.backCommittee, { committee: forum.data.name })
            : intl.formatMessage(pm.backCommittees, terms)}
        </BackLink>
      )
    case 'inbox':
      return (
        <BackLink to="/inbox" {...(target.tab ? { search: { tab: target.tab } } : {})}>
          {intl.formatMessage(pm.backInbox)}
        </BackLink>
      )
  }
}

/** Between the reference line's parts, as the boards write it. */
const SEP = ' · '

/** The reference line (§4.1): reference, type, round, classification, and the committee holding it. */
function ReferenceLine({ view }: { view: MemoView }) {
  const intl = useIntl()
  const showRound = view.round >= 2 || view.status === 'IN_REVIEW'
  const parts: ReactNode[] = [
    <span key="ref" className="font-mono">
      {unnumberedNote(intl, view) ?? referenceOf(intl, view.reference)}
    </span>,
    view.type.name,
    ...(showRound ? [intl.formatMessage(pm.round, { round: view.round })] : []),
    view.classification.name,
    ...(view.withForum ? [intl.formatMessage(pmv.withForum, { committee: view.withForum })] : []),
  ]
  const from = view.initiator?.name ?? view.legacy?.initiator.name
  return (
    <p className="text-sm text-muted-foreground max-sm:order-first">
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 ? SEP : null}
          {part}
        </span>
      ))}
      {/* Phones say who it is from here (§4.5); wider screens show it with the people. */}
      {from ? (
        <span className="sm:hidden">
          {SEP}
          {intl.formatMessage(mmv.from, { name: from })}
        </span>
      ) : null}
    </p>
  )
}

/**
 * The memo's header (redesign E05 design §4.1): the back link, the queue slot (T13), the subject with its status, the
 * reference line, and the page actions: Watch, Edit details, Close memo and More options (Claim, Release, Raise
 * classification; Watch on phones). [compact] leaves out the back link and the page actions, for E04's reading pane.
 */
export function MemoHeader({
  view,
  from,
  queue,
  compact = false,
  actions = {},
  badge,
  draft,
}: {
  view: MemoView
  from?: MemoFrom | undefined
  /** T13: "{n} of {m} in My tasks" with previous and next. */
  queue?: ReactNode
  compact?: boolean
  actions?: MemoHeaderActions
  /** In place of the status badge (the imported memo's "Imported" and legacy status, T19). */
  badge?: ReactNode
  /**
   * A draft (the `Draft` board, 2026-12-13): a pencil beside the subject opens Edit details ([onRename], EDIT), and
   * the page actions (Watch, Edit details) are left out; the steps hold the rest.
   */
  draft?: { onRename?: (() => void) | undefined }
}) {
  const intl = useIntl()
  const allowed = new Set(view.allowedActions)
  const status = badge ?? (
    <Badge tone={statusTone[view.status]} icon={statusIcon[view.status]}>
      {intl.formatMessage(statusLabels[view.status])}
    </Badge>
  )
  return (
    <header className="mb-5 flex flex-col gap-1">
      {compact ? null : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MemoBackLink from={from} />
          {queue}
        </div>
      )}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <PageTitle id="memo-title">{view.subject}</PageTitle>
            {status}
            {draft?.onRename && allowed.has('EDIT') ? (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground"
                aria-label={intl.formatMessage(drm.rename)}
                onClick={draft.onRename}
              >
                <Pencil aria-hidden="true" />
              </Button>
            ) : null}
          </div>
          <ReferenceLine view={view} />
        </div>
        {compact || draft ? null : <PageActions view={view} allowed={allowed} actions={actions} />}
      </div>
    </header>
  )
}

/** Not sent yet, or taken back: such a memo goes to no meeting. */
const NOT_TO_MEETINGS = new Set<MemoView['status']>(['DRAFT', 'WITHDRAWN', 'DISCARDED', 'CANCELLED'])

function PageActions({
  view,
  allowed,
  actions,
}: {
  view: MemoView
  allowed: Set<MemoView['allowedActions'][number]>
  actions: MemoHeaderActions
}) {
  const intl = useIntl()
  const phone = usePhone()
  const { onEdit, onClose, onClaim, onReclassify, onCorrectLegacy, busy, onRecall, onWithdraw, onCopy, noWatch } =
    actions
  const { onMeeting } = actions
  const meeting = onMeeting !== undefined && view.origin === 'NATIVE' && !NOT_TO_MEETINGS.has(view.status)
  const claim = onClaim !== undefined && allowed.has('CLAIM')
  const release = onClaim !== undefined && allowed.has('RELEASE')
  const reclassify = onReclassify !== undefined && allowed.has('RECLASSIFY')
  const withdraw = onWithdraw !== undefined && allowed.has('WITHDRAW')
  const recall = onRecall !== undefined && allowed.has('RECALL')
  const copy = onCopy !== undefined && view.canCopy
  const more = claim || release || reclassify || recall || withdraw || copy || (meeting && phone)
  return (
    <div className="flex flex-wrap items-center gap-2">
      {onEdit && allowed.has('EDIT') ? (
        <Button variant="outline" onClick={onEdit}>
          {intl.formatMessage(pm.editDetails)}
        </Button>
      ) : null}
      {onCorrectLegacy && allowed.has('CORRECT_LEGACY') ? (
        <Button variant="outline" onClick={onCorrectLegacy}>
          {intl.formatMessage(lm.correct)}
        </Button>
      ) : null}
      {onClose && allowed.has('CLOSE') ? (
        <Button variant="outline" onClick={onClose}>
          {intl.formatMessage(pm.closeMemo)}
        </Button>
      ) : null}
      {meeting && !phone ? (
        <Button variant="outline" onClick={onMeeting}>
          <CalendarPlus aria-hidden="true" />
          {intl.formatMessage(tm.action)}
        </Button>
      ) : null}
      {/* The bell, beside More options on every screen (2026-12-14): Watch is notifications only. */}
      {noWatch ? null : <FollowToggle memoId={view.id} />}
      {more ? (
        <ResponsiveMenu
          size="icon"
          outline
          label={intl.formatMessage(pm.moreOptions, { reference: referenceOf(intl, view.reference) })}
        >
          {claim ? (
            <ResponsiveMenuItem
              disabled={busy}
              onSelect={() => {
                onClaim(false)
              }}
            >
              <MenuLine label={intl.formatMessage(pm.claim)} hint={intl.formatMessage(pm.claimHint)} />
            </ResponsiveMenuItem>
          ) : null}
          {release ? (
            <ResponsiveMenuItem
              disabled={busy}
              onSelect={() => {
                onClaim(true)
              }}
            >
              <MenuLine label={intl.formatMessage(pm.release)} hint={intl.formatMessage(pm.releaseHint)} />
            </ResponsiveMenuItem>
          ) : null}
          {onRecall !== undefined && (recall || withdraw) ? (
            <ResponsiveMenuItem
              disabled={!recall}
              onSelect={() => {
                onRecall()
              }}
            >
              <MenuLine
                label={intl.formatMessage(cm.recall)}
                hint={intl.formatMessage(recall ? prm.recallMenuHint : prm.recallNotNow)}
              />
            </ResponsiveMenuItem>
          ) : null}
          {meeting && phone ? (
            <ResponsiveMenuItem
              onSelect={() => {
                onMeeting()
              }}
            >
              <MenuLine label={intl.formatMessage(tm.action)} hint={intl.formatMessage(tm.actionHint)} />
            </ResponsiveMenuItem>
          ) : null}
          {copy ? (
            <ResponsiveMenuItem
              onSelect={() => {
                onCopy()
              }}
            >
              <MenuLine label={intl.formatMessage(cpm.action)} hint={intl.formatMessage(cpm.actionHint)} />
            </ResponsiveMenuItem>
          ) : null}
          {withdraw ? (
            <>
              {claim || release || copy || (meeting && phone) || onRecall !== undefined ? (
                <ResponsiveMenuSeparator />
              ) : null}
              <ResponsiveMenuItem
                destructive
                onSelect={() => {
                  onWithdraw()
                }}
              >
                <MenuLine
                  label={intl.formatMessage(actionButtons.withdraw)}
                  hint={intl.formatMessage(view.status === 'RETURNED' ? rtm.withdrawHint : prm.withdrawMenuHint)}
                />
              </ResponsiveMenuItem>
            </>
          ) : null}
          {reclassify ? (
            <ResponsiveMenuItem
              onSelect={() => {
                onReclassify()
              }}
            >
              {intl.formatMessage(pm.reclassify)}
            </ResponsiveMenuItem>
          ) : null}
        </ResponsiveMenu>
      ) : null}
    </div>
  )
}

/** A menu item with its one-line hint under it (the `Memo` board's hand-on items). */
function MenuLine({ label, hint }: { label: string; hint: string }) {
  return (
    <span className="flex flex-col items-start py-0.5 text-start">
      <span>{label}</span> <span className="text-xs font-normal text-muted-foreground">{hint}</span>
    </span>
  )
}
