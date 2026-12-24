import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useMemo, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  getDoaVersionOptions,
  getDoaVersionQueryKey,
  listDoaVersionsOptions,
  listDoaVersionsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  approveDoaVersion,
  createDoaDraft,
  replaceDoaDraft,
  sendBackDoaVersion,
  submitDoaVersion,
} from '@/api/generated/sdk.gen'
import type { DoaRule, DoaVersionResponse } from '@/api/generated/types.gen'
import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { useEditable } from '@/components/admin/read-only-context'
import { useVersionProblems } from '@/components/admin/version-problems'
import { VersionedEditor, type VersionedHeader } from '@/components/admin/VersionedEditor'
import { openVersionOf } from '@/components/admin/version-model'
import { RecordHeader } from '@/components/page/RecordHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Field } from '@/components/ui/field'
import { useToast } from '@/components/ui/toast-context'
import { useMyAccess } from '@/features/access/access'
import { useSession } from '@/features/auth/session'
import { formatIsoDay } from '@/lib/day'
import { orgToday } from '@/lib/org-today'
import { usePhone } from '@/lib/use-media-query'
import { DoaSimulator } from './doa/DoaSimulator'
import { checkDoaRules, doaFieldLabel, inForceOf } from './doa/doa-versions'
import { DoaVersionsTable } from './doa/DoaVersionsTable'
import { dm, dmv } from './doa-messages'
import { DoaRulesEditor, type DoaHolders } from './DoaRulesEditor'

const MANAGE = 'workflow.doa.manage'
const APPROVE = 'workflow.doa.approve'
const DIRECTORY_READ = 'directory.read'

/**
 * `/admin/workflow/doa` (design E04 §3, §5, ux-review flow 5; redesign E07 T8, design §4.6, the Doa boards): the
 * versions (a table on desktop, the shell's picker on phones), the version shown on the admin kit's versioned-editor
 * shell (its bar by state, review dialogs, refusals and conflicts), its date and rules with who holds each position
 * (E07-b), and beside them "Who approves this?" with who acts for a holder who is away (X6). The version shown is in
 * the address (`?version=`).
 */
export function DoaPage({ version }: { version?: number }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const phone = usePhone()
  const list = useQuery(listDoaVersionsOptions())
  const access = useMyAccess()
  const may = (permission: string) => access.data?.permissions.some((p) => p.key === permission) ?? false
  const [starting, setStarting] = useState(false)

  const title: VersionedHeader = {
    titleId: 'doa-title',
    title: intl.formatMessage(dm.title),
    facts: [intl.formatMessage(dm.lead)],
  }
  const header = <RecordHeader {...title} />
  if (list.isPending) {
    return (
      <section aria-labelledby="doa-title" className="flex flex-col gap-4">
        {header}
        <LoadingState />
      </section>
    )
  }
  if (list.isError) {
    return (
      <section aria-labelledby="doa-title" className="flex flex-col gap-4">
        {header}
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      </section>
    )
  }

  const versions = list.data
  const inForce = inForceOf(versions)
  const known = version !== undefined && versions.some((v) => v.number === version) ? version : undefined
  const shown = known ?? openVersionOf(versions) ?? inForce ?? versions[0]?.number
  const show = (number: number) => void navigate({ to: '.', search: { version: number } })

  const start = async () => {
    setStarting(true)
    try {
      const created = await createDoaDraft({ body: {}, throwOnError: true })
      await queryClient.invalidateQueries({ queryKey: listDoaVersionsQueryKey() })
      show(created.data.number)
    } catch {
      toast.show(intl.formatMessage(dm.failed), 'error')
    } finally {
      setStarting(false)
    }
  }

  return (
    <section aria-labelledby="doa-title" className="flex flex-col gap-4">
      {shown === undefined ? (
        <>
          {header}
          <EmptyState
            title={intl.formatMessage(dm.emptyTitle)}
            description={intl.formatMessage(dm.emptyLead)}
            action={
              may(MANAGE) ? (
                <Button disabled={starting} onClick={() => void start()}>
                  {intl.formatMessage(dm.startDraft)}
                </Button>
              ) : undefined
            }
          />
        </>
      ) : (
        <VersionPanel
          key={shown}
          number={shown}
          versions={versions}
          inForce={inForce}
          canManage={may(MANAGE)}
          canApprove={may(APPROVE)}
          readsDirectory={may(DIRECTORY_READ)}
          header={title}
          table={
            phone ? undefined : <DoaVersionsTable versions={versions} shown={shown} inForce={inForce} onOpen={show} />
          }
          onSelect={show}
        />
      )}
    </section>
  )
}

interface PanelProps {
  number: number
  versions: DoaVersionResponse[]
  inForce: number | undefined
  canManage: boolean
  canApprove: boolean
  readsDirectory: boolean
  header: VersionedHeader
  /** The versions as a table (desktop); the header's picker without it. */
  table: ReactNode
  onSelect: (number: number) => void
}

function VersionPanel(props: PanelProps) {
  const path = { path: { number: String(props.number) } }
  const version = useQuery(getDoaVersionOptions(path))
  if (version.isPending || version.isError) {
    return (
      <>
        <RecordHeader {...props.header} />
        {props.table}
        {version.isError ? (
          <ErrorState error={version.error} onRetry={() => void version.refetch()} />
        ) : (
          <LoadingState />
        )}
      </>
    )
  }
  return <VersionEditor {...props} data={version.data} />
}

