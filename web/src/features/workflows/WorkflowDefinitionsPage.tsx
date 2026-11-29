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
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { stateLabels, wm, wmv } from './workflow-messages'

const KEY = /^[a-z][a-z0-9-]{0,99}$/

/** A new definition starts as the built-in shape: the author's route, then the end. */
const STARTER = {
  schemaVersion: 2,
  start: 'route',
  steps: [{ id: 'route', type: 'route', name: 'Approvers', next: 'end' }],
}

/** `/admin/workflows` (design E03 §12): the definitions, which version is published and which one is being worked on. */
export function WorkflowDefinitionsPage() {
  const intl = useIntl()
  const definitions = useQuery(listWorkflowDefinitionsOptions())
  const access = useMyAccess()
  const [creating, setCreating] = useState(false)

  const columns: DataTableColumn<DefinitionSummary>[] = [
    {
      id: 'name',
      phone: 'title',
      header: intl.formatMessage(wm.colName),
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          <Link to="/admin/workflows/$key" params={{ key: row.original.key }} className="font-medium underline">
            {row.original.name}
          </Link>
          {row.original.builtIn ? <Badge tone="neutral">{intl.formatMessage(wm.builtIn)}</Badge> : null}
          {row.original.fragment ? <Badge tone="neutral">{intl.formatMessage(wm.fragment)}</Badge> : null}
        </span>
      ),
    },
    { id: 'key', header: intl.formatMessage(wm.colKey), cell: ({ row }) => <code>{row.original.key}</code> },
    {
      id: 'published',
      header: intl.formatMessage(wm.colPublished),
      cell: ({ row }) =>
        row.original.publishedVersion
          ? intl.formatMessage(wmv.version, { number: row.original.publishedVersion })
          : intl.formatMessage(wm.none),
    },
    {
      id: 'open',
      header: intl.formatMessage(wm.colOpen),
      cell: ({ row }) => {
        const open = row.original.openVersion
        return open
          ? `${intl.formatMessage(wmv.version, { number: open.number })} · ${intl.formatMessage(stateLabels[open.state])}`
          : intl.formatMessage(wm.none)
      },
    },
  ]

  return (
    <section aria-labelledby="workflows-title">
      <PageHeader
        title={<span id="workflows-title">{intl.formatMessage(wm.title)}</span>}
        description={intl.formatMessage(wm.lead)}
        actions={
          holds(access.data, PERMISSION.workflowDefinitionsManage) ? (
            <Button
              onClick={() => {
                setCreating(true)
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(wm.add)}
            </Button>
          ) : null
        }
      />
      <DataTable
        caption={intl.formatMessage(wm.caption)}
        columns={columns}
        rows={definitions.data ?? []}
        getRowId={(row) => row.key}
        state={definitions.isPending ? 'loading' : definitions.isError ? 'error' : 'ready'}
        error={{ onRetry: () => void definitions.refetch() }}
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
      submitLabel={intl.formatMessage(wm.create)}
      cancelLabel={intl.formatMessage(wm.cancel)}
      problemMessage={(problem) =>
        isProblem(problem) && problem.reason === 'KEY_TAKEN'
          ? { fields: { key: intl.formatMessage(wm.keyTaken) } }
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
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(wm.name)} required maxLength={200} autoComplete="off" />}
      </form.AppField>
      <form.AppField
        name="key"
        validators={{
          onDynamic: ({ value }) =>
            required({ value }) ?? (KEY.test(value.trim()) ? undefined : intl.formatMessage(wm.keyHint)),
        }}
      >
        {(field) => (
          <field.TextField
            label={intl.formatMessage(wm.key)}
            hint={intl.formatMessage(wm.keyHint)}
            required
            dir="ltr"
            maxLength={100}
            autoComplete="off"
          />
        )}
      </form.AppField>
      <form.AppField name="description">
        {(field) => <field.TextareaField label={intl.formatMessage(wm.description)} rows={3} maxLength={2000} />}
      </form.AppField>
      <form.AppField name="fragment">
        {(field) => <field.CheckboxField label={intl.formatMessage(wm.fragmentField)} />}
      </form.AppField>
    </FormDialog>
  )
}
