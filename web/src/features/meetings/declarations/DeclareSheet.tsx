import { useRef } from 'react'
import { useIntl } from 'react-intl'
import { declareInterest } from '@/api/generated/sdk.gen'
import type { DeclarationResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { newIdempotencyKey } from '@/lib/idempotency'
import { NoteField, RadioField } from './fields'
import { dm, dmv } from './messages'
import { fieldCode, refusal } from './words'

const MAX_NATURE = 1_000

type Intent = DeclarationResponse['intent']

/**
 * "Declare an interest — item 5, Term loan, Delta Textiles" (flow S2): what the interest is, and what the member will do
 * — leave the room (the default, recommended) or ask the chair to decide, with the papers withheld either way until then
 * (ADR-0062). A side sheet, full screen on a phone. The same request keeps its Idempotency-Key, so a retry after a lost
 * answer does not declare twice; a changed request gets a new one.
 */
export function DeclareSheet({
  meetingId,
  itemId,
  name,
  refresh,
  onDone,
  onClose,
}: {
  meetingId: string
  itemId: string
  name: string
  refresh: () => Promise<void>
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const form = useAppForm<{ nature: string; intent: Intent }>({ defaultValues: { nature: '', intent: 'LEAVE' } })
  const sent = useRef<{ key: string; body: string } | null>(null)

  return (
    <FormDialog
      side
      large
      form={form}
      title={intl.formatMessage(dmv.declareTitle, { item: name })}
      description={intl.formatMessage(dm.declareExplain)}
      submitLabel={intl.formatMessage(dm.submit)}
      cancelLabel={intl.formatMessage(dm.cancel)}
      onSubmit={async (value) => {
        const body = { nature: value.nature.trim(), intent: value.intent }
        const json = JSON.stringify(body)
        if (sent.current?.body !== json) sent.current = { key: newIdempotencyKey(), body: json }
        try {
          await declareInterest({
            path: { meetingId, itemId },
            headers: { 'Idempotency-Key': sent.current.key },
            body,
            throwOnError: true,
          })
          toast.show(intl.formatMessage(body.intent === 'LEAVE' ? dm.declaredLeave : dm.declaredAsk), 'success')
          await refresh()
          onDone()
          return undefined
        } catch (problem) {
          const code = fieldCode(problem, 'nature')
          if (code) {
            return { fields: { nature: intl.formatMessage(code === 'LENGTH' ? dm.natureLength : dm.natureRequired) } }
          }
          if (isProblem(problem) && (problem.status === 409 || problem.status === 404)) await refresh()
          return refusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField
        name="nature"
        validators={{
          onDynamic: ({ value }) =>
            !value.trim()
              ? intl.formatMessage(dm.natureRequired)
              : value.trim().length > MAX_NATURE
                ? intl.formatMessage(dm.natureLength)
                : undefined,
        }}
      >
        {() => (
          <NoteField
            label={intl.formatMessage(dm.natureLabel)}
            hint={intl.formatMessage(dm.natureHint)}
            required
            rows={4}
          />
        )}
      </form.AppField>
      <form.AppField name="intent">
        {() => (
          <RadioField
            legend={intl.formatMessage(dm.intentLegend)}
            name="intent"
            className="gap-2"
            listClassName="flex-col flex-nowrap gap-2"
            itemClassName="items-start gap-3 rounded-md p-1"
            radioClassName="mt-1"
            options={(['LEAVE', 'ASK_CHAIR'] as const).map((value) => ({
              value,
              label: (
                <span className="flex flex-col">
                  <span className="font-medium">
                    {value === 'LEAVE' ? (
                      <>
                        {intl.formatMessage(dm.leave)} {intl.formatMessage(dm.recommended)}
                      </>
                    ) : (
                      intl.formatMessage(dm.askChair)
                    )}
                  </span>
                  <span className="text-muted-foreground">
                    {intl.formatMessage(value === 'LEAVE' ? dm.leaveHint : dm.askChairHint)}
                  </span>
                </span>
              ),
            }))}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
