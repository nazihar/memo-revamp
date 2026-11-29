import { useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { listWorkflowQueuesOptions, listWorkflowQueuesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { createWorkflowQueue, updateWorkflowQueue } from '@/api/generated/sdk.gen'
import type { QueueResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import { required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Field } from '@/components/ui/field'
import { RadioField } from '@/features/admin/RadioField'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'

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
  empty: { id: 'workflows.queues.empty', defaultMessage: 'No queues yet.' },
  add: { id: 'workflows.queues.add', defaultMessage: 'Add queue' },
  edit: { id: 'workflows.queues.edit', defaultMessage: 'Edit' },
  key: { id: 'workflows.queues.key', defaultMessage: 'Key' },
  keyHint: {
    id: 'workflows.queues.key.hint',
    defaultMessage:
      'Definitions name the queue by its key: lower case letters, digits and dashes. It cannot change later.',
  },
  name: { id: 'workflows.queues.name', defaultMessage: 'Name' },
  memberKind: { id: 'workflows.queues.memberKind', defaultMessage: 'Add a' },
  person: { id: 'workflows.queues.person', defaultMessage: 'Person' },
  position: { id: 'workflows.queues.position', defaultMessage: 'Position' },
  member: { id: 'workflows.queues.member', defaultMessage: 'Member' },
  addMember: { id: 'workflows.queues.addMember', defaultMessage: 'Add member' },
  noMembers: { id: 'workflows.queues.noMembers', defaultMessage: 'No members yet.' },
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

const mv = defineMessages<{ editName: { name: string }; remove: { name: string } }>({
  editName: { id: 'workflows.queues.editName', defaultMessage: 'Edit {name}' },
  remove: { id: 'workflows.queues.remove', defaultMessage: 'Remove {name}' },
})

const KEY = /^[a-z][a-z0-9-]{0,99}$/

interface Member {
  kind: 'person' | 'position'
  id: string
  name: string
}

function membersOf(queue: QueueResponse): Member[] {
  return queue.members.flatMap((m): Member[] => {
    if (m.user) return [{ kind: 'person', id: m.user.id, name: m.user.name }]
    if (m.positionId) return [{ kind: 'position', id: m.positionId, name: m.positionTitle ?? m.positionId }]
    return []
  })
}

/** `/admin/workflow/queues` (design E04 §4.2, §5): queues and their members, for holders of `workflow.queues.manage`. */
export function QueuesPage() {
  const intl = useIntl()
  const list = useQuery(listWorkflowQueuesOptions())
  const [editing, setEditing] = useState<QueueResponse | 'new'>()

  const columns: DataTableColumn<QueueResponse>[] = [
    { id: 'name', phone: 'title', header: intl.formatMessage(m.colName), cell: ({ row }) => row.original.name },
    { id: 'key', header: intl.formatMessage(m.colKey), cell: ({ row }) => <code>{row.original.key}</code> },
    {
      id: 'members',
      header: intl.formatMessage(m.colMembers),
      cell: ({ row }) =>
        membersOf(row.original)
          .map((x) => x.name)
          .join(', '),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(m.colActions)}</span>,
      cell: ({ row }) => (
        <Button
          variant="outline"
          aria-label={intl.formatMessage(mv.editName, { name: row.original.name })}
          onClick={() => {
            setEditing(row.original)
          }}
        >
          {intl.formatMessage(m.edit)}
        </Button>
      ),
    },
  ]

  return (
    <section aria-labelledby="queues-title">
      <PageHeader
        title={<span id="queues-title">{intl.formatMessage(m.title)}</span>}
        description={intl.formatMessage(m.lead)}
        actions={
          <Button
            onClick={() => {
              setEditing('new')
            }}
          >
            {intl.formatMessage(m.add)}
          </Button>
        }
      />
      <DataTable
        caption={intl.formatMessage(m.caption)}
        columns={columns}
        rows={list.data ?? []}
        getRowId={(row) => row.key}
        state={list.isPending ? 'loading' : list.isError ? 'error' : 'ready'}
        error={{ onRetry: () => void list.refetch() }}
        empty={intl.formatMessage(m.empty)}
      />
      {editing ? (
        <QueueDialog
          queue={editing === 'new' ? undefined : editing}
          onClose={() => {
            setEditing(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

function QueueDialog({ queue, onClose }: { queue?: QueueResponse; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: { key: queue?.key ?? '', name: queue?.name ?? '' } })
  // The members are a small list editor inside the form (choose a person or position, then Add), kept as its own state.
  const [members, setMembers] = useState<Member[]>(queue ? membersOf(queue) : [])
  const [kind, setKind] = useState<Member['kind']>('person')
  const [picked, setPicked] = useState<Picked>()

  const addMember = () => {
    if (!picked || members.some((x) => x.kind === kind && x.id === picked.id)) return
    setMembers([...members, { kind, id: picked.id, name: picked.label }])
    setPicked(undefined)
  }

  const save = async (value: { key: string; name: string }) => {
    const body = {
      key: queue ? undefined : value.key,
      name: value.name.trim(),
      members: members.map((x) => (x.kind === 'person' ? { userId: x.id } : { positionId: x.id })),
    }
    if (queue) {
      await updateWorkflowQueue({
        path: { key: queue.key },
        headers: { 'If-Match': `"${queue.version}"` },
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
    if (p?.status === 409 && p.reason === 'KEY_TAKEN') return { fields: { key: intl.formatMessage(m.KEY_TAKEN) } }
    if (p?.status === 412 || p?.status === 409) return intl.formatMessage(m.conflict)
    if (p?.errors?.length) return { fields: Object.fromEntries(p.errors.map((e) => [e.field, e.message])) }
    return p?.detail ?? intl.formatMessage(m.failed)
  }

  return (
    <FormDialog
      form={form}
      title={queue ? intl.formatMessage(mv.editName, { name: queue.name }) : intl.formatMessage(m.add)}
      submitLabel={intl.formatMessage(m.save)}
      cancelLabel={intl.formatMessage(m.cancel)}
      saved={intl.formatMessage(m.done)}
      problemMessage={refusal}
      onSubmit={save}
      onClose={onClose}
    >
      <form.AppField
        name="key"
        validators={{
          onDynamic: ({ value }) =>
            queue
              ? undefined
              : (required({ value }) ?? (KEY.test(value) ? undefined : intl.formatMessage(m.keyFormat))),
        }}
      >
        {(field) => (
          <field.TextField
            label={intl.formatMessage(m.key)}
            hint={intl.formatMessage(m.keyHint)}
            required
            disabled={Boolean(queue)}
            maxLength={100}
            autoComplete="off"
          />
        )}
      </form.AppField>
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(m.name)} required maxLength={200} autoComplete="off" />}
      </form.AppField>
      {members.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(m.noMembers)}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {members.map((x) => (
            <li key={`${x.kind}:${x.id}`} className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm">
              {x.name}
              <Button
                variant="ghost"
                size="icon"
                aria-label={intl.formatMessage(mv.remove, { name: x.name })}
                onClick={() => {
                  setMembers(members.filter((y) => y !== x))
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        {/* Two choices that stay in view: a radio group (redesign E02 T6b, design §5). */}
        <RadioField<Member['kind']>
          label={intl.formatMessage(m.memberKind)}
          value={kind}
          onValueChange={(next) => {
            setKind(next)
            setPicked(undefined)
          }}
          options={[
            { value: 'person', label: intl.formatMessage(m.person) },
            { value: 'position', label: intl.formatMessage(m.position) },
          ]}
          inline
          className="pb-2"
        />
        <Field label={intl.formatMessage(m.member)} className="min-w-56 flex-1">
          {(p) => (
            <PeoplePicker
              key={kind}
              id={p.id}
              kind={kind === 'person' ? 'user' : 'position'}
              value={picked}
              onChange={setPicked}
            />
          )}
        </Field>
        <Button variant="outline" disabled={!picked} onClick={addMember}>
          {intl.formatMessage(m.addMember)}
        </Button>
      </div>
    </FormDialog>
  )
}
