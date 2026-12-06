import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { listWorkflowQueuesOptions, listWorkflowQueuesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { createWorkflowQueue, updateWorkflowQueue } from '@/api/generated/sdk.gen'
import type { QueueResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { AdminList, RowMenu } from '@/components/admin/AdminList'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import { formatFormError, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { memberValues } from '@/features/admin/lists/lists-messages'
import { MemberChips, MembersField, type Member } from '@/features/admin/lists/members'

const m = defineMessages({
  title: { id: 'workflows.queues.title', defaultMessage: 'Queues' },
  lead: {
    id: 'workflows.queues.lead',
    defaultMessage:
      'A workflow step can go to a queue: every member gets the task, one claims it, and the first decision completes it. Members are people, or whoever holds a position.',
  },
  caption: { id: 'workflows.queues.caption', defaultMessage: 'Workflow queues' },
  colName: { id: 'workflows.queues.col.name', defaultMessage: 'Name' },
  colKey: { id: 'workflows.queues.col.key', defaultMessage: 'Key' },
  colMembers: { id: 'workflows.queues.col.members', defaultMessage: 'Members' },
  colActions: { id: 'workflows.queues.col.actions', defaultMessage: 'Actions' },
  emptyTitle: { id: 'workflows.queues.empty', defaultMessage: 'No queues yet.' },
  emptyLead: {
    id: 'workflows.queues.empty.lead',
    defaultMessage:
      'A workflow step can send its task to a queue, where one member claims it. Make one for each team that shares work.',
  },
  noMatch: { id: 'workflows.queues.noMatch', defaultMessage: 'No queues match.' },
  add: { id: 'workflows.queues.add', defaultMessage: 'Add queue' },
  edit: { id: 'workflows.queues.edit', defaultMessage: 'Edit' },
  dialogLead: { id: 'workflows.queues.dialog.lead', defaultMessage: 'Every member gets the task; one claims it.' },
  key: { id: 'workflows.queues.key', defaultMessage: 'Key' },
  keyHint: {
    id: 'workflows.queues.key.hint',
    defaultMessage:
      'Definitions name the queue by its key: lower case letters, digits and dashes. It cannot change later.',
  },
  keyFixed: { id: 'workflows.queues.key.fixed', defaultMessage: 'It cannot change.' },
  name: { id: 'workflows.queues.name', defaultMessage: 'Name' },
  keyFormat: {
    id: 'workflows.queues.key.format',
    defaultMessage: 'Lower case letters, digits and dashes, starting with a letter.',
  },
  KEY_TAKEN: { id: 'workflows.queues.refused.keyTaken', defaultMessage: 'A queue with this key exists.' },
  failed: { id: 'workflows.queues.failed', defaultMessage: 'That did not work. Try again.' },
  conflict: { id: 'workflows.queues.conflict', defaultMessage: 'Someone changed this queue meanwhile. Open it again.' },
  cancel: { id: 'workflows.queues.cancel', defaultMessage: 'Cancel' },
  save: { id: 'workflows.queues.save', defaultMessage: 'Save' },
  done: { id: 'workflows.queues.done', defaultMessage: 'Saved.' },
})

const mv = defineMessages<{ editName: { name: string }; footer: { count: number } }>({
  editName: { id: 'workflows.queues.editName', defaultMessage: 'Edit {name}' },
  footer: {
    id: 'workflows.queues.footer',
    defaultMessage: '{count, plural, one {# queue} other {# queues}}. Workflow steps name a queue by its key.',
  },
})

const KEY = /^[a-z][a-z0-9-]{0,99}$/

/** A queue's members as the editor shows them; a position is Vacant only when holders are known (X8). */
function membersOf(queue: QueueResponse, directory: boolean): Member[] {
  return queue.members.flatMap((x): Member[] => {
    if (x.user) return [{ kind: 'person', id: x.user.id, name: x.user.name, title: x.jobTitle }]
    if (x.positionId) {
      return [
        {
          kind: 'position',
          id: x.positionId,
          name: x.positionTitle ?? x.positionId,
          holder: x.holder?.name,
          vacant: directory && !x.holder,
        },
      ]
    }
    return []
  })
}

/**
 * `/admin/workflow/queues` (redesign E07 T9, design §4.7; board `Queues`): queues and their members, for holders of
 * `workflow.queues.manage`. Each row has the name and how many members, the key, the first members as chips and a ⋯
 * menu. The dialog shows who holds each position now or "Vacant", and a person's job title, when the viewer may read
 * the directory (X8); Name and Key are checked each on its own field.
 */
export function QueuesPage() {
  const intl = useIntl()
  const access = useMyAccess()
  const directory = holds(access.data, PERMISSION.directoryRead)
  const list = useQuery(listWorkflowQueuesOptions())
  const [editing, setEditing] = useState<QueueResponse | 'new'>()
  const rows = list.data ?? []

  const columns: DataTableColumn<QueueResponse>[] = [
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
          <span className="text-xs font-normal text-muted-foreground">
            {intl.formatMessage(memberValues.count, { count: row.original.members.length })}
          </span>
        </span>
      ),
    },
    {
      id: 'key',
      phone: 'meta',
      header: intl.formatMessage(m.colKey),
      cell: ({ row }) => <code className="font-mono text-xs">{row.original.key}</code>,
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
    <section aria-labelledby="queues-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="queues-title">{intl.formatMessage(m.title)}</span>}
        description={intl.formatMessage(m.lead)}
        actions={rows.length > 0 ? addButton : undefined}
      />
      <AdminList
        caption={intl.formatMessage(m.caption)}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.key}
        state={list.isPending ? 'loading' : list.isError ? 'error' : 'ready'}
        error={{ error: list.error, onRetry: () => void list.refetch() }}
        note={rows.length > 0 ? intl.formatMessage(mv.footer, { count: rows.length }) : undefined}
        empty={{
          title: intl.formatMessage(m.emptyTitle),
          description: intl.formatMessage(m.emptyLead),
          action: addButton,
        }}
        noMatch={{ title: intl.formatMessage(m.noMatch) }}
      />
      {editing ? (
        <QueueDialog
          queue={editing === 'new' ? undefined : editing}
          directory={directory}
          onClose={() => {
            setEditing(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

function QueueDialog({
  queue,
  directory,
  onClose,
}: {
  queue?: QueueResponse | undefined
  directory: boolean
  onClose: () => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm({
    defaultValues: {
      name: queue?.name ?? '',
      key: queue?.key ?? '',
      members: queue ? membersOf(queue, directory) : ([] as Member[]),
    },
  })

  const save = async (value: { name: string; key: string; members: Member[] }) => {
    const body = {
      key: queue ? undefined : value.key,
      name: value.name.trim(),
      members: value.members.map((x) => (x.kind === 'person' ? { userId: x.id } : { positionId: x.id })),
    }
    if (queue) {
      await updateWorkflowQueue({
        path: { key: queue.key },
        headers: { 'If-Match': `"${String(queue.version)}"` },
        body,
        throwOnError: true,
      })
    } else {
      await createWorkflowQueue({ body, throwOnError: true })
    }
    await queryClient.invalidateQueries({ queryKey: listWorkflowQueuesQueryKey() })
  }

  const refusal = (problem: unknown): Refusal => {
    const p = isProblem(problem) ? problem : undefined
    if (p?.reason === 'KEY_TAKEN') return { fields: { key: intl.formatMessage(m.KEY_TAKEN) } }
    if (p?.status === 412 || p?.status === 409) return intl.formatMessage(m.conflict)
    if (p?.errors?.length) return { fields: Object.fromEntries(p.errors.map((e) => [e.field, e.message])) }
    return intl.formatMessage(m.failed)
  }

  return (
    <FormDialog
      form={form}
      size="list"
      title={queue ? intl.formatMessage(mv.editName, { name: queue.name }) : intl.formatMessage(m.add)}
      description={intl.formatMessage(m.dialogLead)}
      submitLabel={intl.formatMessage(m.save)}
      cancelLabel={intl.formatMessage(m.cancel)}
      saved={intl.formatMessage(m.done)}
      problemMessage={refusal}
      onSubmit={save}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(m.name)} required maxLength={200} autoComplete="off" />}
      </form.AppField>
      {queue ? (
        <div className="flex flex-col gap-0.5 text-sm">
          <span className="font-medium">{intl.formatMessage(m.key)}</span>
          <code className="font-mono">{queue.key}</code>
          <span className="text-xs text-muted-foreground">{intl.formatMessage(m.keyFixed)}</span>
        </div>
      ) : (
        <form.AppField
          name="key"
          validators={{
            onDynamic: ({ value }) => required({ value }) ?? (KEY.test(value) ? undefined : m.keyFormat),
          }}
        >
          {(field) => (
            <field.TextField
              label={intl.formatMessage(m.key)}
              hint={intl.formatMessage(m.keyHint)}
              required
              maxLength={100}
              autoComplete="off"
              dir="ltr"
            />
          )}
        </form.AppField>
      )}
      <form.AppField name="members">
        {(field) => (
          <MembersField
            members={field.state.value}
            onChange={(next) => {
              field.handleChange(next)
            }}
            error={formatFormError(intl, field.state.meta.errors[0])}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
