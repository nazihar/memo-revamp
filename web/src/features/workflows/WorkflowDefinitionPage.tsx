import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Download, FlaskConical, Redo2, Undo2, Upload, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getWorkflowDefinitionOptions,
  getWorkflowDefinitionQueryKey,
  getWorkflowDefinitionVersionOptions,
  getWorkflowDefinitionVersionQueryKey,
  listWorkflowDefinitionsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  approveWorkflowDefinition,
  newWorkflowDefinitionDraft,
  replaceWorkflowDefinitionDraft,
  retireWorkflowDefinition,
  sendBackWorkflowDefinition,
  submitWorkflowDefinition,
  validateWorkflowDefinition,
} from '@/api/generated/sdk.gen'
import type {
  DefinitionSummary,
  FieldProblem,
  SimulationResponse,
  VersionResponse,
  VersionSummary,
} from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM, type Problem } from '@/api/http'
import { VersionedEditor, type VersionedHeader } from '@/components/admin/VersionedEditor'
import { useEditorTabsLook } from '@/components/admin/admin-list-utils'
import { RecordHeader } from '@/components/page/RecordHeader'
import { ErrorState, LoadingState, pageStateFor } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { FormDialog } from '@/components/ui/form-dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/toast-context'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { useSession } from '@/features/auth/session'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { bm, bmv } from './builder/builder-messages'
import { ChangesView } from './builder/ChangesView'
import { checkDefinition, checkedFieldLabel } from './builder/checks'
import { useConditionNames } from './builder/condition-words'
import { asDefinition } from './builder/definition'
import { DefinitionDiagram } from './builder/DefinitionDiagram'
import { stepName } from './builder/describe'
import { diff } from './builder/diff'
import type { Command } from './builder/edit'
import { SimulationPanel } from './builder/SimulationPanel'
import { StepAside } from './builder/StepAside'
import { StepsView } from './builder/StepsView'
import { useBuilder, useLiveValidation } from './builder/useBuilder'
import { DefinitionMigration } from './DefinitionMigration'
import { exportUrl } from './export-url'
import { wm, wmv } from './workflow-messages'
import { Count } from '@/components/ui/count'

type View = 'diagram' | 'steps' | 'json' | 'changes'

/**
 * X9 (E07 T2): how many memos run on a version. Read through this shape until T2's contract is merged; the field is
 * optional there too.
 */
type Counted = VersionSummary & { running?: number | null }

/** The JSON text of a body, as the JSON view shows it and as the page compares it to find unsaved changes. */
function print(body: unknown): string {
  return JSON.stringify(body, null, 2)
}

/**
 * `/admin/workflows/$key` (redesign E07 T7, the WorkflowBuilder board): one definition on the versioned-editor shell.
 * The shell has the version picker, the state's line, the bar by state and the review dialogs; the page adds the
 * running memos (X9) to the notes, the view tabs (Diagram, Steps, JSON, Changes), the check line, the side panel (the
 * selected step, or Simulate), the problems list and, on the published version, the memos on older versions. A
 * concurrent save keeps the local work (`conflict="keep"`) with Reload and Copy; a built-in workflow is read-only.
 */
export function WorkflowDefinitionPage({ definitionKey, version }: { definitionKey: string; version?: number }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const definition = useQuery(getWorkflowDefinitionOptions({ path: { key: definitionKey } }))
  const access = useMyAccess()
  const manage = holds(access.data, PERMISSION.workflowDefinitionsManage)
  const approve = holds(access.data, PERMISSION.workflowDefinitionsApprove)

  if (definition.isPending) return <LoadingState />
  if (definition.isError) {
    return pageStateFor(definition.error, {
      onRetry: () => void definition.refetch(),
      missing: {
        title: intl.formatMessage(wm.notFound),
        actions: <Button render={<Link to="/admin/workflows" />}>{intl.formatMessage(wm.goToWorkflows)}</Button>,
      },
    })
  }
  const { definition: summary, versions } = definition.data
  const shown = version ?? summary.openVersion?.number ?? summary.publishedVersion ?? versions[0]?.number
  const show = (number: number) => void navigate({ to: '.', search: { version: number } })

  const header: VersionedHeader = {
    titleId: 'workflow-title',
    title: summary.name,
    facts: [summary.description],
  }

  return (
    <section aria-labelledby="workflow-title" className="flex flex-col gap-4">
      {shown ? (
        <VersionPanel
          key={shown}
          summary={summary}
          versions={versions}
          number={shown}
          manage={manage}
          approve={approve}
          onSelect={show}
          header={header}
        />
      ) : (
        <RecordHeader {...header} />
      )}
    </section>
  )
}

