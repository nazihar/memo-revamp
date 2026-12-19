import { useIntl } from 'react-intl'
import type { OrgUnit } from '@/api/generated/types.gen'
import { all, atMost, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { om, omv, orgRefusal, today } from './org-messages'
import { PeoplePicker, type Picked } from './PeoplePicker'

// Each dialog is the kit's FormDialog (redesign E02 T4): a missing field says "Required." under it; a refusal is the
// "Not done" alert inside the dialog, which stays open with what was typed; success says "Saved." and closes it.

/** Code and name of a new or renamed unit. */
export function UnitFormDialog({
  title,
  initial,
  withCode = true,
  onSave,
  onClose,
}: {
  title: string
  /** False for a legal entity, which has a name only. */
  withCode?: boolean
  initial?: { code: string; name: string }
  onSave: (value: { code: string; name: string }) => Promise<unknown>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { name: initial?.name ?? '', code: initial?.code ?? '' } })
  return (
    <FormDialog
      form={form}
      title={title}
      submitLabel={intl.formatMessage(om.save)}
      saved={intl.formatMessage(om.saved)}
      problemMessage={(error) => orgRefusal(intl, error, { DUPLICATE_CODE: 'code' })}
      onSubmit={async ({ code, name }) => {
        await onSave({ code: code.trim(), name: name.trim() })
      }}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(om.name)} required autoComplete="off" />}
      </form.AppField>
      {withCode ? (
        <form.AppField name="code" validators={{ onDynamic: all(required, atMost(30)) }}>
          {(field) => <field.TextField label={intl.formatMessage(om.code)} required autoComplete="off" />}
        </form.AppField>
      ) : null}
    </FormDialog>
  )
}

