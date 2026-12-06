import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getImportBatchOptions,
  getImportBatchQueryKey,
  listImportBatchesInfiniteQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { abandonImport } from '@/api/generated/sdk.gen'
import type { ImportBatchView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { ReadOnlyNote, ReadOnlyProvider } from '@/components/admin/read-only'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'
import { cn } from '@/lib/utils'
import { answerText } from './codes'
import { BUSY, stateLabels, stateTone } from './format'
import { BatchSettingsDialog } from './ImportsPage'
import { DryRunStep } from './DryRunStep'
import { ImportStep } from './ImportStep'
import { MappingsStep } from './MappingsStep'
import { MetadataStep } from './MetadataStep'
import { im, imv } from './messages'
import { OriginalsStep } from './OriginalsStep'
import { ReasonDialog } from './ReasonDialog'
import { ReportStep } from './ReportStep'
import { STEPS, type StepId } from './batch-params'
import { defaultStep, stepDone, stepLabels } from './steps'

/**
 * `/admin/imports/$batchId` (ux-review L3 to N3, redesign E07 T11): the batch's name, source code and state, its
 * settings and Abandon, and the step pills from the metadata to the report. The step is in the address (`?step=`), so
 * a link or reload opens it. The page polls while a job works. A closed or abandoned batch is read-only, with its note.
 */
export function BatchPage({ batchId, step }: { batchId: string; step?: StepId }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const key = getImportBatchQueryKey({ path: { id: batchId } })
  const batch = useQuery({
    ...getImportBatchOptions({ path: { id: batchId } }),
    refetchInterval: (query) => (query.state.data && BUSY.has(query.state.data.state) ? 3000 : false),
  })
  const [editing, setEditing] = useState(false)
  const [abandoning, setAbandoning] = useState(false)

  if (batch.isPending) return <LoadingState />
  if (batch.isError) {
    return pageStateFor(batch.error, {
      onRetry: () => void batch.refetch(),
      missing: {
        title: intl.formatMessage(im.notFound),
        actions: <Button render={<Link to="/admin/imports" />}>{intl.formatMessage(im.goToImports)}</Button>,
      },
    })
  }
  const view = batch.data
  const allowed = new Set(view.allowedActions)
  const current = step ?? defaultStep(view)

  const changed = (next: ImportBatchView) => {
    queryClient.setQueryData(key, next)
    void queryClient.invalidateQueries({ queryKey: listImportBatchesInfiniteQueryKey({ query: { limit: 50 } }) })
  }
  /** A refusal in words, for a dialog's "Not done". */
  const refusal = (error: unknown): string => {
    const problem: Problem | undefined = isProblem(error) ? error : undefined
    const code = problem?.errors?.[0]?.code ?? problem?.reason
    if (problem?.status === 412) return intl.formatMessage(im.conflict)
    return code ? answerText(intl, code) : intl.formatMessage(im.failed)
  }
  /** Shows a refusal in words; a stale or moved batch is reloaded. */
  const refused = (error: unknown) => {
    toast.show(refusal(error), 'error')
    void batch.refetch()
  }

  const ended = view.state === 'ABANDONED' || view.state === 'CLOSED'
  const endedNote =
    view.closeReason && view.closedAt
      ? intl.formatMessage(view.state === 'ABANDONED' ? imv.abandonedReason : imv.closedReason, {
          date: intl.formatDate(view.closedAt, { dateStyle: 'medium' }),
          reason: view.closeReason,
        })
      : null
  const state = intl.formatMessage(stateLabels[view.state])

  return (
    <section aria-labelledby="batch-title">
      <PageHeader
        title={<span id="batch-title">{view.name}</span>}
        status={
          <>
            <code dir="ltr" className="font-mono text-xs text-foreground/80">
              {view.sourceCode}
            </code>
            <Badge tone={stateTone[view.state]}>
              {/* "State: Open" for screen readers (and the journeys); the badge shows the state alone. */}
              <span data-testid="batch-state" className="sr-only">
                {intl.formatMessage(imv.stateLabel, { state })}
              </span>
              <span aria-hidden="true">{state}</span>
            </Badge>
          </>
        }
        description={view.timeZone}
        actions={
          <>
            {allowed.has('EDIT') ? (
              <Button
                variant="outline"
                onClick={() => {
                  setEditing(true)
                }}
              >
                {intl.formatMessage(im.editSettings)}
              </Button>
            ) : null}
            {allowed.has('ABANDON') ? (
              <Button
                variant="outline"
                className="text-status-danger-fg hover:text-status-danger-fg"
                onClick={() => {
                  setAbandoning(true)
                }}
              >
                {intl.formatMessage(im.abandon)}
              </Button>
            ) : null}
          </>
        }
      />
      <nav aria-label={intl.formatMessage(im.steps)} className="mb-5">
        {/* Step pills (the boards): one line that scrolls sideways on phones rather than wrapping. `relative`: the pills'
            "(done)" words are `sr-only`, placed absolutely; without it they sit past the scroller's end and widen the page
            (180 px at 390 px, E10 T2). */}
        <ol data-testid="batch-steps" className="relative flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          {STEPS.map((id, i) => {
            const done = stepDone(view, id)
            const on = id === current
            const label = intl.formatMessage(stepLabels[id])
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold tabular-nums',
                    on
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : done
                        ? 'border border-status-ok-border bg-status-ok-bg text-status-ok-fg'
                        : 'bg-muted text-muted-foreground',
                  )}
                >
                  {done && !on ? <Check className="size-3.5" /> : intl.formatNumber(i + 1)}
                </span>
                {done ? (
                  <>
                    <span aria-hidden="true">{label}</span>
                    <span className="sr-only">{intl.formatMessage(imv.stepDone, { step: label })}</span>
                  </>
                ) : (
                  <span>{label}</span>
                )}
              </>
            )
            const pill =
              'inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border ps-1.5 pe-3 text-[0.8125rem] font-medium touch:h-11'
            return (
              <li key={id} className="shrink-0">
                {on ? (
                  // The step shown is not a link to itself; aria-current says where the reader is (design E06 §16).
                  <span
                    aria-current="step"
                    data-testid={`step-${id}`}
                    className={cn(pill, 'border-primary bg-primary text-primary-foreground')}
                  >
                    {content}
                  </span>
                ) : (
                  <Link
                    to="/admin/imports/$batchId"
                    params={{ batchId }}
                    search={{ step: id }}
                    data-testid={`step-${id}`}
                    className={cn(
                      pill,
                      'bg-background hover:bg-hover',
                      done ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {content}
                  </Link>
                )}
              </li>
            )
          })}
        </ol>
      </nav>
      {view.state === 'OPEN' && view.dryRunAt ? (
        <p role="note" className="mb-4 rounded-md bg-status-warn-bg p-3 text-sm text-status-warn-fg">
          {intl.formatMessage(im.stale)}
        </p>
      ) : null}
      {ended ? (
        <ReadOnlyNote className="mb-4 rounded-md bg-muted p-3 text-foreground">
          {[endedNote, intl.formatMessage(im.readOnly)].filter(Boolean).join(' ')}
        </ReadOnlyNote>
      ) : null}
      <ReadOnlyProvider editable={!ended}>
        <div>
          {current === 'metadata' ? <MetadataStep batch={view} onChanged={() => void batch.refetch()} /> : null}
          {current === 'originals' ? <OriginalsStep batch={view} onChanged={() => void batch.refetch()} /> : null}
          {current === 'mappings' ? <MappingsStep batch={view} onChanged={() => void batch.refetch()} /> : null}
          {current === 'dryRun' ? <DryRunStep batch={view} onChanged={changed} onRefused={refused} /> : null}
          {current === 'import' ? <ImportStep batch={view} onChanged={changed} onRefused={refused} /> : null}
          {current === 'report' ? <ReportStep batch={view} onChanged={changed} onRefused={refused} /> : null}
        </div>
      </ReadOnlyProvider>
      {editing ? (
        <BatchSettingsDialog
          batch={view}
          onClose={() => {
            setEditing(false)
          }}
          onSaved={(saved) => {
            setEditing(false)
            changed(saved)
            toast.show(`${intl.formatMessage(im.saved)} ${intl.formatMessage(im.rerun)}`, 'success')
          }}
        />
      ) : null}
      {abandoning ? (
        <ReasonDialog
          title={intl.formatMessage(im.abandonTitle)}
          text={intl.formatMessage(im.abandonText)}
          confirm={intl.formatMessage(im.abandon)}
          required={false}
          onClose={() => {
            setAbandoning(false)
          }}
          onConfirm={async (reason) => {
            try {
              const next = await abandonImport({
                path: { id: batchId },
                body: { reason: reason || null },
                throwOnError: true,
              })
              setAbandoning(false)
              changed(next.data)
              toast.show(intl.formatMessage(im.abandoned), 'success')
            } catch (error) {
              // The refusal stays in the dialog (Rules §6), with the reason kept; a stale batch is reloaded.
              void batch.refetch()
              return refusal(error)
            }
            return undefined
          }}
        />
      ) : null}
    </section>
  )
}
