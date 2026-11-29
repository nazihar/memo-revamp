import { useIntl } from 'react-intl'
import type { MyRsvpResponse } from '@/api/generated/types.gen'
import { useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { NoteField, RadioField } from '@/features/meetings/declarations/fields'
import { atMost } from '@/features/meetings/declarations/validators'
import { rm, rmv } from './messages'

export const MAX_NOTE = 300

/**
 * "No, I send my apologies" (flow V3): when the member's seat has an alternate, "Your alternate is A. Rahman" with
 * "A. Rahman will attend in my place" (the default) or "Nobody will attend in my place"; a note for the secretary.
 * [onSend] answers a refusal in words (shown in the dialog), or nothing when the apologies are recorded.
 */
export function ApologiesDialog({
  mine,
  onSend,
  onClose,
}: {
  mine: MyRsvpResponse
  onSend: (alternateAttends: boolean, note: string | null) => Promise<string | undefined>
  onClose: () => void
}) {
  const intl = useIntl()
  const alternate = mine.capacity === 'MEMBER' ? mine.alternate : null
  const form = useAppForm<{ alternate: 'yes' | 'no'; note: string }>({
    defaultValues: {
      alternate: (alternate ? mine.answer !== 'APOLOGIES' || mine.alternateAttends : false) ? 'yes' : 'no',
      note: mine.note ?? '',
    },
  })

  return (
    <FormDialog
      large
      form={form}
      title={intl.formatMessage(rm.APOLOGIES)}
      description={alternate ? intl.formatMessage(rmv.yourAlternate, { name: alternate.name }) : undefined}
      submitLabel={intl.formatMessage(rm.sendApologies)}
      cancelLabel={intl.formatMessage(rm.cancel)}
      onSubmit={(value) => onSend(alternate != null && value.alternate === 'yes', value.note.trim() || null)}
      onClose={onClose}
    >
      {alternate ? (
        <form.AppField name="alternate">
          {() => (
            <RadioField
              ariaLabel={intl.formatMessage(rmv.yourAlternate, { name: alternate.name })}
              name="alternate"
              listClassName="flex-col flex-nowrap gap-2"
              itemClassName="gap-3 rounded-md p-1"
              options={[
                { value: 'yes', label: intl.formatMessage(rmv.alternateChoice, { name: alternate.name }) },
                { value: 'no', label: intl.formatMessage(rm.nobodyAttends) },
              ]}
            />
          )}
        </form.AppField>
      ) : null}
      <form.AppField name="note" validators={{ onDynamic: atMost(MAX_NOTE, intl.formatMessage(rm.noteHint)) }}>
        {(field) => (
          <NoteField
            label={intl.formatMessage(rm.noteLabel)}
            optionalLabel={intl.formatMessage(rm.optional)}
            // The hint is the rule; once broken it is the error instead, said once.
            hint={field.state.meta.errors.length ? undefined : intl.formatMessage(rm.noteHint)}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