async function invalidate(queryClient: ReturnType<typeof useQueryClient>, key: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: getWorkflowDefinitionQueryKey({ path: { key } }) }),
    queryClient.invalidateQueries({ queryKey: listWorkflowDefinitionsQueryKey() }),
  ])
}

interface PanelProps {
  summary: DefinitionSummary
  versions: VersionSummary[]
  manage: boolean
  approve: boolean
  onSelect: (number: number) => void
  header: VersionedHeader
}

/** Loads the version shown; Reload after a conflict draws it again from the server, dropping the local work. */
function VersionPanel({ number, ...props }: PanelProps & { number: number }) {
  const path = { key: props.summary.key, number: String(number) }
  const version = useQuery(getWorkflowDefinitionVersionOptions({ path }))
  const [drawn, setDrawn] = useState(0)
  if (version.isPending || version.isError) {
    return (
      <>
        <RecordHeader {...props.header} />
        {version.isError ? (
          <ErrorState error={version.error} onRetry={() => void version.refetch()} />
        ) : (
          <LoadingState rows={6} />
        )}
      </>
    )
  }
  return (
    <VersionEditor
      key={drawn}
      {...props}
      data={version.data}
      onReload={async () => {
        await version.refetch()
        setDrawn((n) => n + 1)
      }}
    />
  )
}

/** The JSON could not be read: refused before anything is sent, in the bar's words. */
function invalidJson(): Error & Problem {
  return Object.assign(new Error('Invalid JSON'), { status: 400, reason: 'INVALID_JSON' })
}