/** A new parent for [unit] among the units of its legal entity, outside its own subtree. */
export function MoveUnitDialog({
  unit,
  units,
  onSave,
  onClose,
}: {
  unit: OrgUnit
  units: OrgUnit[]
  onSave: (parentId: string) => Promise<unknown>
  onClose: () => void
}) {
  const intl = useIntl()
  const inSubtree = new Set<string>([unit.id])
  let grew = true
  while (grew) {
    grew = false
    for (const u of units) {
      if (u.parentId && inSubtree.has(u.parentId) && !inSubtree.has(u.id)) {
        inSubtree.add(u.id)
        grew = true
      }
    }
  }
  const candidates = units
    .filter((u) => u.legalEntityId === unit.legalEntityId && !inSubtree.has(u.id) && u.id !== unit.parentId)
    .sort((a, b) => a.name.localeCompare(b.name))
  const form = useAppForm({ defaultValues: { parent: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(omv.moveTitle, { name: unit.name })}
      description={intl.formatMessage(om.moveLead)}
      submitLabel={intl.formatMessage(om.move)}
      saved={intl.formatMessage(om.saved)}
      problemMessage={(error) => orgRefusal(intl, error)}
      onSubmit={async ({ parent }) => {
        await onSave(parent)
      }}
      onClose={onClose}
    >
      <form.AppField name="parent" validators={{ onDynamic: required }}>
        {(field) => (
          // The organisation's own units, a growing list: a Combobox (redesign E02 T3, design §5).
          <field.ComboboxField
            label={intl.formatMessage(om.newParent)}
            required
            options={candidates.map((u) => ({
              value: u.id,
              label: intl.formatMessage(omv.unitWithCode, { name: u.name, code: u.code }),
            }))}
            searchLabel={intl.formatMessage(om.searchUnits)}
            emptyText={intl.formatMessage(om.noUnits)}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** One date: the first day something no longer applies. */
export function DateDialog({
  title,
  description,
  label,
  submitLabel,
  initial,
  onSave,
  onClose,
}: {
  title: string
  description?: string
  label: string
  submitLabel: string
  /** The organisation's date today (from the server: the browser's calendar may be a day off). */
  initial?: string
  onSave: (date: string) => Promise<unknown>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { date: initial ?? today() } })
  return (
    <FormDialog
      form={form}
      title={title}
      description={description}
      submitLabel={submitLabel}
      saved={intl.formatMessage(om.saved)}
      problemMessage={(error) => orgRefusal(intl, error, { DATES: 'date' })}
      onSubmit={async ({ date }) => {
        await onSave(date)
      }}
      onClose={onClose}
    >
      <form.AppField name="date" validators={{ onDynamic: required }}>
        {(field) => <field.DateField label={label} required />}
      </form.AppField>
    </FormDialog>
  )
}

/** Title, optional code and the head flag of a new or edited position. */
export function PositionFormDialog({
  title,
  initial,
  onSave,
  onClose,
}: {
  title: string
  initial?: { title: string; code?: string; head: boolean }
  onSave: (value: { title: string; code?: string; head: boolean }) => Promise<unknown>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({
    defaultValues: { title: initial?.title ?? '', code: initial?.code ?? '', head: initial?.head ?? false },
  })
  return (
    <FormDialog
      form={form}
      title={title}
      submitLabel={intl.formatMessage(om.save)}
      saved={intl.formatMessage(om.saved)}
      problemMessage={(error) => orgRefusal(intl, error, { DUPLICATE_CODE: 'code', HEAD_TAKEN: 'head' })}
      onSubmit={async (value) => {
        const code = value.code.trim()
        await onSave({ title: value.title.trim(), ...(code ? { code } : {}), head: value.head })
      }}
      onClose={onClose}
    >
      <form.AppField name="title" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(om.positionTitle)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField name="code" validators={{ onDynamic: atMost(30) }}>
        {(field) => <field.TextField label={intl.formatMessage(om.code)} optional autoComplete="off" />}
      </form.AppField>
      <form.AppField name="head">
        {(field) => <field.CheckboxField label={intl.formatMessage(om.headOfUnit)} />}
      </form.AppField>
    </FormDialog>
  )
}

/** A person (or a position, for reporting lines) picked from the directory, from a date. */
export function PickAndDateDialog({
  title,
  description,
  kind,
  pickLabel,
  submitLabel,
  initial,
  onSave,
  onClose,
}: {
  title: string
  /** One sentence under the title ("The current line ends where the new one starts."). */
  description?: string
  kind: 'user' | 'position'
  pickLabel: string
  submitLabel: string
  /** The organisation's date today (from the server: the browser's calendar may be a day off). */
  initial?: string
  onSave: (picked: Picked, from: string) => Promise<unknown>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { picked: undefined as Picked | undefined, from: initial ?? today() } })
  return (
    <FormDialog
      form={form}
      title={title}
      description={description}
      submitLabel={submitLabel}
      saved={intl.formatMessage(om.saved)}
      problemMessage={(error) => orgRefusal(intl, error, { OVERLAP: 'from', DATES: 'from', CYCLE: 'picked' })}
      onSubmit={async ({ picked, from }) => {
        if (picked) await onSave(picked, from)
      }}
      onClose={onClose}
    >
      <form.AppField name="picked" validators={{ onDynamic: required }}>
        {(field) => (
          <field.CustomField label={pickLabel} required>
            {(p) => (
              <PeoplePicker
                id={p.id}
                describedBy={p['aria-describedby']}
                invalid={p['aria-invalid']}
                kind={kind}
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
      <form.AppField name="from" validators={{ onDynamic: required }}>
        {(field) => <field.DateField label={intl.formatMessage(om.fromDate)} required />}
      </form.AppField>
    </FormDialog>
  )
}

/**
 * Cancel record (design §4.7): destructive, naming the person; a refusal (`CANCELLED`) stays in the dialog's "Not done"
 * rather than a toast (Rules §6).
 */
export function CancelRecordDialog({
  name,
  onConfirm,
  onClose,
}: {
  name: string
  onConfirm: () => Promise<unknown>
  onClose: () => void
}) {
  const intl = useIntl()
  return (
    <FormDialog
      title={intl.formatMessage(omv.cancelRecordTitle, { name })}
      description={intl.formatMessage(om.cancelAssignmentLead)}
      submitLabel={intl.formatMessage(om.cancelAssignment)}
      cancelLabel={intl.formatMessage(om.keep)}
      destructive
      saved={intl.formatMessage(om.saved)}
      problemMessage={(error) => orgRefusal(intl, error)}
      onSubmit={async () => {
        await onConfirm()
      }}
      onClose={onClose}
    />
  )
}
