import { useSelector } from '@tanstack/react-form'
import { useIntl } from 'react-intl'
import type { AgendaMoveRequest } from '@/api/generated/types.gen'
import { all, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { bm } from './builder-messages'
import { locate, type Item } from './draft'
import { ap, apv } from './messages'
import { wholeBetween } from './problems'
import { useAgenda } from './useAgenda'

type Where = 'end' | 'start' | 'position'

/**
 * "Move to another section" (feature updates, item 30): the section, and where in it: at its end, at its start, or at a
 * place by number, which the ⋯ menu had as a command of its own. A sub-item stays under its item, so it only has the
 * place.
 */
export function MoveDialog({
  item,
  onMove,
  onClose,
}: {
  item: Item
  onMove: (body: AgendaMoveRequest) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const { draft } = useAgenda()
  const at = locate(draft, item.id)
  const parent = at?.parent
  const next = draft.sections.find((s) => s.id !== at?.section.id)
  const form = useAppForm<{ sectionId: string; where: Where; position: string }>({
    defaultValues: {
      sectionId: next ? next.id : at ? at.section.id : '',
      where: parent ? 'position' : 'end',
      position: parent ? String(at.index + 1) : '1',
    },
  })
  const sectionId = useSelector(form.store, (s) => s.values.sectionId)
  const where = useSelector(form.store, (s) => s.values.where)
  const section = draft.sections.find((s) => s.id === sectionId)
  const others = (parent ? parent.subItems : (section?.items ?? [])).filter((i) => i.id !== item.id)
  const count = others.length + 1
  return (
    <FormDialog
      form={form}
      cancelLabel={intl.formatMessage(ap.cancel)}
      title={intl.formatMessage(parent ? apv.moveToPositionTitle : apv.moveToSectionTitle, { title: item.title })}
      {...(parent
        ? {
            description: intl.formatMessage(apv.positionLead, {
              count,
              where: intl.formatMessage(apv.underItem, { title: parent.title }),
            }),
          }
        : {})}
      submitLabel={intl.formatMessage(ap.move)}
      onClose={onClose}
      onSubmit={(values) => {
        const toPosition =
          values.where === 'start' ? 0 : values.where === 'end' ? others.length : Number(values.position) - 1
        const toSectionId = parent ? at.section.id : values.sectionId
        onClose()
        if (at && (toSectionId !== at.section.id || toPosition !== at.index)) {
          onMove({ itemId: item.id, toSectionId, toParentId: parent?.id ?? null, toPosition })
        }
        return Promise.resolve(undefined)
      }}
    >
      {parent ? null : (
        <form.AppField name="sectionId" validators={{ onDynamic: required }}>
          {(field) => (
            // The agenda's own sections, as many as the officer adds: a Combobox (redesign E02 T3, design §5).
            <field.ComboboxField
              label={intl.formatMessage(ap.section)}
              required
              options={draft.sections.map((s) => ({ value: s.id, label: s.title }))}
              searchLabel={intl.formatMessage(ap.searchSections)}
              emptyText={intl.formatMessage(ap.noSectionsFound)}
            />
          )}
        </form.AppField>
      )}
      {parent ? null : (
        <form.AppField name="where">
          {(field) => (
            <field.RadioField
              label={intl.formatMessage(ap.where)}
              options={[
                { value: 'end', label: intl.formatMessage(ap.atEnd) },
                { value: 'start', label: intl.formatMessage(ap.atStart) },
                { value: 'position', label: intl.formatMessage(bm.atPosition) },
              ]}
            />
          )}
        </form.AppField>
      )}
      {where === 'position' ? (
        <form.AppField name="position" validators={{ onDynamic: all(required, wholeBetween(1, count)) }}>
          {(field) => (
            <field.TextField
              label={intl.formatMessage(ap.position)}
              required
              type="number"
              inputMode="numeric"
              className="w-28"
            />
          )}
        </form.AppField>
      ) : null}
    </FormDialog>
  )
}
