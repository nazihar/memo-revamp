import { useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { startResolutionCounter } from '@/api/generated/sdk.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { all, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { newIdempotencyKey } from '@/lib/idempotency'
import { rsm } from './messages'

/**
 * "Set the starting resolution number…" (flow AI, design §1.3): once per committee and period, before the first number,
 * by `forums.manage` with a fresh step-up. Refusals in words: `ALREADY_STARTED`, `FORMAT`, `RANGE`. Opened from the
 * committee page's Decisions tab.
 */
export function StartNumberDialog({
  forumId,
  period,
  onClose,
}: {
  forumId: string
  period: string
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const form = useAppForm({ defaultValues: { period, next: '' } })
  const submit = async ({ period: value, next }: { period: string; next: string }): Promise<Refusal | undefined> => {
    const key = newIdempotencyKey()
    try {
      await withStepUp(() =>
        startResolutionCounter({
          path: { forumId, period: value.trim() },
          body: { next: Number(next) },
          headers: { 'Idempotency-Key': key },
          throwOnError: true,
        }),
      )
      toast.show(intl.formatMessage(rsm.startDone), 'success')
      await queryClient.invalidateQueries({
        predicate: (q) => (q.queryKey[0] as { _id?: string } | undefined)?._id?.includes('Resolution') ?? false,
      })
      onClose()
      return undefined
    } catch (problem) {
      if (problemType(problem) === PROBLEM.stepUpRequired) return intl.formatMessage(rsm.stepUpCancelled)
      if (!isProblem(problem)) return intl.formatMessage(rsm.failed)
      const code = problem.reason ?? problem.errors?.[0]?.code
      if (code === 'ALREADY_STARTED') return intl.formatMessage(rsm.ALREADY_STARTED)
      if (code === 'FORMAT') return { fields: { period: intl.formatMessage(rsm.FORMAT) } }
      if (code === 'RANGE') return { fields: { next: intl.formatMessage(rsm.RANGE) } }
      return intl.formatMessage(rsm.failed)
    }
  }
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(rsm.startTitle)}
      description={intl.formatMessage(rsm.startLead)}
      submitLabel={intl.formatMessage(rsm.startSubmit)}
      cancelLabel={intl.formatMessage(rsm.cancel)}
      onSubmit={submit}
      onClose={onClose}
    >
      <form.AppField name="period" validators={{ onDynamic: required }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(rsm.startPeriod)}
            hint={intl.formatMessage(rsm.startPeriodHint)}
            required
            dir="ltr"
          />
        )}
      </form.AppField>
      <form.AppField
        name="next"
        validators={{
          // Owner feedback 2026-12-19: empty says "Required.", anything else but a whole number from 1 says so.
          onDynamic: all(required, ({ value }) => {
            const n = Number(String(value).trim())
            return Number.isInteger(n) && n >= 1 ? undefined : intl.formatMessage(rsm.RANGE)
          }),
        }}
      >
        {(field) => (
          <field.TextField label={intl.formatMessage(rsm.startNext)} required inputMode="numeric" className="w-48" />
        )}
      </form.AppField>
    </FormDialog>
  )
}