function VersionEditor({
  number,
  versions,
  inForce,
  canManage,
  canApprove,
  readsDirectory,
  header,
  table,
  onSelect,
  data,
}: PanelProps & { data: DoaVersionResponse }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const me = useSession().data?.user?.id
  const path = { path: { number: String(number) } }
  const [rules, setRules] = useState<DoaRule[]>()
  const [effective, setEffective] = useState<string>()
  const dirty = rules !== undefined || effective !== undefined
  const current = rules ?? data.rules ?? []
  const effectiveFrom = effective ?? data.effectiveFrom ?? ''
  const ifMatch = { 'If-Match': `"${String(data.revision)}"` }

  const holders = useMemo<DoaHolders>(
    () => ({ byPosition: data.holders, saved: new Set(Object.keys(data.positions)), known: readsDirectory }),
    [data.holders, data.positions, readsDirectory],
  )

  const changed = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getDoaVersionQueryKey(path) }),
      queryClient.invalidateQueries({ queryKey: listDoaVersionsQueryKey() }),
    ])

  const day = (iso: string) => formatIsoDay(intl.locale, iso)
  const force = (() => {
    if (data.state !== 'PUBLISHED' && data.state !== 'RETIRED') return undefined
    if (!data.effectiveFrom) return undefined
    const line =
      data.state === 'RETIRED'
        ? dmv.wasInForce
        : number === inForce
          ? dmv.inForceSince
          : data.effectiveFrom > orgToday()
            ? dmv.takesEffect
            : dmv.wasInForce
    return intl.formatMessage(line, { date: day(data.effectiveFrom) })
  })()

  const approveLead = data.effectiveFrom
    ? inForce !== undefined && inForce !== number
      ? intl.formatMessage(dmv.approveLead, { date: day(data.effectiveFrom), number: inForce })
      : intl.formatMessage(dmv.approveLeadFirst, { date: day(data.effectiveFrom) })
    : undefined

  return (
    <VersionedEditor
      versions={versions}
      version={data}
      onSelect={onSelect}
      canManage={canManage}
      canApprove={canApprove}
      me={me}
      header={{
        ...header,
        facts: [...(header.facts ?? []), table ? intl.formatMessage(dmv.version, { number }) : undefined, force],
      }}
      picker={!table}
      above={table}
      {...(number === inForce ? { stateSuffix: intl.formatMessage(dm.inForceSuffix) } : {})}
      dirty={dirty}
      check={data.state === 'DRAFT' && canManage ? () => checkDoaRules(intl, current) : undefined}
      onSave={() =>
        replaceDoaDraft({
          ...path,
          headers: ifMatch,
          body: { effectiveFrom: effectiveFrom || undefined, rules: current },
          throwOnError: true,
        })
      }
      onSubmit={() => submitDoaVersion({ ...path, headers: ifMatch, throwOnError: true })}
      onApprove={(remark) => approveDoaVersion({ ...path, body: { remark }, throwOnError: true })}
      onSendBack={(remark) => sendBackDoaVersion({ ...path, body: { remark }, throwOnError: true })}
      onNewDraft={async () => {
        const created = await createDoaDraft({ body: {}, throwOnError: true })
        await changed()
        onSelect(created.data.number)
      }}
      onChanged={changed}
      onReset={() => {
        setRules(undefined)
        setEffective(undefined)
      }}
      reasons={{ EFFECTIVE_DATE_TAKEN: intl.formatMessage(dm.EFFECTIVE_DATE_TAKEN) }}
      fieldLabel={(field) => doaFieldLabel(intl, field)}
      {...(approveLead ? { approveLead } : {})}
    >
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <section
          aria-labelledby="doa-rules-title"
          className="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 max-sm:border-x-0 max-sm:px-0"
        >
          <ReadOnlyFieldset>
            <EffectiveDate value={effectiveFrom} onChange={setEffective} />
          </ReadOnlyFieldset>
          <div className="flex flex-col gap-1">
            <h2 id="doa-rules-title" className="text-base font-semibold">
              {intl.formatMessage(dm.rules)}
            </h2>
            <p className="text-sm text-muted-foreground">{intl.formatMessage(dm.rulesLead)}</p>
          </div>
          <ReadOnlyFieldset>
            <DoaRulesEditor
              rules={current}
              positions={data.positions}
              holders={holders}
              {...(data.state === 'DRAFT' && canManage ? { onChange: setRules } : {})}
            />
          </ReadOnlyFieldset>
        </section>
        <DoaSimulator versions={versions} />
      </div>
    </VersionedEditor>
  )
}

/** The date the version takes effect: changed only in an editable draft; the server's problem under it. */
function EffectiveDate({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const intl = useIntl()
  const editable = useEditable()
  const problem = useVersionProblems().effectiveFrom
  return (
    <Field
      label={intl.formatMessage(dm.effectiveFrom)}
      hint={editable ? intl.formatMessage(dm.effectiveHint) : undefined}
      error={problem}
      className="max-w-52"
    >
      {(p) => <DatePicker {...p} value={value} disabled={!editable} onChange={onChange} />}
    </Field>
  )
}
