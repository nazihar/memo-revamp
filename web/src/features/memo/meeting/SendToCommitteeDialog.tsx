import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { listForumNamesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { sendMemoToForum } from '@/api/generated/sdk.gen'
import { isProblem } from '@/api/http'
import { atMost, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { refreshPapers } from '@/features/forums/submissions'
import { useTerms } from '@/features/terms/terms'
import { mm } from '../memo-messages'
import { tm, tmt, tmv } from './meeting-messages'

/**
 * "Send to a committee" (board `2-send-a-memo-to-a-committee`, ADR-0086): a submitted memo goes to a committee for
 * discussion while its approvals carry on. The list holds every active committee within the reader's level, by name
 * only; the secretary gets the memo with an optional word.
 */
export function SendToCommitteeDialog({ memoId, onClose }: { memoId: string; onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const committees = useQuery(listForumNamesOptions())
  const form = useAppForm({ defaultValues: { forumId: '', message: '' } })

  const refusal = (problem: unknown): Refusal => {
    if (!isProblem(problem)) return intl.formatMessage(mm.failed)
    if (problem.reason === 'ALREADY_THERE') {
      return { fields: { forumId: intl.formatMessage(tmt.alreadyThere, terms) } }
    }
    if (problem.reason === 'NOT_SUBMITTED') return intl.formatMessage(tm.notSubmitted)
    if (problem.errors?.some((e) => e.field === 'forumId')) {
      return { fields: { forumId: intl.formatMessage(tmt.gone, terms) } }
    }
    return problem.detail ?? intl.formatMessage(mm.failed)
  }

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(tmt.title, terms)}
      description={intl.formatMessage(tmt.lead, terms)}
      submitLabel={intl.formatMessage(tm.send)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      problemMessage={refusal}
      onSubmit={async ({ forumId, message }) => {
        await sendMemoToForum({
          path: { memoId },
          body: { forumId, message: message.trim() || null },
          throwOnError: true,
        })
        toast.show(intl.formatMessage(tmt.sent, terms), 'success')
        onClose()
        await refreshPapers(queryClient)
      }}
      onClose={onClose}
    >
      <form.AppField name="forumId" validators={{ onDynamic: required }}>
        {(field) => (
          <field.ComboboxField
            label={intl.formatMessage(tmt.committee, terms)}
            hint={intl.formatMessage(committees.isError ? tmt.loadFailed : tmt.hint, terms)}
            required
            options={(committees.data ?? []).map((f) => ({
              value: f.id,
              label: intl.formatMessage(tmv.nameWithCode, { name: f.name, code: f.code }),
            }))}
            placeholder={intl.formatMessage(tm.choose)}
            searchLabel={intl.formatMessage(tmt.search, terms)}
            emptyText={intl.formatMessage(tmt.searchEmpty, terms)}
          />
        )}
      </form.AppField>
      <form.AppField name="message" validators={{ onDynamic: atMost(2000) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(tm.message)} optional rows={2} />}
      </form.AppField>
    </FormDialog>
  )
}
