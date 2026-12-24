import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listDistributionListsOptions, listDistributionListsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { createDistributionList, deactivateDistributionList, replaceDistributionList } from '@/api/generated/sdk.gen'
import type { DistributionListView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { AdminList, RowMenu } from '@/components/admin/AdminList'
import { matchesFilter } from '@/components/admin/admin-list-utils'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import {
  all as both,
  atMost,
  formatFormError,
  formMessages,
  required,
  useAppForm,
  type Refusal,
} from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { listMessages as m, listValues as mv } from './lists-messages'
import { MemberChips, MembersField, type Member } from './members'

/** A list's members as the editor shows them; a position is Vacant only when holders are known (X8). */
function membersOf(list: DistributionListView, directory: boolean): Member[] {
  return list.members.map((x) =>
    x.kind === 'POSITION'
      ? { kind: 'position', id: x.id, name: x.name, holder: x.holder?.name, vacant: directory && !x.holder }
      : { kind: 'person', id: x.id, name: x.name, title: x.jobTitle },
  )
}

/**
 * `/admin/distribution-lists` (redesign E07 T6, design §4.4; board `DistributionLists`): the lists "Copy to" offers,
 * for holders of `memo.distribution.manage`. Each row has its name and how many positions and people, the first
 * members as chips and a ⋯ menu (Edit, Switch off). The dialog shows who holds each position now or "Vacant", and a
 * person's job title, when the viewer may read the directory; a name in use comes back under Name.
 */
export function DistributionListsPage() {
  const intl = useIntl()
  const access = useMyAccess()
  const directory = holds(access.data, PERMISSION.directoryRead)
  const lists = useQuery(listDistributionListsOptions())
  const [editing, setEditing] = useState<DistributionListView | 'new'>()
  const [switching, setSwitching] = useState<DistributionListView>()
  const all = lists.data ?? []
  const [words, setWords] = useState('')
  const rows = all.filter((list) => matchesFilter(words, list.name, ...list.members.map((x) => x.name)))

  const composition = (list: DistributionListView) => {
    const positions = list.members.filter((x) => x.kind === 'POSITION').length
    const people = list.members.length - positions
    const parts = [
      positions ? intl.formatMessage(mv.positions, { count: positions }) : '',
      people ? intl.formatMessage(mv.people, { count: people }) : '',
    ].filter(Boolean)
    return intl.formatList(parts, { type: 'unit', style: 'short' })
  }

  const columns: DataTableColumn<DistributionListView>[] = [
    {
      id: 'name',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(m.colName),
      cell: ({ row }) => (
        <span className="flex flex-col items-start gap-0.5">
          <button
            type="button"
            className="text-start font-medium underline-offset-4 hover:underline"
            onClick={() => {
              setEditing(row.original)
            }}
          >
            {row.original.name}
          </button>
          <span className="text-xs font-normal text-muted-foreground">{composition(row.original)}</span>
        </span>
      ),
    },
    {
      id: 'members',
      phone: 'meta',
      header: intl.formatMessage(m.colMembers),
      cell: ({ row }) => <MemberChips members={membersOf(row.original, directory)} />,
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(m.colActions)}</span>,
      cell: ({ row }) => (
        <RowMenu
          name={row.original.name}
          actions={[
            {
              label: intl.formatMessage(m.edit),
              onSelect: () => {
                setEditing(row.original)
              },
            },
            {
              label: intl.formatMessage(m.switchOff),
              hint: intl.formatMessage(m.switchOffHint),
              destructive: true,
              onSelect: () => {
                setSwitching(row.original)
              },
            },
          ]}
        />
      ),
    },
  ]

  const addButton = (
    <Button
      onClick={() => {
        setEditing('new')
      }}
    >
      <Plus aria-hidden="true" />
      {intl.formatMessage(m.add)}
    </Button>
  )

  return (
    <section aria-labelledby="lists-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="lists-title">{intl.formatMessage(m.title)}</span>}
        description={intl.formatMessage(m.lead)}
        actions={addButton}
      />
      <AdminList
        caption={intl.formatMessage(m.caption)}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        state={lists.isPending ? 'loading' : lists.isError ? 'error' : 'ready'}
        error={{ error: lists.error, onRetry: () => void lists.refetch() }}
        note={intl.formatMessage(m.footer)}
        results={rows.length}
        filter={{
          label: intl.formatMessage(m.search),
          placeholder: intl.formatMessage(m.searchPlaceholder),
          value: words,
          onValueChange: setWords,
        }}
        empty={{
          title: intl.formatMessage(m.emptyTitle),
          description: intl.formatMessage(m.emptyLead),
          action: addButton,
        }}
        noMatch={{ title: intl.formatMessage(m.noMatch) }}
      />
      {editing ? (
        <ListDialog
          list={editing === 'new' ? undefined : editing}
          directory={directory}
          onClose={() => {
            setEditing(undefined)
          }}
        />
      ) : null}
      {switching ? (
        <SwitchOffDialog
          list={switching}
          onClose={() => {
            setSwitching(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

function ListDialog({
  list,
  directory,
  onClose,
}: {
  list?: DistributionListView | undefined
  directory: boolean
  onClose: () => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm({
    defaultValues: { name: list?.name ?? '', members: list ? membersOf(list, directory) : ([] as Member[]) },
  })

  const refusal = (problem: unknown): Refusal => {
    const p = isProblem(problem) ? problem : undefined
    if (p?.reason === 'NAME_TAKEN') return { fields: { name: intl.formatMessage(formMessages.taken) } }
    if (p?.status === 412) return intl.formatMessage(m.conflict)
    if (p?.errors?.length) return { fields: Object.fromEntries(p.errors.map((e) => [e.field, e.message])) }
    return intl.formatMessage(m.failed)
  }

  return (
    <FormDialog
      form={form}
      size="list"
      title={list ? intl.formatMessage(mv.editName, { name: list.name }) : intl.formatMessage(m.add)}
      description={intl.formatMessage(m.dialogLead)}
      submitLabel={intl.formatMessage(m.save)}
      cancelLabel={intl.formatMessage(m.cancel)}
      saved={intl.formatMessage(m.saved)}
      problemMessage={refusal}
      onSubmit={async (value) => {
        const body = {
          name: value.name.trim(),
          members: value.members.map((x) => ({
            kind: x.kind === 'person' ? ('USER' as const) : ('POSITION' as const),
            id: x.id,
          })),
        }
        if (list) {
          await replaceDistributionList({
            path: { id: list.id },
            headers: { 'If-Match': `"${String(list.version)}"` },
            body,
            throwOnError: true,
          })
        } else {
          await createDistributionList({ body, throwOnError: true })
        }
        await queryClient.invalidateQueries({ queryKey: listDistributionListsQueryKey() })
      }}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: both(required, atMost(200)) }}>
        {(field) => <field.TextField label={intl.formatMessage(m.name)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField name="members" validators={{ onDynamic: required }}>
        {(field) => (
          <MembersField
            members={field.state.value}
            onChange={(next) => {
              field.handleChange(next)
            }}
            error={formatFormError(intl, field.state.meta.errors[0])}
            hint={intl.formatMessage(m.memberHint)}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Switch off, confirmed (Rules §9): says what happens and names the list; a refusal stays in the dialog. */
function SwitchOffDialog({ list, onClose }: { list: DistributionListView; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  return (
    <FormDialog
      title={intl.formatMessage(mv.switchOffTitle, { name: list.name })}
      description={intl.formatMessage(m.switchOffLead)}
      submitLabel={intl.formatMessage(m.switchOff)}
      cancelLabel={intl.formatMessage(m.cancel)}
      destructive
      saved={intl.formatMessage(m.switchedOff)}
      problemMessage={(problem) =>
        intl.formatMessage(isProblem(problem) && problem.status === 412 ? m.conflict : m.failed)
      }
      onSubmit={async () => {
        await deactivateDistributionList({
          path: { id: list.id },
          headers: { 'If-Match': `"${String(list.version)}"` },
          throwOnError: true,
        })
        await queryClient.invalidateQueries({ queryKey: listDistributionListsQueryKey() })
      }}
      onClose={onClose}
    />
  )
}
