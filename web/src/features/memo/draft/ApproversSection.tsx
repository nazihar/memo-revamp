import { CircleAlert, CircleHelp } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { DoaPreviewView, MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { doaShortfall } from '../doa-preview'
import { mm } from '../memo-messages'
import { type RouteDraft } from '../route-draft'
import { RouteEditor } from '../RouteEditor'
import { routeEntryLabel } from '../route-entry'
import { drm, drmv } from './draft-messages'
import { DraftSection } from './DraftSection'

/**
 * Approvers (design §10.1, the `Draft` board): the route editor on the kit (EDIT_ROUTE), with "Who approves this?" for
 * the initiator. When the DoA, as submitting checks it, ends with a position the route does not reach (X6), it says so
 * and offers "Add {position}", which adds the position to the route, still unsaved. A type whose workflow names every
 * step shows the planned steps instead.
 */
export function ApproversSection({
  view,
  route,
  doa,
  onSaved,
  onProblem,
  onPreview,
}: {
  view: MemoView
  route: RouteDraft
  /** The DoA preview of the saved route, when the reader may see it. */
  doa: DoaPreviewView | undefined
  onSaved: (memo: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
  /** Opens "Who approves this?"; absent for those who may not ask (anyone but the initiator). */
  onPreview: (() => void) | undefined
}) {
  const intl = useIntl()
  const editable = view.allowedActions.includes('EDIT_ROUTE')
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

  return (
    <DraftSection
      title={intl.formatMessage(mm.route)}
      lead={intl.formatMessage(editable ? drm.approversLead : drm.fixed)}
      action={
        onPreview ? (
          <Button variant="ghost" onClick={onPreview}>
            <CircleHelp aria-hidden="true" />
            {intl.formatMessage(mm.doaPreview)}
          </Button>
        ) : null
      }
    >
      {editable ? (
        <RouteEditor memo={view} draft={route} notice={notice} onSaved={onSaved} onProblem={onProblem} />
      ) : (
        <PlannedSteps view={view} />
      )}
    </DraftSection>
  )
}

/** The steps a fixed workflow plans (`progress`), or the route's entries when there is no plan yet. */
function PlannedSteps({ view }: { view: MemoView }) {
  const intl = useIntl()
  if (view.progress.length > 0) {
    return (
      <ol className="flex flex-col divide-y rounded-md border">
        {view.progress.map((step) => (
          <li key={step.ordinal} className="flex flex-col px-3 py-2">
            <span className="text-sm font-medium">{step.title}</span>
            {step.who.length > 0 ? (
              <span className="text-xs text-muted-foreground">{intl.formatList(step.who.map((p) => p.name))}</span>
            ) : null}
          </li>
        ))}
      </ol>
    )
  }
  if (view.route.length === 0) return null
  return (
    <ol className="flex list-decimal flex-col gap-1 ps-5 text-sm">
      {view.route.map((entry) => (
        <li key={entry.ordinal}>{routeEntryLabel(intl, entry)}</li>
      ))}
    </ol>
  )
}
