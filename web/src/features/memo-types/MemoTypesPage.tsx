import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listAllMemoTypesOptions, listAllMemoTypesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { createMemoType } from '@/api/generated/sdk.gen'
import type { MemoType } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { AdminList, RowMenu } from '@/components/admin/AdminList'
import { matchesFilter } from '@/components/admin/admin-list-utils'
import { adminKitValues as akv } from '@/components/admin/admin-kit-messages'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { all, atMost, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Input } from '@/components/ui/input'
import { versionStateLabel } from '@/components/admin/version-model'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { newIdempotencyKey } from '@/lib/idempotency'
import { tm, tmv } from './messages'
import { SwitchOffDialog, SwitchRefusal } from './SwitchOffDialog'
import { useSwitchOn } from './switching'

type Tab = 'all' | 'on' | 'off'

/**
 * `/admin/memo-types` (design E01 §10 flow A1; redesign E07 T5, design §4.3): every type with its code, published
 * version, open draft or review, and whether it is in use, on the admin list: All / In use / Switched off with counts,
 * a filter by name or code (in the browser: the list is short), and a ⋯ menu per row (Open; Switch off, confirmed, or
 * Switch on). A new type starts as a draft; a second administrator publishes it.
 */
export function MemoTypesPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const types = useQuery(listAllMemoTypesOptions())
  const access = useMyAccess()
  const manage = holds(access.data, PERMISSION.memoTypesManage)
  const [adding, setAdding] = useState(false)
  const [switchingOff, setSwitchingOff] = useState<MemoType>()
  const [tab, setTab] = useState<Tab>('all')
  const [filter, setFilter] = useState('')
  const { switchOn, refusal } = useSwitchOn()

  const all = types.data ?? []
  const rows = all.filter(
    (t) => (tab === 'all' || (tab === 'on') === t.active) && matchesFilter(filter, t.name, t.code),
  )

  const changes = (type: MemoType) => {
    const pending = type.pending
    if (!pending) return <span className="text-muted-foreground">{intl.formatMessage(tm.noChanges)}</span>
    if (pending.state === 'IN_REVIEW' && pending.submittedBy) {
      return (
        <span className="font-medium text-status-warn-fg">
          {intl.formatMessage(tmv.pendingBy, { number: pending.number, name: pending.submittedBy.name })}
        </span>
      )
    }
    return intl.formatMessage(tmv.pending, {
      number: pending.number,
      state: versionStateLabel(intl, pending.state),
    })
  }

  const columns: DataTableColumn<MemoType>[] = [
    {
      id: 'name',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(tm.colName),
      cell: ({ row }) => (
        <Link
          to="/admin/memo-types/$typeId"
          params={{ typeId: row.original.id }}
          className="font-medium underline-offset-4 hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: 'code',
      phone: 'meta',
      header: intl.formatMessage(tm.colCode),
      cell: ({ row }) => <code className="font-mono">{row.original.code}</code>,
    },
    {
      id: 'published',
      phone: 'meta',
      header: intl.formatMessage(tm.colPublished),
      cell: ({ row }) =>
        row.original.publishedVersion ? (
          intl.formatMessage(akv.versionNumber, { number: row.original.publishedVersion })
        ) : (
          <span className="text-muted-foreground">{intl.formatMessage(tm.notPublished)}</span>
        ),
    },
    {
      id: 'changes',
      phone: 'meta',
      header: intl.formatMessage(tm.colChanges),
      cell: ({ row }) => changes(row.original),
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(tm.colStatus),
      cell: ({ row }) => (
        <Badge tone={row.original.active ? 'ok' : 'neutral'}>
          {intl.formatMessage(row.original.active ? tm.active : tm.inactive)}
        </Badge>
      ),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(tm.colActions)}</span>,
      cell: ({ row }) => {
        const type = row.original
        return (
          <RowMenu
            name={type.name}
            actions={[
              {
                label: intl.formatMessage(tm.open),
                onSelect: () => {
                  void navigate({ to: '/admin/memo-types/$typeId', params: { typeId: type.id } })
                },
              },
              ...(manage
                ? [
                    type.active
                      ? {
                          label: intl.formatMessage(tm.switchOff),
                          destructive: true,
                          onSelect: () => {
                            setSwitchingOff(type)
                          },
                        }
                      : {
                          label: intl.formatMessage(tm.switchOn),
                          onSelect: () => {
                            void switchOn(type)
                          },
                        },
                  ]
                : []),
            ]}
          />
        )
      },
    },
  ]

  const newType = manage ? (
    <Button
      onClick={() => {
        setAdding(true)
      }}
    >
      <Plus aria-hidden="true" />
      {intl.formatMessage(tm.add)}
    </Button>
  ) : undefined

  return (
    <section aria-labelledby="memo-types-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="memo-types-title">{intl.formatMessage(tm.title)}</span>}
        description={intl.formatMessage(tm.lead)}
        actions={newType}
      />
      <SwitchRefusal text={refusal} />
      <AdminList
        caption={intl.formatMessage(tm.caption)}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        state={types.isPending ? 'loading' : types.isError ? 'error' : 'ready'}
        error={{ error: types.error, onRetry: () => void types.refetch() }}
        results={rows.length}
        note={intl.formatMessage(tm.listNote)}
        tabs={{
          label: intl.formatMessage(tm.show),
          value: tab,
          onValueChange: (value) => {
            setTab(value as Tab)
          },
          items: [
            { value: 'all', label: intl.formatMessage(tm.tabAll), count: all.length },
            { value: 'on', label: intl.formatMessage(tm.active), count: all.filter((t) => t.active).length },
            { value: 'off', label: intl.formatMessage(tm.inactive), count: all.filter((t) => !t.active).length },
          ],
        }}
        filter={{
          label: intl.formatMessage(tm.filter),
          placeholder: intl.formatMessage(tm.filterPlaceholder),
          value: filter,
          onValueChange: setFilter,
        }}
        narrowed={all.length > 0}
        empty={{
          title: intl.formatMessage(tm.emptyTitle),
          description: intl.formatMessage(tm.emptyDescription),
          action: newType,
        }}
        noMatch={{ title: intl.formatMessage(tm.noMatch), description: intl.formatMessage(tm.noMatchHint) }}
      />
      {adding ? (
        <NewTypeDialog
          onClose={() => {
            setAdding(false)
          }}
        />
      ) : null}
      {switchingOff ? (
        <SwitchOffDialog
          type={switchingOff}
          onClose={() => {
            setSwitchingOff(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

function NewTypeDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [key] = useState(() => newIdempotencyKey())
  const form = useAppForm({ defaultValues: { name: '', code: '' } })

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(tm.add)}
      description={intl.formatMessage(tm.addLead)}
      submitLabel={intl.formatMessage(tm.create)}
      cancelLabel={intl.formatMessage(tm.cancel)}
      problemMessage={(problem) => {
        const found = isProblem(problem) ? problem.errors : undefined
        return found?.length
          ? { fields: Object.fromEntries(found.map((e) => [e.field, e.message])) }
          : intl.formatMessage(tm.failed)
      }}
      onSubmit={async (value) => {
        const created = await createMemoType({
          headers: { 'Idempotency-Key': key },
          body: { name: value.name.trim(), code: value.code.trim() },
          throwOnError: true,
        })
        await queryClient.invalidateQueries({ queryKey: listAllMemoTypesQueryKey() })
        await navigate({ to: '/admin/memo-types/$typeId', params: { typeId: created.data.id }, search: { version: 1 } })
      }}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: all(required, atMost(200)) }}>
        {(field) => <field.TextField label={intl.formatMessage(tm.name)} required />}
      </form.AppField>
      <form.AppField
        name="code"
        validators={{
          onDynamic: ({ value }) =>
            required({ value }) ?? (/^[A-Z0-9][A-Z0-9-]{0,9}$/.test(value) ? undefined : tm.codeFormat),
        }}
      >
        {(field) => (
          <field.CustomField label={intl.formatMessage(tm.code)} hint={intl.formatMessage(tm.codeHint)} required>
            {(p) => (
              <Input
                {...p}
                name={field.name}
                className="w-40 uppercase"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  field.handleChange(e.target.value.toUpperCase())
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
    </FormDialog>
  )
}
