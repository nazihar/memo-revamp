import { useSelector } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { closeAgreedActions } from '@/api/generated/sdk.gen'
import type { ActionReportResponse } from '@/api/generated/types.gen'
import { Checkbox } from '@/components/ui/checkbox'
import { FieldError } from '@/components/ui/field'
import { atMost, formatFormError, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { ao } from './messages'
import { officerRefusal, reasonWords } from './problems'
import { refreshActions } from './shared'

const REMARK_MAX = 2000

/**
 * "Close what the committee agreed" (flow AM2, design §1.9; a dialog from the report's toolbar on the `ActionReport`
 * boards, 2026-12-17): at the meeting whose agenda carries the report, the verifier ticks the actions proposed to close
 * that the committee agreed, and closes them in one request; each is verified on its own with the remark "Agreed at BRC
 * 4/2026, item 3" (or the one given). The server says who may: the report's `can.closeAgreed`, and each row's
 * `canClose` by the verifier's rule (never the owner, a contributor or anyone recused from the item, and only while the
 * meeting runs, is held or has its minutes approved). Only those rows are offered. When all are closed the dialog closes
 * and the page says so; a refusal that comes back anyway (another verifier was quicker) is said in the dialog's "Not
 * done" alert, with the ones not closed still ticked.
 *
 * The kit's form (owner feedback 2026-12-19): no box ticked is "Required." under the list, its boxes `aria-invalid`
 * and the first one focused; the remark's limit is said, not cut.
 */
export function CloseAgreedDialog({
  report,
  onClose,
  onDone,
}: {
  report: ActionReportResponse
  onClose: () => void
  /** All the ticked actions were closed: [said] is the sentence for the page. */
  onDone: (said: string, count: number) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const queryClient = useQueryClient()
  const errorId = useId()
  const rows = (report.sections.find((s) => s.section === 'TO_CLOSE')?.rows ?? []).filter((r) => r.canClose)
  const [key, setKey] = useState(() => newIdempotencyKey())
  const form = useAppForm({ defaultValues: { actionIds: [] as string[], remark: '' } })
  const count = useSelector(form.store, (s) => s.values.actionIds.length)

  const close = async ({
    actionIds,
    remark,
  }: {
    actionIds: string[]
    remark: string
  }): Promise<Refusal | undefined> => {
    try {
      const { data } = await closeAgreedActions({
        path: { meetingId: report.meetingId },
        headers: { 'Idempotency-Key': key },
        body: { actionIds, ...(remark.trim() ? { remark: remark.trim() } : {}) },
        throwOnError: true,
      })
      setKey(newIdempotencyKey())
      const closed = data.results.filter((r) => r.closed).length
      const failed = data.results.filter((r) => !r.closed)
      await refreshActions(queryClient)
      if (!failed.length) {
        onDone(intl.formatMessage(ao.closedAll, { count: closed }), closed)
        return undefined
      }
      form.setFieldValue(
        'actionIds',
        failed.map((r) => r.actionId),
      )
      const ref = new Map(rows.map((r) => [r.actionId, r.reference]))
      // One line per action not closed: names the form has no field for go to "Not done", as a list.
      return {
        message: intl.formatMessage(ao.closedSome, { closed, failed: failed.length }),
        fields: Object.fromEntries(
          failed.map((r) => [
            `notClosed:${r.actionId}`,
            intl.formatMessage(ao.notSentLine, {
              title: ref.get(r.actionId) ?? r.reference ?? '',
              why: reasonWords(intl, terms, r.reason),
            }),
          ]),
        ),
      }
    } catch (refused) {
      return officerRefusal(intl, terms, refused)
    }
  }

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(ao.closeAgreedTitle)}
      description={intl.formatMessage(ao.closeAgreedHint)}
      submitLabel={intl.formatMessage(ao.closeAgreed, { count })}
      cancelLabel={intl.formatMessage(ao.cancel)}
      onClose={onClose}
      onSubmit={close}
    >
      <form.AppField name="actionIds" validators={{ onDynamic: required }}>
        {(field) => {
          const error = formatFormError(intl, field.state.meta.errors[0])
          const chosen = field.state.value
          return (
            <fieldset
              data-slot="field"
              data-invalid={error ? '' : undefined}
              className="flex flex-col gap-1"
              aria-describedby={error ? errorId : undefined}
            >
              <legend className="sr-only">{intl.formatMessage(ao.closeAgreedTitle)}</legend>
              {rows.map((r) => (
                <label key={r.actionId} className="flex cursor-pointer items-start gap-2.5 py-1 text-sm">
                  <Checkbox
                    className="mt-0.5"
                    checked={chosen.includes(r.actionId)}
                    aria-label={intl.formatMessage(ao.closeAgreedRow, { reference: r.reference })}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    onCheckedChange={(checked) => {
                      field.handleChange(checked ? [...chosen, r.actionId] : chosen.filter((x) => x !== r.actionId))
                    }}
                  />
                  <span>
                    <span className="me-1.5 font-mono text-meta text-text-2">{r.reference}</span>
                    {r.title}
                  </span>
                </label>
              ))}
              <FieldError id={errorId}>{error}</FieldError>
            </fieldset>
          )
        }}
      </form.AppField>
      <form.AppField name="remark" validators={{ onDynamic: atMost(REMARK_MAX) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(ao.closeAgreedRemark)}
            hint={intl.formatMessage(ao.closeAgreedRemarkHint)}
            optional
            rows={3}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
