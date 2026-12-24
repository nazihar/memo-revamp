import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  listWorkflowDefinitionsOptions,
  listWorkflowDefinitionsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { createWorkflowDefinition } from '@/api/generated/sdk.gen'
import type { DefinitionSummary } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { AdminList, RowMenu, type RowAction } from '@/components/admin/AdminList'
import { matchesFilter } from '@/components/admin/admin-list-utils'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { all, atMost, formMessages, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { exportUrl } from './export-url'
import { stateLabels, wm, wmv } from './workflow-messages'
import { titleLink } from '@/components/ui/link-styles'

const KEY = /^[a-z][a-z0-9-]{0,99}$/

/** A new definition starts as the built-in shape: the author's route, then the end. */
const STARTER = {
  schemaVersion: 2,
  start: 'route',
  steps: [{ id: 'route', type: 'route', name: 'Approvers', next: 'end' }],
}

type Tab = 'all' | 'main' | 'sub' | 'open'

const inTab: Record<Tab, (d: DefinitionSummary) => boolean> = {
  all: () => true,
  main: (d) => !d.fragment,
  sub: (d) => d.fragment,
  open: (d) => Boolean(d.openVersion),
}

const TAB_LABEL = { all: wm.tabAll, main: wm.tabMain, sub: wm.tabSub, open: wm.tabOpen } as const

/** Downloads a file from our API through an anchor: a menu item cannot be a link. */
function download(url: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = ''
  a.click()
}

/**
 * `/admin/workflows` (redesign E07 T7, the Workflows board): the definitions on the admin list, with tabs All /
 * Workflows / Sub-workflows / Changes in progress, a filter by name or key in the browser, and each row's ⋯ menu
 * (Open, Export). "Import a file" is not here (design D10): Import is in the builder's draft bar.
 */
export function WorkflowDefinitionsPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const definitions = useQuery(listWorkflowDefinitionsOptions())
  const access = useMyAccess()
  const manage = holds(access.data, PERMISSION.workflowDefinitionsManage)
  const [creating, setCreating] = useState(false)
  const [tab, setTab] = useState<Tab>('all')
  const [filter, setFilter] = useState('')

  const all = definitions.data ?? []
  const rows = all.filter((d) => inTab[tab](d) && matchesFilter(filter, d.name, d.key))

  const actions = (d: DefinitionSummary): RowAction[] => {
    const exported = d.publishedVersion ?? d.openVersion?.number
    return [
      {
        label: intl.formatMessage(wm.open),
        onSelect: () => void navigate({ to: '/admin/workflows/$key', params: { key: d.key } }),
      },
      ...(exported != null
        ? [
            {
              label: intl.formatMessage(wm.export),
              onSelect: () => {
                download(exportUrl(d.key, exported))
              },
            },
          ]
        : []),
    ]
  }

  const openText = (d: DefinitionSummary) =>
    d.openVersion
      ? intl.formatMessage(wmv.versionState, {
          number: d.openVersion.number,
          state: intl.formatMessage(stateLabels[d.openVersion.state]),
        })
      : intl.formatMessage(wm.none)

  const columns: DataTableColumn<DefinitionSummary>[] = [
    {
      id: 'name',
      phone: 'title',
      header: intl.formatMessage(wm.colName),
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <Link to="/admin/workflows/$key" params={{ key: row.original.key }} className={titleLink}>
              {row.original.name}
            </Link>
            {row.original.builtIn ? <Badge tone="muted">{intl.formatMessage(wm.builtIn)}</Badge> : null}
            {row.original.fragment ? <Badge tone="muted">{intl.formatMessage(wm.fragment)}</Badge> : null}
          </span>
          {row.original.description ? (
            <span className="text-sm text-muted-foreground max-sm:hidden" dir="auto">
              {row.original.description}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'key',
      phone: 'hidden',
      header: intl.formatMessage(wm.colKey),
      cell: ({ row }) => (
        <code dir="ltr" className="text-sm">
          {row.original.key}
        </code>
      ),
    },
    {
      id: 'published',
      phoneLabel: true,
      header: intl.formatMessage(wm.colPublished),
      cell: ({ row }) =>
        row.original.publishedVersion ? (
          intl.formatMessage(wmv.version, { number: row.original.publishedVersion })
        ) : (
          <span className="text-muted-foreground">{intl.formatMessage(wm.none)}</span>
        ),
    },
    {
      id: 'open',
      phoneLabel: true,
      header: intl.formatMessage(wm.colOpen),
      cell: ({ row }) => {
        const open = row.original.openVersion
        return (
          <span
            className={
              open?.state === 'IN_REVIEW'
                ? 'font-medium text-status-warn-fg'
                : open
                  ? undefined
                  : 'text-muted-foreground'
            }
          >
            {openText(row.original)}
          </span>
        )
      },
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(wm.colActions)}</span>,
      cell: ({ row }) => <RowMenu name={row.original.name} actions={actions(row.original)} />,
    },
  ]

  const newButton = manage ? (
    <Button
      onClick={() => {
        setCreating(true)
      }}
    >
      <Plus aria-hidden="true" />
      {intl.formatMessage(wm.add)}
    </Button>
  ) : null

  return (
    <section aria-labelledby="workflows-title">
      <PageHeader
        title={<span id="workflows-title">{intl.formatMessage(wm.title)}</span>}
        description={intl.formatMessage(wm.lead)}
        actions={newButton}
      />
      <AdminList
        tabs={{
          label: intl.formatMessage(wm.tabs),
          value: tab,
          onValueChange: (value) => {
            setTab(value as Tab)
          },
          // Every tab with its count, from the whole list in the browser (owner feedback 2026-12-19).
          items: (['all', 'main', 'sub', 'open'] as const).map((value) => ({
            value,
            label: intl.formatMessage(TAB_LABEL[value]),
            count: definitions.data ? all.filter(inTab[value]).length : undefined,
          })),
        }}
        filter={{
          label: intl.formatMessage(wm.filter),
          placeholder: intl.formatMessage(wm.filterPlaceholder),
          value: filter,
          onValueChange: setFilter,
        }}
        empty={{
          title: intl.formatMessage(wm.emptyTitle),
          description: intl.formatMessage(wm.emptyLead),
          action: newButton,
        }}
        noMatch={{ title: intl.formatMessage(wm.noMatch), description: intl.formatMessage(wm.noMatchLead) }}
        caption={intl.formatMessage(wm.caption)}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.key}
        results={rows.length}
        note={intl.formatMessage(wm.footer)}
        state={definitions.isPending ? 'loading' : definitions.isError ? 'error' : 'ready'}
        error={{ error: definitions.error, onRetry: () => void definitions.refetch() }}
      />
      {creating ? (
        <CreateDialog
          onClose={() => {
            setCreating(false)
          }}
        />
      ) : null}
    </section>
  )
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: { key: '', name: '', description: '', fragment: false } })

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(wm.createTitle)}
      description={intl.formatMessage(wm.createLead)}
      submitLabel={intl.formatMessage(wm.create)}
      cancelLabel={intl.formatMessage(wm.cancel)}
      problemMessage={(problem) =>
        isProblem(problem) && problem.reason === 'KEY_TAKEN'
          ? { fields: { key: intl.formatMessage(formMessages.taken) } }
          : intl.formatMessage(wm.failed)
      }
      onSubmit={async (value) => {
        const key = value.key.trim()
        await createWorkflowDefinition({
          body: {
            key,
            name: value.name.trim(),
            description: value.description.trim() || undefined,
            fragment: value.fragment,
            body: STARTER,
          },
          throwOnError: true,
        })
        await queryClient.invalidateQueries({ queryKey: listWorkflowDefinitionsQueryKey() })
        await navigate({ to: '/admin/workflows/$key', params: { key } })
      }}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: all(required, atMost(200)) }}>
        {(field) => <field.TextField label={intl.formatMessage(wm.name)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField
        name="key"
        validators={{
          onDynamic: all(required, atMost(100), ({ value }) =>
            KEY.test(String(value).trim()) ? undefined : wm.keyFormat,
          ),
        }}
      >
        {(field) => (
          <field.TextField
            label={intl.formatMessage(wm.key)}
            hint={intl.formatMessage(wm.keyHint)}
            required
            dir="ltr"
            autoComplete="off"
          />
        )}
      </form.AppField>
      <form.AppField name="description" validators={{ onDynamic: atMost(2000) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(wm.description)} optional rows={3} />}
      </form.AppField>
      <form.AppField name="fragment">
        {(field) => <field.CheckboxField label={intl.formatMessage(wm.fragmentField)} />}
      </form.AppField>
    </FormDialog>
  )
}
