import { useQuery } from '@tanstack/react-query'
import { defineMessages, useIntl } from 'react-intl'
import { getBuilderCatalogueOptions, listOrgUnitsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field } from '@/components/ui/field'
import { SimpleSelect } from '@/components/ui/select'
import { PeoplePicker } from '@/features/org/PeoplePicker'
import type { AssigneeJson, AssigneeKind } from './definition'
import type { Labels } from './describe'

const am = defineMessages({
  kind: { id: 'builder.assignee.kind', defaultMessage: 'Goes to' },
  kindPerson: { id: 'builder.assignee.kind.person', defaultMessage: 'A person' },
  kindPosition: { id: 'builder.assignee.kind.position', defaultMessage: 'The holder of a position' },
  kindSupervisor: { id: 'builder.assignee.kind.supervisor', defaultMessage: 'The initiator’s supervisor' },
  kindUnitHead: { id: 'builder.assignee.kind.unitHead', defaultMessage: 'The head of a unit' },
  kindRole: { id: 'builder.assignee.kind.role', defaultMessage: 'People with a role' },
  kindQueue: { id: 'builder.assignee.kind.queue', defaultMessage: 'A queue (whoever takes it first)' },
  kindInitiator: { id: 'builder.assignee.kind.initiator', defaultMessage: 'The initiator' },
  person: { id: 'builder.assignee.field.person', defaultMessage: 'Person' },
  position: { id: 'builder.assignee.field.position', defaultMessage: 'Position' },
  levels: { id: 'builder.assignee.field.levels', defaultMessage: 'Levels up the reporting line' },
  unit: { id: 'builder.assignee.field.unit', defaultMessage: 'Unit' },
  initiatorsUnit: { id: 'builder.assignee.field.initiatorsUnit', defaultMessage: 'The initiator’s unit' },
  up: { id: 'builder.assignee.field.up', defaultMessage: 'Units above it (0 for the unit itself)' },
  role: { id: 'builder.assignee.field.role', defaultMessage: 'Role' },
  queue: { id: 'builder.assignee.field.queue', defaultMessage: 'Queue' },
  choose: { id: 'builder.assignee.choose', defaultMessage: 'Choose…' },
  searchUnits: { id: 'builder.assignee.searchUnits', defaultMessage: 'Search units' },
  noUnits: { id: 'builder.assignee.noUnits', defaultMessage: 'No units found.' },
  searchRoles: { id: 'builder.assignee.searchRoles', defaultMessage: 'Search roles' },
  noRoles: { id: 'builder.assignee.noRoles', defaultMessage: 'No roles found.' },
  searchQueues: { id: 'builder.assignee.searchQueues', defaultMessage: 'Search queues' },
  noQueues: { id: 'builder.assignee.noQueues', defaultMessage: 'No queues found.' },
})

const KINDS: AssigneeKind[] = ['person', 'position', 'supervisor', 'unitHead', 'role', 'queue', 'initiator']

const kindLabels = {
  person: am.kindPerson,
  position: am.kindPosition,
  supervisor: am.kindSupervisor,
  unitHead: am.kindUnitHead,
  role: am.kindRole,
  queue: am.kindQueue,
  initiator: am.kindInitiator,
} as const

/** What a newly chosen kind starts from. */
function fresh(kind: AssigneeKind): AssigneeJson {
  switch (kind) {
    case 'supervisor':
      return { kind, levels: 1 }
    case 'unitHead':
      return { kind, unit: 'initiator', up: 0 }
    case 'role':
      return { kind, unit: 'initiator' }
    default:
      return { kind }
  }
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}

/**
 * Who a step goes to (design E06 §3, E04 §2): the kind, then what that kind needs. People and positions come from the
 * directory search; roles and queues from the builder catalogue; units from the directory. Names picked here are
 * reported with [onLabel] so the views can show them before the draft is saved.
 */
