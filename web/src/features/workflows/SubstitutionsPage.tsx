import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { listSubstitutionsOptions, listSubstitutionsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { applySubstitution, createSubstitution, endSubstitution } from '@/api/generated/sdk.gen'
import type { SubstitutionResponse } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import { AdminList, RowMenu, type RowAction } from '@/components/admin/AdminList'
import { matchesFilter } from '@/components/admin/admin-list-utils'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { atMost, notBefore, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { formatIsoDay } from '@/lib/day'
import { orgToday } from '@/lib/org-today'

const m = defineMessages({
  title: { id: 'workflows.substitutions.title', defaultMessage: 'Substitutions' },
  lead: {
    id: 'workflows.substitutions.lead',
    defaultMessage:
      'While a substitution is in force, new tasks for the person go to their substitute, who acts for them. Never on a memo the substitute wrote or has an interest in.',
  },
  caption: { id: 'workflows.substitutions.caption', defaultMessage: 'Substitutions, newest first' },
  colPerson: { id: 'workflows.substitutions.col.people', defaultMessage: 'Person and substitute' },
  colDates: { id: 'workflows.substitutions.col.dates', defaultMessage: 'Dates' },
  colReason: { id: 'workflows.substitutions.col.reason', defaultMessage: 'Reason' },
  colStatus: { id: 'workflows.substitutions.col.status', defaultMessage: 'Status' },
  colActions: { id: 'workflows.substitutions.col.actions', defaultMessage: 'Actions' },
  search: { id: 'workflows.substitutions.search', defaultMessage: 'Search substitutions' },
  searchPlaceholder: { id: 'workflows.substitutions.search.placeholder', defaultMessage: 'Search person or reason…' },
  show: { id: 'workflows.substitutions.show', defaultMessage: 'Show' },
  all: { id: 'workflows.substitutions.all', defaultMessage: 'All' },
  emptyTitle: { id: 'workflows.substitutions.empty', defaultMessage: 'No substitutions yet.' },
  emptyLead: {
    id: 'workflows.substitutions.empty.lead',
    defaultMessage: 'Add one when someone is away, so their new tasks go to a substitute who acts for them.',
  },
  noMatch: { id: 'workflows.substitutions.noMatch', defaultMessage: 'No substitutions match.' },
  footer: {
    id: 'workflows.substitutions.footer',
    defaultMessage:
      'New tasks go to the substitute while a substitution is in force. Open tasks stay where they are unless you move them.',
  },
  add: { id: 'workflows.substitutions.add', defaultMessage: 'Add substitution' },
  addLead: {
    id: 'workflows.substitutions.add.lead',
    defaultMessage: 'New tasks for the person go to the substitute while it is in force.',
  },
  end: { id: 'workflows.substitutions.end', defaultMessage: 'End today' },
  endHint: { id: 'workflows.substitutions.end.hint', defaultMessage: 'New tasks go to the person again' },
  endLead: {
    id: 'workflows.substitutions.end.lead',
    defaultMessage:
      'From today, new tasks go to the person again. Tasks the substitute already has stay with them until you reassign them.',
  },
  cancelIt: { id: 'workflows.substitutions.cancelIt', defaultMessage: 'Cancel it' },
  cancelHint: { id: 'workflows.substitutions.cancelIt.hint', defaultMessage: 'It has not started; nothing moves' },
  cancelLead: {
    id: 'workflows.substitutions.cancelIt.lead',
    defaultMessage: 'It has not started, so no task has gone to the substitute. It is removed from the list.',
  },
  keep: { id: 'workflows.substitutions.keep', defaultMessage: 'Keep it' },
  apply: { id: 'workflows.substitutions.apply', defaultMessage: 'Move open tasks' },
  applyHint: { id: 'workflows.substitutions.apply.hint', defaultMessage: 'Tasks waiting now go to the substitute' },
  applyLead: {
    id: 'workflows.substitutions.apply.lead',
    defaultMessage:
      'The tasks waiting for the person now go to the substitute, who acts for them. A task the substitute may not take stays: they already have a step of that round, or wrote the memo. You confirm who you are first.',
  },
  inForce: { id: 'workflows.substitutions.inForce', defaultMessage: 'In force' },
  planned: { id: 'workflows.substitutions.planned', defaultMessage: 'Planned' },
  ended: { id: 'workflows.substitutions.ended', defaultMessage: 'Ended' },
  person: { id: 'workflows.substitutions.person', defaultMessage: 'Person away' },
  substitute: { id: 'workflows.substitutions.substitute', defaultMessage: 'Substitute' },
  from: { id: 'workflows.substitutions.from', defaultMessage: 'From' },
  to: { id: 'workflows.substitutions.lastDay', defaultMessage: 'Last day away' },
  toHint: {
    id: 'workflows.substitutions.lastDay.hint',
    defaultMessage: 'Leave empty if you do not know; end it when they are back.',
  },
  reason: { id: 'workflows.substitutions.reason', defaultMessage: 'Reason' },
  OVERLAP: {
    id: 'workflows.substitutions.refused.overlap',
    defaultMessage: 'This person already has a substitute for some of these dates.',
  },
  NOT_IN_FORCE: {
    id: 'workflows.substitutions.refused.notInForce',
    defaultMessage: 'This substitution is not in force today.',
  },
  ENDED: { id: 'workflows.substitutions.refused.ended', defaultMessage: 'This substitution has ended.' },
  failed: { id: 'workflows.substitutions.failed', defaultMessage: 'That did not work. Try again.' },
  cancel: { id: 'workflows.substitutions.cancel', defaultMessage: 'Cancel' },
  save: { id: 'workflows.substitutions.save', defaultMessage: 'Save' },
  done: { id: 'workflows.substitutions.done', defaultMessage: 'Done.' },
})

const mv = defineMessages<{
  dates: { from: string; to: string }
  openEnded: { from: string }
  oneDay: { day: string }
  moved: { count: number }
  pair: { person: string; substitute: string }
  endTitle: { person: string; substitute: string }
  cancelTitle: { person: string; substitute: string }
  applyTitle: { person: string; substitute: string }
  rowName: { person: string; substitute: string }
}>({
  dates: { id: 'workflows.substitutions.dates', defaultMessage: '{from} to {to}' },
  openEnded: { id: 'workflows.substitutions.openEnded', defaultMessage: 'From {from}' },
  oneDay: { id: 'workflows.substitutions.oneDay', defaultMessage: '{day} only' },
  moved: {
    id: 'workflows.substitutions.moved',
    defaultMessage: '{count, plural, =0 {No open tasks moved.} one {# open task moved.} other {# open tasks moved.}}',
  },
  pair: { id: 'workflows.substitutions.pair', defaultMessage: '{person} substituted by {substitute}' },
  endTitle: {
    id: 'workflows.substitutions.end.title',
    defaultMessage: 'End {substitute} substituting for {person} today?',
  },
  cancelTitle: {
    id: 'workflows.substitutions.cancelIt.title',
    defaultMessage: 'Cancel {substitute} substituting for {person}?',
  },
  applyTitle: {
    id: 'workflows.substitutions.apply.title',
    defaultMessage: 'Move {person}’s open tasks to {substitute}?',
  },
  rowName: { id: 'workflows.substitutions.rowName', defaultMessage: '{person} and {substitute}' },
})

type Phase = 'inForce' | 'planned' | 'ended'
type Tab = 'all' | Phase

const TONE = { inForce: 'ok', planned: 'info', ended: 'neutral' } as const

function phaseOf(row: SubstitutionResponse, today: string): Phase {
  if (row.validFrom > today) return 'planned'
  return row.validTo && row.validTo <= today ? 'ended' : 'inForce'
}

/**
 * [iso] moved by [days]: a substitution's end is kept exclusive, while people read and enter the last day (feature
 * updates, item 23).
 */
function moveDay(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** A substitution's refusal in words: its reason when the page knows it, else "That did not work…". */
function refusalText(intl: ReturnType<typeof useIntl>, problem: unknown): string {
  const reason = isProblem(problem) ? problem.reason : undefined
  return intl.formatMessage(reason && reason in m ? m[reason as keyof typeof m] : m.failed)
}

interface Confirming {
  kind: 'end' | 'cancel' | 'apply'
  row: SubstitutionResponse
}

/**
 * `/admin/workflow/substitutions` (redesign E07 T9, design §4.7; board `Substitutions`): who acts for whom between which
 * dates, for holders of `workflow.tasks.reassign` until Phase 1b brings self-service. Tabs All, In force, Planned and
 * Ended, each with its count (the whole list is loaded); Add substitution always in the header (owner feedback
 * 2026-12-19); each row's status; a ⋯ menu by status: Move open tasks (through a step-up) and End today
 * for one in force, Cancel it for a planned one, nothing for one that has ended. Each asks first, and a refusal stays in
 * its dialog.
 */
export function SubstitutionsPage() {
  const intl = useIntl()
  const list = useQuery(listSubstitutionsOptions())
  const [tab, setTab] = useState<Tab>('all')
  const [adding, setAdding] = useState(false)
  const [confirming, setConfirming] = useState<Confirming>()
  const today = orgToday()
  const all = list.data ?? []
  const [words, setWords] = useState('')
  const rows = all.filter(
    (row) =>
      (tab === 'all' || phaseOf(row, today) === tab) &&
      matchesFilter(words, row.principal.name, row.substitute.name, row.reason ?? ''),
  )

  const day = (iso: string) => formatIsoDay(intl.locale, iso)
  const dates = ({ validFrom, validTo }: SubstitutionResponse) => {
    if (!validTo) return intl.formatMessage(mv.openEnded, { from: day(validFrom) })
    const last = moveDay(validTo, -1)
    return last <= validFrom
      ? intl.formatMessage(mv.oneDay, { day: day(validFrom) })
      : intl.formatMessage(mv.dates, { from: day(validFrom), to: day(last) })
  }

  const actionsFor = (row: SubstitutionResponse): RowAction[] => {
    const ask = (kind: Confirming['kind']) => () => {
      setConfirming({ kind, row })
    }
    switch (phaseOf(row, today)) {
      case 'inForce':
        return [
          { label: intl.formatMessage(m.apply), hint: intl.formatMessage(m.applyHint), onSelect: ask('apply') },
          {
            label: intl.formatMessage(m.end),
            hint: intl.formatMessage(m.endHint),
            destructive: true,
            onSelect: ask('end'),
          },
        ]
      case 'planned':
        return [
          {
            label: intl.formatMessage(m.cancelIt),
            hint: intl.formatMessage(m.cancelHint),
            destructive: true,
            onSelect: ask('cancel'),
          },
        ]
      case 'ended':
        return []
    }
  }

  const columns: DataTableColumn<SubstitutionResponse>[] = [
    {
      id: 'people',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(m.colPerson),
      cell: ({ row }) => (
        <span className="font-medium">
          {intl.formatMessage(mv.pair, {
            person: row.original.principal.name,
            substitute: row.original.substitute.name,
          })}
        </span>
      ),
    },
    { id: 'dates', phone: 'meta', header: intl.formatMessage(m.colDates), cell: ({ row }) => dates(row.original) },
    {
      id: 'reason',
      phone: 'meta',
      header: intl.formatMessage(m.colReason),
      cell: ({ row }) => row.original.reason ?? '',
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(m.colStatus),
      cell: ({ row }) => {
        const phase = phaseOf(row.original, today)
        return <Badge tone={TONE[phase]}>{intl.formatMessage(m[phase])}</Badge>
      },
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(m.colActions)}</span>,
      cell: ({ row }) => (
        <RowMenu
          name={intl.formatMessage(mv.rowName, {
            person: row.original.principal.name,
            substitute: row.original.substitute.name,
          })}
          actions={actionsFor(row.original)}
        />
      ),
    },
  ]

  const addButton = (
    <Button
      onClick={() => {
        setAdding(true)
      }}
    >
      <Plus aria-hidden="true" />
      {intl.formatMessage(m.add)}
    </Button>
  )

  return (
    <section aria-labelledby="substitutions-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="substitutions-title">{intl.formatMessage(m.title)}</span>}
        description={intl.formatMessage(m.lead)}
        actions={addButton}
      />
      <AdminList
        caption={intl.formatMessage(m.caption)}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        state={list.isPending ? 'loading' : list.isError ? 'error' : 'ready'}
        error={{ error: list.error, onRetry: () => void list.refetch() }}
        note={intl.formatMessage(m.footer)}
        results={rows.length}
        filter={{
          label: intl.formatMessage(m.search),
          placeholder: intl.formatMessage(m.searchPlaceholder),
          value: words,
          onValueChange: setWords,
        }}
        tabs={{
          label: intl.formatMessage(m.show),
          value: tab,
          onValueChange: (next) => {
            setTab(next as Tab)
          },
          items: [
            { value: 'all', label: intl.formatMessage(m.all), count: list.data ? all.length : undefined },
            ...(['inForce', 'planned', 'ended'] as const).map((phase) => ({
              value: phase,
              label: intl.formatMessage(m[phase]),
              count: list.data ? all.filter((row) => phaseOf(row, today) === phase).length : undefined,
            })),
          ],
        }}
        narrowed={all.length > 0}
        empty={{
          title: intl.formatMessage(m.emptyTitle),
          description: intl.formatMessage(m.emptyLead),
          action: addButton,
        }}
        noMatch={{ title: intl.formatMessage(m.noMatch) }}
      />
      {adding ? (
        <AddDialog
          defaultFrom={today}
          onClose={() => {
            setAdding(false)
          }}
        />
      ) : null}
      {confirming ? (
        <ConfirmDialog
          {...confirming}
          onClose={() => {
            setConfirming(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/** End today, Cancel it or Move open tasks, asked first (Rules §9): names both people and says what happens. */
function ConfirmDialog({ kind, row, onClose }: Confirming & { onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const queryClient = useQueryClient()
  const names = { person: row.principal.name, substitute: row.substitute.name }
  const text = {
    end: { title: mv.endTitle, lead: m.endLead, submit: m.end },
    cancel: { title: mv.cancelTitle, lead: m.cancelLead, submit: m.cancelIt },
    apply: { title: mv.applyTitle, lead: m.applyLead, submit: m.apply },
  }[kind]

  return (
    <FormDialog
      title={intl.formatMessage(text.title, names)}
      description={intl.formatMessage(text.lead)}
      submitLabel={intl.formatMessage(text.submit)}
      cancelLabel={intl.formatMessage(kind === 'apply' ? m.cancel : m.keep)}
      destructive={kind !== 'apply'}
      problemMessage={(problem) => refusalText(intl, problem)}
      onSubmit={async (): Promise<Refusal | undefined> => {
        if (kind === 'apply') {
          try {
            const result = await withStepUp(() => applySubstitution({ path: { id: row.id }, throwOnError: true }))
            toast.show(intl.formatMessage(mv.moved, { count: result.data.moved }), 'success')
          } catch (problem) {
            // A cancelled step-up says nothing; the dialog stays open.
            if (problemType(problem) === PROBLEM.stepUpRequired) return {}
            return refusalText(intl, problem)
          }
        } else {
          await endSubstitution({ path: { id: row.id }, throwOnError: true })
          toast.show(intl.formatMessage(m.done), 'success')
        }
        await queryClient.invalidateQueries({ queryKey: listSubstitutionsQueryKey() })
        onClose()
        return undefined
      }}
      onClose={onClose}
    />
  )
}

function AddDialog({ defaultFrom, onClose }: { defaultFrom: string; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm({
    defaultValues: {
      principal: undefined as Picked | undefined,
      substitute: undefined as Picked | undefined,
      from: defaultFrom,
      to: '',
      reason: '',
    },
  })
  const from = useSelector(form.store, (s) => s.values.from)

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.add)}
      description={intl.formatMessage(m.addLead)}
      submitLabel={intl.formatMessage(m.save)}
      cancelLabel={intl.formatMessage(m.cancel)}
      saved={intl.formatMessage(m.done)}
      problemMessage={(problem) => {
        const code = isProblem(problem) ? problem.reason : undefined
        return code && code in m
          ? intl.formatMessage(m[code as keyof typeof m])
          : ((isProblem(problem) ? problem.detail : undefined) ?? intl.formatMessage(m.failed))
      }}
      onSubmit={async (value) => {
        if (!value.principal || !value.substitute) return
        await createSubstitution({
          body: {
            principalId: value.principal.id,
            substituteId: value.substitute.id,
            validFrom: value.from,
            validTo: value.to ? moveDay(value.to, 1) : undefined,
            reason: value.reason.trim() || undefined,
          },
          throwOnError: true,
        })
        await queryClient.invalidateQueries({ queryKey: listSubstitutionsQueryKey() })
      }}
      onClose={onClose}
    >
      {(['principal', 'substitute'] as const).map((name) => (
        <form.AppField key={name} name={name} validators={{ onDynamic: required }}>
          {(field) => (
            <field.CustomField label={intl.formatMessage(name === 'principal' ? m.person : m.substitute)} required>
              {(p) => (
                <PeoplePicker
                  id={p.id}
                  describedBy={p['aria-describedby']}
                  invalid={p['aria-invalid']}
                  kind="user"
                  value={field.state.value}
                  onChange={(picked) => {
                    field.handleChange(picked)
                    field.handleBlur()
                  }}
                />
              )}
            </field.CustomField>
          )}
        </form.AppField>
      ))}
      <div className="grid gap-4 sm:grid-cols-2">
        <form.AppField name="from" validators={{ onDynamic: required }}>
          {(field) => <field.DateField label={intl.formatMessage(m.from)} required />}
        </form.AppField>
        <form.AppField
          name="to"
          validators={{ onDynamic: ({ value, fieldApi }) => notBefore(fieldApi.form.getFieldValue('from'))({ value }) }}
        >
          {(field) => (
            <field.DateField label={intl.formatMessage(m.to)} hint={intl.formatMessage(m.toHint)} optional min={from} />
          )}
        </form.AppField>
      </div>
      <form.AppField name="reason" validators={{ onDynamic: atMost(2000) }}>
        {(field) => <field.TextField label={intl.formatMessage(m.reason)} optional autoComplete="off" />}
      </form.AppField>
    </FormDialog>
  )
}