function VersionEditor({
  summary,
  versions,
  manage,
  approve,
  onSelect,
  header,
  data,
  onReload,
}: PanelProps & { data: VersionResponse; onReload: () => Promise<void> }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const phone = usePhone()
  const look = useEditorTabsLook()
  const me = useSession().data?.user?.id
  const file = useRef<HTMLInputElement>(null)
  const definitionKey = summary.key
  const state = data.version.state
  const number = data.version.number
  const path = { key: definitionKey, number: String(number) }

  // The saved version the edits started from: its revision goes in If-Match, so a save over someone else's fails.
  const latest = print(data.body)
  const [base, setBase] = useState({ revision: data.revision, original: latest })
  const builder = useBuilder(base.original)
  const { text, setText } = builder
  const dirty = text !== base.original
  if (data.revision !== base.revision && !dirty) {
    // Moved on with nothing unsaved here (submitted, sent back, saved elsewhere): follow it.
    setBase({ revision: data.revision, original: latest })
    if (latest !== base.original) builder.reset(latest)
  }
  const drawable = builder.body

  const editable = manage && state === 'DRAFT' && !summary.builtIn
  const [problems, setProblems] = useState<FieldProblem[]>(data.problems)
  const [checked, setChecked] = useState(false)
  const [jsonError, setJsonError] = useState<string>()
  const [retiring, setRetiring] = useState(false)

  // The review compares with the published version, or else the one before (design E06 §6).
  const published = summary.publishedVersion ?? undefined
  const compareWith =
    published !== undefined && published !== number
      ? published
      : versions
          .map((v) => v.number)
          .filter((n) => n < number)
          .sort((a, b) => b - a)[0]
  // Steps added or changed are badged while a version is open (the board); the Changes view compares any two.
  const open = state === 'DRAFT' || state === 'IN_REVIEW'
  const before = useQuery({
    ...getWorkflowDefinitionVersionOptions({ path: { key: definitionKey, number: String(compareWith ?? 0) } }),
    enabled: open && compareWith !== undefined,
  })
  const marks = useMemo(() => {
    const old = before.data ? asDefinition(before.data.body) : undefined
    if (!open || !old || !drawable) return undefined
    const steps = diff(old, drawable).steps
    return {
      count: steps.length,
      map: new Map(
        steps.filter((s) => s.kind !== 'removed').map((s) => [s.id, s.kind as 'added' | 'changed'] as const),
      ),
    }
  }, [before.data, drawable, open])

  const [view, setView] = useState<View>(
    approve && state === 'IN_REVIEW' && compareWith !== undefined ? 'changes' : phone ? 'steps' : 'diagram',
  )
  const [panel, setPanel] = useState<'step' | 'sim'>('step')
  const [simulating, setSimulating] = useState(false)
  const [selected, setSelected] = useState<string>()
  const [removing, setRemoving] = useState<{ id: string; n: number }>()

  const { checking, due } = useLiveValidation({
    path,
    text,
    original: base.original,
    enabled: editable,
    onProblems: setProblems,
  })
  // Structural changes are announced in the status line (design E06 §7); typing in a field is not.
  const [announcement, setAnnouncement] = useState<string>()
  const announce = (command: Command) => {
    if (command.kind === 'add') {
      setAnnouncement(intl.formatMessage(bmv.announceAdded, { name: stepName(command.step) }))
    } else if (command.kind === 'remove') {
      const step = drawable?.steps.find((s) => s.id === command.id)
      setAnnouncement(intl.formatMessage(bmv.announceRemoved, { name: step ? stepName(step) : command.id }))
    } else if (command.kind === 'connect') {
      setAnnouncement(intl.formatMessage(bm.announceConnected))
    }
  }
  const onCommand = editable
    ? (command: Command) => {
        announce(command)
        builder.edit(command)
      }
    : undefined
  const [picked, setPicked] = useState<Record<string, string>>({})
  const conditionNames = useConditionNames()
  // The last simulation, kept only while the body it ran on is unchanged.
  const [simulated, setSimulated] = useState<{ text: string; result: SimulationResponse }>()
  const simulation = simulated?.text === text ? simulated.result : undefined
  const reached = simulation ? new Set(simulation.steps.map((s) => s.stepId)) : undefined
  const labels = { ...conditionNames.labels, ...data.labels, ...picked }
  const onLabel = (id: string, label: string) => {
    setPicked((current) => (current[id] === label ? current : { ...current, [id]: label }))
  }

  /** The JSON as an object; otherwise the JSON view opens with the error under its field, and the bar says it too. */
  const parsed = (): Record<string, unknown> => {
    try {
      const value = JSON.parse(text) as unknown
      if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
    } catch {
      // said below
    }
    setJsonError(intl.formatMessage(wm.bodyInvalidJson))
    setView('json')
    throw invalidJson()
  }

  const changed = () => invalidate(queryClient, definitionKey)
  const ifMatch = { 'If-Match': `"${String(base.revision)}"` }

  const save = async () => {
    const body = parsed()
    const next = (await replaceWorkflowDefinitionDraft({ path, headers: ifMatch, body: { body }, throwOnError: true }))
      .data
    const saved = print(next.body)
    setBase({ revision: next.revision, original: saved })
    builder.reset(saved)
    setProblems(next.problems)
    queryClient.setQueryData(getWorkflowDefinitionVersionQueryKey({ path }), next)
  }

  const submit = async () => {
    try {
      const next = (await submitWorkflowDefinition({ path, headers: ifMatch, throwOnError: true })).data
      queryClient.setQueryData(getWorkflowDefinitionVersionQueryKey({ path }), next)
    } catch (error) {
      // Refused for its problems: they are listed, and the bar says to fix them first.
      if (isProblem(error) && error.reason === 'DEFINITION_INVALID') {
        setProblems((error.errors ?? []).map((e) => ({ field: e.field, code: e.code ?? '', message: e.message })))
      }
      throw error
    }
  }

  const check = () => {
    let body: Record<string, unknown>
    try {
      body = parsed()
    } catch {
      return
    }
    void validateWorkflowDefinition({ path, body: { body }, throwOnError: true })
      .then((result) => {
        setProblems(result.data.problems)
        setChecked(true)
      })
      .catch(() => {
        toast.show(intl.formatMessage(wm.failed), 'error')
      })
  }

  const importFile = async (chosen: File | undefined) => {
    if (!chosen) return
    setText(await chosen.text())
    setJsonError(undefined)
  }

  const status = [
    announcement,
    checking
      ? intl.formatMessage(bm.checking)
      : dirty || checked
        ? intl.formatMessage(bmv.checked, { count: problems.length })
        : undefined,
  ]
    .filter(Boolean)
    .join(' ')
  // "Checking…" keeps the line's box (E10 T1): without it the line lost 18 px while each check ran, and everything
  // under it jumped up and back half a second after an edit, under a click on "Add" or in an open list.
  const tone = checking ? 'checking' : dirty || checked ? (problems.length > 0 ? 'problems' : 'clear') : undefined

  const running = (versions as Counted[]).find((v) => v.number === number)?.running
  const runningNote =
    running != null && (running > 0 || state === 'PUBLISHED') ? (
      <p className="text-sm text-muted-foreground">{intl.formatMessage(wmv.running, { count: running })}</p>
    ) : null

  const cannotDraw = <p className="text-sm">{intl.formatMessage(bm.notReadable)}</p>
  const selectedStep = drawable?.steps.find((s) => s.id === selected)
  const simulationPanel = drawable ? (
    <SimulationPanel
      definitionKey={definitionKey}
      number={number}
      body={drawable}
      labels={labels}
      result={simulation}
      embedded
      onResult={(result) => {
        setSimulated(result ? { text, result } : undefined)
      }}
    />
  ) : (
    cannotDraw
  )
  // Desktop: the side panel beside the views (the selected step with the diagram, or Simulate). Phones: a sheet.
  const aside =
    !phone && (panel === 'sim' || view === 'diagram') ? (
      <section aria-labelledby="builder-panel-title" className="flex flex-col gap-3 self-start rounded-lg border p-4">
        <div className="flex items-start gap-2">
          <h2 id="builder-panel-title" className="min-w-0 flex-1 text-base font-semibold" dir="auto">
            {panel === 'sim'
              ? intl.formatMessage(bm.simulate)
              : selectedStep
                ? stepName(selectedStep)
                : intl.formatMessage(bm.selected)}
          </h2>
          {panel === 'sim' || selectedStep ? (
            <Button
              variant="ghost"
              size="icon"
              className="-me-2 -mt-1"
              aria-label={intl.formatMessage(bm.closePanel)}
              onClick={() => {
                if (panel === 'sim') setPanel('step')
                else setSelected(undefined)
              }}
            >
              <X aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        {panel === 'sim' ? (
          simulationPanel
        ) : drawable ? (
          <StepAside
            body={drawable}
            step={selected}
            problems={problems}
            labels={labels}
            onLabel={onLabel}
            onCommand={onCommand}
            removing={removing?.id === selected ? removing?.n : 0}
          />
        ) : null}
      </section>
    ) : null

  return (
    <VersionedEditor
      header={header}
      versions={versions}
      version={data.version}
      onSelect={onSelect}
      canManage={manage}
      canApprove={approve}
      me={me}
      locked={summary.builtIn ? intl.formatMessage(wm.locked) : undefined}
      notes={runningNote}
      dirty={editable && dirty}
      onSave={save}
      check={editable ? () => checkDefinition(intl, drawable) : undefined}
      fieldLabel={(field) => checkedFieldLabel(intl, drawable, field)}
      onSubmit={submit}
      onApprove={(remark) => approveWorkflowDefinition({ path, body: { remark }, throwOnError: true })}
      onSendBack={(remark) => sendBackWorkflowDefinition({ path, body: { remark }, throwOnError: true })}
      onNewDraft={async () => {
        const created = await newWorkflowDefinitionDraft({ path: { key: definitionKey }, body: {}, throwOnError: true })
        await changed()
        onSelect(created.data.version.number)
      }}
      onChanged={async () => {
        await Promise.all([
          changed(),
          queryClient.invalidateQueries({ queryKey: getWorkflowDefinitionVersionQueryKey({ path }) }),
        ])
      }}
      conflict="keep"
      conflictActions={
        <>
          <Button variant="outline" onClick={() => void onReload()}>
            {intl.formatMessage(bm.reload)}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(text).then(() => {
                toast.show(intl.formatMessage(bm.copied), 'success')
              })
            }}
          >
            {intl.formatMessage(bm.copy)}
          </Button>
        </>
      }
      reasons={{
        INVALID_JSON: intl.formatMessage(wm.bodyInvalidJson),
        DEFINITION_INVALID: intl.formatMessage(wm.invalid),
        IN_USE: intl.formatMessage(wm.inUse),
      }}
      approveLead={intl.formatMessage(wm.approveLead)}
      draftActions={
        <>
          <Button variant="outline" onClick={check}>
            {intl.formatMessage(wm.validate)}
          </Button>
          <Button variant="outline" onClick={() => file.current?.click()}>
            <Upload aria-hidden="true" />
            {intl.formatMessage(wm.import)}
          </Button>
        </>
      }
      publishedActions={
        <>
          <Button variant="outline" render={<a href={exportUrl(definitionKey, number)} download />}>
            <Download aria-hidden="true" />
            {intl.formatMessage(wm.export)}
          </Button>
          {approve && !summary.builtIn ? (
            <Button
              variant="outline"
              onClick={() => {
                setRetiring(true)
              }}
            >
              {intl.formatMessage(wm.retire)}
            </Button>
          ) : null}
        </>
      }
    >
      <Tabs
        value={view}
        onValueChange={(v) => {
          setView(v as View)
        }}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <TabsList look={look} aria-label={intl.formatMessage(bm.views)}>
            <TabsTrigger value="diagram">{intl.formatMessage(bm.viewDiagram)}</TabsTrigger>
            <TabsTrigger value="steps">{intl.formatMessage(bm.viewSteps)}</TabsTrigger>
            <TabsTrigger value="json">{intl.formatMessage(bm.viewJson)}</TabsTrigger>
            {compareWith !== undefined ? (
              <TabsTrigger value="changes">
                {intl.formatMessage(bm.viewChanges)}
                {marks && marks.count > 0 ? (
                  <>
                    {' '}
                    <Count>{intl.formatNumber(marks.count)}</Count>
                  </>
                ) : null}
              </TabsTrigger>
            ) : null}
          </TabsList>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {editable ? (
              <div role="toolbar" aria-label={intl.formatMessage(bm.editTools)} className="flex gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={intl.formatMessage(bm.undo)}
                  title={intl.formatMessage(bm.undo)}
                  disabled={!builder.canUndo}
                  onClick={() => {
                    builder.undo()
                    setAnnouncement(intl.formatMessage(bm.announceUndone))
                  }}
                >
                  <Undo2 aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={intl.formatMessage(bm.redo)}
                  title={intl.formatMessage(bm.redo)}
                  disabled={!builder.canRedo}
                  onClick={() => {
                    builder.redo()
                    setAnnouncement(intl.formatMessage(bm.announceRedone))
                  }}
                >
                  <Redo2 aria-hidden="true" />
                </Button>
              </div>
            ) : null}
            <Button
              variant={panel === 'sim' && !phone ? 'default' : 'outline'}
              aria-pressed={phone ? undefined : panel === 'sim'}
              onClick={() => {
                if (phone) setSimulating(true)
                else setPanel(panel === 'sim' ? 'step' : 'sim')
              }}
            >
              <FlaskConical aria-hidden="true" />
              {intl.formatMessage(bm.simulate)}
            </Button>
          </div>
        </div>
        <p
          role="status"
          aria-busy={due}
          data-tone={tone}
          className={cn(
            'text-sm empty:sr-only',
            tone && 'rounded-md border px-3 py-2',
            tone === 'problems' && 'border-status-danger-border bg-status-danger-bg text-status-danger-fg',
            tone === 'clear' && 'border-status-ok-border bg-status-ok-bg text-status-ok-fg',
            (!tone || tone === 'checking') && 'text-muted-foreground',
          )}
        >
          {status}
        </p>
        <div className={cn('grid gap-4', aside && 'lg:grid-cols-[minmax(0,1fr)_22rem]')}>
          <div className="min-w-0">
            {compareWith !== undefined ? (
              <TabsContent value="changes">
                {drawable ? (
                  <ChangesView
                    definitionKey={definitionKey}
                    number={number}
                    body={drawable}
                    labels={labels}
                    versions={versions.map((v) => v.number)}
                    compareWith={compareWith}
                  />
                ) : (
                  cannotDraw
                )}
              </TabsContent>
            ) : null}
            <TabsContent value="diagram">
              {phone ? (
                <p className="text-sm text-muted-foreground">{intl.formatMessage(bm.diagramPhone)}</p>
              ) : drawable ? (
                <DefinitionDiagram
                  body={drawable}
                  labels={labels}
                  problems={problems}
                  selected={selected}
                  onSelect={(id) => {
                    setSelected(id)
                    setRemoving(undefined)
                    if (id !== undefined) setPanel('step')
                  }}
                  {...(onCommand
                    ? {
                        onRemove: (id: string) => {
                          setRemoving((r) => ({ id, n: (r?.n ?? 0) + 1 }))
                        },
                      }
                    : {})}
                  {...(reached ? { reached } : {})}
                  {...(marks ? { changes: marks.map } : {})}
                />
              ) : (
                cannotDraw
              )}
            </TabsContent>
            <TabsContent value="steps">
              {drawable ? (
                <StepsView
                  body={drawable}
                  labels={labels}
                  problems={problems}
                  onCommand={onCommand}
                  onLabel={onLabel}
                  {...(reached ? { reached } : {})}
                  {...(marks ? { changes: marks.map } : {})}
                />
              ) : (
                cannotDraw
              )}
            </TabsContent>
            <TabsContent value="json">
              <Field label={intl.formatMessage(wm.body)} hint={intl.formatMessage(wm.bodyHint)} error={jsonError}>
                {(p) => (
                  <Textarea
                    {...p}
                    dir="ltr"
                    rows={18}
                    spellCheck={false}
                    readOnly={!editable}
                    className="font-mono text-xs"
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value)
                      setJsonError(undefined)
                    }}
                  />
                )}
              </Field>
            </TabsContent>
          </div>
          {aside}
        </div>
      </Tabs>
      {editable ? (
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void importFile(e.target.files?.[0])}
        />
      ) : null}
      <section aria-labelledby="problems-title">
        <h2 id="problems-title" className="mb-1 text-base font-semibold">
          {intl.formatMessage(wm.problems)}
        </h2>
        {problems.length === 0 ? (
          <p className="text-sm text-muted-foreground">{intl.formatMessage(wm.noProblems)}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {problems.map((problem) => (
              <li key={`${problem.field}:${problem.code}:${problem.message}`} className="flex flex-wrap gap-2">
                <code dir="ltr" className="text-xs">
                  {pointer(problem.field)}
                </code>
                <span>{problem.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {approve && state === 'PUBLISHED' && number === published && !summary.fragment ? (
        <DefinitionMigration definitionKey={definitionKey} />
      ) : null}
      {phone && simulating ? (
        <Dialog open onOpenChange={setSimulating} title={intl.formatMessage(bm.simulate)} side="end">
          {simulationPanel}
        </Dialog>
      ) : null}
      {retiring ? (
        <RetireDialog
          definitionKey={definitionKey}
          number={number}
          onClose={() => {
            setRetiring(false)
          }}
          onDone={async () => {
            setRetiring(false)
            toast.show(intl.formatMessage(wm.done))
            await Promise.all([
              changed(),
              queryClient.invalidateQueries({ queryKey: getWorkflowDefinitionVersionQueryKey({ path }) }),
            ])
          }}
        />
      ) : null}
    </VersionedEditor>
  )
}

/** Retire: no remark (the API takes none), through step-up; a refusal stays in the dialog (Rules §6). */
function RetireDialog({
  definitionKey,
  number,
  onClose,
  onDone,
}: {
  definitionKey: string
  number: number
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const intl = useIntl()
  const withStepUp = useWithStepUp()
  return (
    <FormDialog
      title={intl.formatMessage(wm.retireTitle)}
      description={intl.formatMessage(wm.retireLead)}
      submitLabel={intl.formatMessage(wm.retire)}
      cancelLabel={intl.formatMessage(wm.cancel)}
      destructive
      onSubmit={async () => {
        try {
          await withStepUp(() =>
            retireWorkflowDefinition({ path: { key: definitionKey, number: String(number) }, throwOnError: true }),
          )
        } catch (error) {
          // A cancelled step-up does nothing; the dialog stays open.
          if (problemType(error) === PROBLEM.stepUpRequired) return undefined
          const reason = isProblem(error) ? error.reason : undefined
          return intl.formatMessage(reason === 'IN_USE' ? wm.inUse : wm.failed)
        }
        await onDone()
        return undefined
      }}
      onClose={onClose}
    />
  )
}

/** A problem's JSON pointer as shown; the empty pointer is the whole definition. */
function pointer(field: string | undefined): string {
  return field && field.length > 0 ? field : ROOT
}

const ROOT = '/'