export function AssigneeEditor({
  value,
  onChange,
  labels,
  onLabel,
  allowInitiator = false,
  legend,
}: {
  value: AssigneeJson | undefined
  onChange: (assignee: AssigneeJson) => void
  labels: Labels
  onLabel: (id: string, label: string) => void
  allowInitiator?: boolean
  legend?: string
}) {
  const intl = useIntl()
  const catalogue = useQuery(getBuilderCatalogueOptions())
  const units = useQuery(listOrgUnitsOptions())
  const kinds = KINDS.filter((k) => allowInitiator || k !== 'initiator')
  const a = value ?? { kind: 'person' as const }
  const set = (patch: Partial<AssigneeJson>) => {
    onChange({ ...a, ...patch })
  }
  const unitSelect = (
    <Field label={intl.formatMessage(am.unit)}>
      {(p) => (
        // The organisation's units, a growing list: a Combobox (redesign E02 T6b, design §5).
        <ComboboxSelect
          {...p}
          value={a.unit ?? 'initiator'}
          onValueChange={(next) => {
            if (next === null) return
            const unit = units.data?.find((u) => u.id === next)
            if (unit) onLabel(unit.id, unit.name)
            set({ unit: next })
          }}
          options={[
            { value: 'initiator', label: intl.formatMessage(am.initiatorsUnit) },
            ...(units.data ?? []).map((u) => ({ value: u.id, label: u.name })),
          ]}
          // A unit chosen before the directory loaded shows by the name the views know.
          selected={a.unit && a.unit !== 'initiator' ? { value: a.unit, label: labels[a.unit] ?? a.unit } : undefined}
          searchLabel={intl.formatMessage(am.searchUnits)}
          emptyText={intl.formatMessage(am.noUnits)}
        />
      )}
    </Field>
  )
  const levels = (from: number, to: number) =>
    range(from, to).map((n) => ({ value: String(n), label: intl.formatNumber(n) }))
  return (
    <fieldset className="flex flex-col gap-2 rounded-md border p-2">
      {legend ? <legend className="px-1 text-sm font-medium">{legend}</legend> : null}
      <Field label={intl.formatMessage(am.kind)}>
        {(p) => (
          // Seven fixed kinds: a Select.
          <SimpleSelect<AssigneeKind>
            {...p}
            value={value ? a.kind : null}
            onValueChange={(kind) => {
              onChange(fresh(kind))
            }}
            options={kinds.map((k) => ({ value: k, label: intl.formatMessage(kindLabels[k]) }))}
            placeholder={intl.formatMessage(am.choose)}
          />
        )}
      </Field>
      {value && (a.kind === 'person' || a.kind === 'position') ? (
        <Field label={intl.formatMessage(a.kind === 'person' ? am.person : am.position)}>
          {(p) => {
            const id = a.kind === 'person' ? a.userId : a.positionId
            return (
              <PeoplePicker
                id={p.id}
                kind={a.kind === 'person' ? 'user' : 'position'}
                {...(id ? { value: { id, label: labels[id] ?? id } } : {})}
                {...(p['aria-describedby'] ? { describedBy: p['aria-describedby'] } : {})}
                onChange={(picked) => {
                  if (!picked) return
                  onLabel(picked.id, picked.label)
                  set(a.kind === 'person' ? { userId: picked.id } : { positionId: picked.id })
                }}
              />
            )
          }}
        </Field>
      ) : null}
      {value && a.kind === 'supervisor' ? (
        <Field label={intl.formatMessage(am.levels)}>
          {(p) => (
            <SimpleSelect
              {...p}
              value={String(a.levels ?? 1)}
              onValueChange={(next) => {
                set({ levels: Number(next) })
              }}
              options={levels(1, 10)}
            />
          )}
        </Field>
      ) : null}
      {value && a.kind === 'unitHead' ? (
        <>
          {unitSelect}
          <Field label={intl.formatMessage(am.up)}>
            {(p) => (
              <SimpleSelect
                {...p}
                value={String(a.up ?? 0)}
                onValueChange={(next) => {
                  set({ up: Number(next) })
                }}
                options={levels(0, 10)}
              />
            )}
          </Field>
        </>
      ) : null}
      {value && a.kind === 'role' ? (
        <>
          <Field label={intl.formatMessage(am.role)}>
            {(p) => (
              // The organisation's roles: a Combobox.
              <ComboboxSelect
                {...p}
                value={a.roleId === undefined || a.roleId === '' ? null : a.roleId}
                onValueChange={(next) => {
                  if (next === null) return
                  const role = catalogue.data?.roles.find((r) => r.id === next)
                  if (role) onLabel(role.id, role.name)
                  set({ roleId: next })
                }}
                options={(catalogue.data?.roles ?? []).map((r) => ({ value: r.id, label: r.name }))}
                placeholder={intl.formatMessage(am.choose)}
                selected={a.roleId ? { value: a.roleId, label: labels[a.roleId] ?? a.roleId } : undefined}
                searchLabel={intl.formatMessage(am.searchRoles)}
                emptyText={intl.formatMessage(am.noRoles)}
              />
            )}
          </Field>
          {unitSelect}
        </>
      ) : null}
      {value && a.kind === 'queue' ? (
        <Field label={intl.formatMessage(am.queue)}>
          {(p) => (
            // The organisation's queues: a Combobox.
            <ComboboxSelect
              {...p}
              value={a.queue === undefined || a.queue === '' ? null : a.queue}
              onValueChange={(next) => {
                if (next !== null) set({ queue: next })
              }}
              options={(catalogue.data?.queues ?? []).map((q) => ({ value: q.key, label: q.name }))}
              placeholder={intl.formatMessage(am.choose)}
              searchLabel={intl.formatMessage(am.searchQueues)}
              emptyText={intl.formatMessage(am.noQueues)}
            />
          )}
        </Field>
      ) : null}
    </fieldset>
  )
}
