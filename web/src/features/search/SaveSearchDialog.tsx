import { useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { listSavedSearchesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { createSavedSearch } from '@/api/generated/sdk.gen'
import { useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { sm } from './search-messages'
import { criteriaOf, type SearchParams } from './search-params'
import { saveProblem } from './search-problems'

/**
 * A dialog that asks for a saved search's name (the kit's FormDialog, redesign E02 T6a); refusals (the limit, a bad
 * name) show at the field.
 */
export function NameDialog({
  title,
  initial = '',
  hint,
  submitLabel,
  onSave,
  onClose,
}: {
  title: string
  initial?: string
  hint?: string
  submitLabel: string
  onSave: (name: string) => Promise<unknown>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { name: initial } })
  return (
    <FormDialog
      form={form}
      title={title}
      submitLabel={submitLabel}
      cancelLabel={intl.formatMessage(sm.cancel)}
      problemMessage={(problem) => ({ fields: { name: intl.formatMessage(saveProblem(problem)) } })}
      onSubmit={async ({ name }) => {
        await onSave(name.trim())
        onClose()
      }}
      onClose={onClose}
    >
      <form.AppField
        name="name"
        validators={{ onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(sm.nameRequired)) }}
      >
        {(field) => (
          <field.TextField
            label={intl.formatMessage(sm.name)}
            required
            hint={hint}
            maxLength={200}
            autoComplete="off"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** "Save this search" (flow H3): the current words, filters and order, under a name only the person sees. */
export function SaveSearchDialog({ params, q, onClose }: { params: SearchParams; q: string; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  return (
    <NameDialog
      title={intl.formatMessage(sm.saveTitle)}
      hint={intl.formatMessage(sm.privacy)}
      submitLabel={intl.formatMessage(sm.save)}
      onSave={async (name) => {
        await createSavedSearch({ body: { name, criteria: criteriaOf(params, q) }, throwOnError: true })
        toast.show(intl.formatMessage(sm.saved))
        await queryClient.invalidateQueries({ queryKey: listSavedSearchesQueryKey() })
      }}
      onClose={onClose}
    />
  )
}
