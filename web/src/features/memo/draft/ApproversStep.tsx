import { ChevronRight, CircleAlert, CircleHelp } from 'lucide-react'
import { forwardRef, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { DoaPreviewView, MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { doaShortfall } from '../doa-preview'
import { mm } from '../memo-messages'
import { type RouteDraft } from '../route-draft'
import { RouteEditor } from '../RouteEditor'
import { routeEntryLabel } from '../route-entry'
import { drm, drmv } from './draft-messages'
import { DraftStep } from './DraftStep'
import type { ReadinessLine } from './readiness'

/**
 * The draft's approvers step (the `Draft` board, 2026-12-13). A type whose workflow names every step shows the chain,
 * read only. Otherwise (EDIT_ROUTE) closed it sums the route up ("4 approvers, delegation of authority met") with Edit;
 * open, the route editor. When the DoA ends with a position the route does not reach (X6), it says so and offers "Add
 * {position}". "Who approves this?" is the initiator's.
 */
export const ApproversStep = forwardRef<
  HTMLElement,
  {
    n: number
    view: MemoView
    line: ReadinessLine
    route: RouteDraft
    doa: DoaPreviewView | undefined
    open: boolean
    /** What Submit for approval found wrong here. */
    problems: readonly string[]
    onToggle: () => void
    onSaved: (memo: MemoView) => void
    onProblem: (problem: Problem | undefined) => void
    onPreview: (() => void) | undefined
  }
>(function ApproversStep({ n, view, line, route, doa, open, problems, onToggle, onSaved, onProblem, onPreview }, ref) {
  const intl = useIntl()
  const editable = view.allowedActions.includes('EDIT_ROUTE')
  const editing = editable && open
  const gap = editable ? doaShortfall(doa, route.entries) : null

  let notice: ReactNode = null
  if (gap) {
    const position = gap.member.title
    notice = (
      <Alert role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <CircleAlert aria-hidden="true" />
        <span className="min-w-0 flex-[1_1_16rem]">
          {intl.formatMessage(drmv.doaMissing, { rule: gap.rule, position })}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            route.add({ kind: 'position', id: gap.member.id, title: position, holder: gap.member.holder?.name ?? null })
          }}
        >
          {intl.formatMessage(drmv.addPosition, { position })}
        </Button>
      </Alert>
    )
  }

  const summary = !editable
    ? line.done
      ? intl.formatMessage(drmv.approversFixedLead, { type: view.type.name })
      : line.text
    : editing
      ? intl.formatMessage(drm.approversNeeded)
      : line.text

  return (
    <DraftStep
      ref={ref}
      name="approvers"
      n={n}
      problems={problems}
      title={intl.formatMessage(mm.route)}
      done={line.done}
      open={editing}
      warn={!editing && !line.done}
      summary={summary}
      action={
        <>
          {onPreview ? (
            <Button variant="outline" onClick={onPreview}>
              <CircleHelp aria-hidden="true" />
              {intl.formatMessage(mm.doaPreview)}
            </Button>
          ) : null}
          {editable && !editing ? (
            <Button variant="outline" aria-expanded={false} onClick={onToggle}>
              {intl.formatMessage(drm.stepEdit)}
            </Button>
          ) : null}
        </>
      }
    >
      {editing ? (
        <div className="sm:ps-10">
          <RouteEditor memo={view} draft={route} notice={notice} onSaved={onSaved} onProblem={onProblem} />
        </div>
      ) : !editable ? (
        <Chain view={view} />
      ) : null}
    </DraftStep>
  )
})

/**
 * The steps a fixed workflow plans (`progress`), in a row with arrows, or the route's entries without a plan. A step
 * nobody could take today (a vacant position, rules not in force) says so, in the warning colour: the memo would wait
 * there.
 */
function Chain({ view }: { view: MemoView }) {
  const intl = useIntl()
  const steps =
    view.progress.length > 0
      ? view.progress.map((s) => ({
          key: String(s.ordinal),
          // A shared step says how many of them decide (the `Draft` board: "Credit risk analysts · any one").
          title:
            s.who.length > 1 && s.mode ? intl.formatMessage(drmv.chainMode, { title: s.title, mode: s.mode }) : s.title,
          sub:
            s.who.length > 0
              ? intl.formatList(s.who.map((p) => p.name))
              : s.forum
                ? s.forum.name
                : intl.formatMessage(drm.nobodyToday),
          warn: s.who.length === 0 && !s.forum,
        }))
      : view.route.map((e) => ({
          key: String(e.ordinal),
          title: routeEntryLabel(intl, e),
          sub: undefined,
          warn: false,
        }))
  if (steps.length === 0) return null
  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2 sm:ps-10">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className="flex flex-col rounded-md border bg-background px-2.5 py-1.5">
            <span className="text-sm font-medium">{s.title}</span>
            {s.sub ? (
              <span className={cn('text-xs', s.warn ? 'font-medium text-status-warn-fg' : 'text-muted-foreground')}>
                {s.sub}
              </span>
            ) : null}
          </span>
          {i < steps.length - 1 ? (
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
          ) : null}
        </li>
      ))}
    </ol>
  )
}
