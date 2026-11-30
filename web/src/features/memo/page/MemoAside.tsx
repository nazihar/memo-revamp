import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { pmv } from '@/features/forums/papers-messages'
import type { DecisionKind } from '../decide/decision-kinds'
import { dueLabel, isOverdue } from '../due'
import { actionButtons, mm, mmv } from '../memo-messages'
import { RouteEditor } from '../RouteEditor'
import { routeEntryLabel } from '../route-entry'
import type { Problem } from '@/api/http'
import { pm } from './page-messages'

/**
 * The right column (design §4.4): from 1024 px a column of 320–380 px beside the tabs; narrower, under them. Its parts
 * come in this order and nothing else goes in it (Rules §5):
 * 1. the state's card (T11; on phones the page puts it before the tabs instead, §4.5);
 * 2. Approvers (T11's `RouteProgress`);
 * 3. Committees (when there are papers);
 * 4. People with access (T15);
 * 5. Co-authors (T15);
 * 6. Declared interests (T15).
 */
export function MemoAside({ children }: { children: ReactNode }) {
  const intl = useIntl()
  return (
    <aside aria-label={intl.formatMessage(pm.about)} className="flex min-w-0 flex-col gap-6">
      {children}
    </aside>
  )
}

/** A card of the page with its heading and an optional lead, as the memo page has drawn them since Phase 1. */
export function Section({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <section className="rounded-md border p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      {lead ? <p className="mb-3 text-sm text-muted-foreground">{lead}</p> : <div className="mb-3" />}
      {children}
    </section>
  )
}

/** Which dialog each allowed action opens; EDIT, UPLOAD_DOCUMENT and EDIT_ROUTE are handled on the page itself. */
const DIALOG_ACTIONS: Partial<Record<MemoView['allowedActions'][number], DecisionKind>> = {
  APPROVE: 'approve',
  RETURN: 'return',
  REJECT: 'reject',
  SUBMIT: 'submit',
  RESUBMIT: 'resubmit',
  WITHDRAW: 'withdraw',
  DISCARD: 'discard',
  RECOMMEND: 'recommend',
  RECALL: 'recall',
  ANSWER: 'answer',
  OPINION: 'opinion',
  SEND_BACK: 'sendBack',
  FORWARD: 'forward',
  DELEGATE: 'delegate',
  ASK: 'ask',
  REFER: 'refer',
  RECUSE: 'recuse',
}

/** The main action of the bar; the others are outlined. */
const PRIMARY = new Set<DecisionKind>(['approve', 'recommend', 'submit', 'resubmit', 'answer', 'opinion'])

/**
 * The state's card until T11 builds the cards of design §6: who holds the memo, its due date, the reader's step and
 * task, then a toolbar with every decision the memo allows, fixed at the bottom on phones. Claim and Release are in
 * the header's More options, Close memo is a page action (§4.1).
 */
export function StateCard({ view, onAction }: { view: MemoView; onAction: (kind: DecisionKind) => void }) {
  const intl = useIntl()
  const allowed = new Set(view.allowedActions)
  const dialogs = view.allowedActions.flatMap((a) => (DIALOG_ACTIONS[a] ? [DIALOG_ACTIONS[a]] : []))
  const holders = view.holders.length > 0 || Boolean(view.myTask) || Boolean(view.dueAt) || Boolean(view.withForum)
  if (!holders && dialogs.length === 0) return null
  return (
    <>
      {holders ? (
        <Section title={intl.formatMessage(mm.holders)}>
          {view.holders.length > 0 ? <p className="text-sm">{view.holders.map((h) => h.name).join(', ')}</p> : null}
          {/* A memo waiting for a committee's decision has no holder (ADR-0058): the committee holds it. */}
          {view.withForum ? (
            <p className="text-sm font-medium">{intl.formatMessage(pmv.withForum, { committee: view.withForum })}</p>
          ) : null}
          {view.dueAt ? (
            <p className="mt-1">
              <Badge tone={isOverdue(view.dueAt) ? 'danger' : 'neutral'}>{dueLabel(intl, view.dueAt)}</Badge>
            </p>
          ) : null}
          {view.myTask?.stepName ? (
            <p className="text-sm text-muted-foreground">
              {intl.formatMessage(mmv.step, { step: view.myTask.stepName })}
            </p>
          ) : null}
          {view.myTask?.role === 'OPINION' ? <Badge tone="neutral">{intl.formatMessage(mm.roleOpinion)}</Badge> : null}
          {view.myTask?.role === 'CLARIFY' ? <Badge tone="neutral">{intl.formatMessage(mm.roleClarify)}</Badge> : null}
          {view.myTask?.shared ? (
            <p role="status" className="mt-2 text-sm">
              {allowed.has('RELEASE')
                ? intl.formatMessage(mm.claimed)
                : view.myTask.claimedBy
                  ? intl.formatMessage(mmv.claimedBy, { name: view.myTask.claimedBy.name })
                  : intl.formatMessage(mm.shared)}
            </p>
          ) : null}
          {view.myTask?.waiting ? (
            <p role="status" className="mt-2 text-sm">
              {intl.formatMessage(mm.waitingForAnswer)}
            </p>
          ) : null}
        </Section>
      ) : null}
      {dialogs.length > 0 ? (
        <div
          role="toolbar"
          aria-label={intl.formatMessage(mm.actions)}
          className="fixed inset-x-0 bottom-0 z-10 flex flex-wrap justify-end gap-2 border-t bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:static md:justify-start md:border-0 md:bg-transparent md:p-0"
        >
          {dialogs.map((kind) => (
            <Button
              key={kind}
              size="lg"
              variant={PRIMARY.has(kind) ? 'default' : 'outline'}
              onClick={() => {
                onAction(kind)
              }}
            >
              {intl.formatMessage(actionButtons[kind])}
            </Button>
          ))}
        </div>
      ) : null}
    </>
  )
}

/**
 * Approvers as the page has shown them until T11's `RouteProgress` (and T18's draft section): the route editor while
 * the memo allows it, the entries otherwise, and "Who approves this?" before a submission.
 */
export function RouteCard({
  view,
  onSaved,
  onProblem,
  onPreview,
}: {
  view: MemoView
  onSaved: (saved: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
  onPreview: () => void
}) {
  const intl = useIntl()
  const allowed = new Set(view.allowedActions)
  if (!allowed.has('EDIT_ROUTE') && view.route.length === 0) return null
  return (
    <Section title={intl.formatMessage(mm.route)} lead={intl.formatMessage(mm.routeLead)}>
      {allowed.has('EDIT_ROUTE') ? (
        <RouteEditor key={view.version} memo={view} onSaved={onSaved} onProblem={onProblem} />
      ) : (
        <ol className="flex list-decimal flex-col gap-1 ps-5 text-sm">
          {view.route.map((entry) => (
            <li key={entry.ordinal}>{routeEntryLabel(intl, entry)}</li>
          ))}
        </ol>
      )}
      {allowed.has('SUBMIT') || allowed.has('RESUBMIT') ? (
        <div className="mt-3">
          <Button variant="outline" onClick={onPreview}>
            {intl.formatMessage(mm.doaPreview)}
          </Button>
        </div>
      ) : null}
    </Section>
  )
}
