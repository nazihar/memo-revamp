import { useIntl } from 'react-intl'
import { all, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { bm, bmv } from './builder-messages'
import { addedItem, addItem } from './edits'
import { useWhere } from './hooks'
import { ap } from './messages'
import { MAX_MINUTES, wholeBetween } from './problems'
import { useAgenda } from './useAgenda'
import { useBuilder } from './useBuilder'

/** "Add a break": after which item, and how long. */
export function AddBreakDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const { meeting, draft, change, announce } = useAgenda()
  const { openId, setFresh } = useBuilder()
  const where = useWhere()
  const items = draft.sections.flatMap((s) => s.items.map((item, index) => ({ item, section: s, index })))
  // After the open item, else in the middle of the agenda.
  const first = items.find((x) => x.item.id === openId) ?? items[Math.max(0, Math.ceil(items.length / 2) - 1)]
  const form = useAppForm({ defaultValues: { after: first?.item.id ?? '', minutes: '15' } })
  return (
    <FormDialog
      form={form}
      cancelLabel={intl.formatMessage(ap.cancel)}
      title={intl.formatMessage(bm.addBreak)}
      submitLabel={intl.formatMessage(bm.add)}
      onClose={onClose}
      onSubmit={async ({ after, minutes }) => {
        const at = items.find((x) => x.item.id === after)
        const title = intl.formatMessage(ap.breakTitle)
        const out = await change(
          ...addItem(
            meeting.id,
            {
              kind: 'BREAK',
              title,
              sectionId: at?.section.id ?? null,
              position: at ? at.index + 1 : null,
              minutes: Number(minutes),
            },
            intl.formatMessage(bmv.undoAdded, { title }),
          ),
        )
        if (!out.draft) return Object.keys(out.fields).length ? { fields: out.fields } : out.refusal
        const added = addedItem(draft, out.draft)
        if (added) {
          setFresh(added.id)
          announce(where(out.draft, added.id, true))
        }
        onClose()
        return undefined
      }}
    >
      <form.AppField name="after" validators={{ onDynamic: required }}>
        {(field) => (
          <field.ComboboxField
            label={intl.formatMessage(bm.breakAfter)}
            required
            options={items.map(({ item, section }) => ({
              value: item.id,
              label: item.number ? `${item.number} ${item.title}` : item.title,
              detail: section.title,
            }))}
            searchLabel={intl.formatMessage(bm.searchItems)}
            emptyText={intl.formatMessage(bm.noItemsFound)}
          />
        )}
      </form.AppField>
      <form.AppField name="minutes" validators={{ onDynamic: all(required, wholeBetween(0, MAX_MINUTES)) }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(bm.breakMinutes)}
            required
            type="number"
            inputMode="numeric"
            className="w-48"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
