import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listMemoTypesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { copyMemo } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Dialog } from '@/components/ui/dialog'
import { LoadingState, SectionError } from '@/components/page/States'
import { formatFormError, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { newIdempotencyKey } from '@/lib/idempotency'
import { mm } from '../memo-messages'
import { MemoTypeChooser } from '../MemoTypeChooser'
import { cpm, cpmv } from './copy-messages'
import { copyNoticeState } from './copy-notice'

/**
 * "Use as a starting point" (owner's update 26): says what the new draft takes over and what it does not, offers the
 * document too, and, when the memo's type is no longer used (or not the person's to use), asks for another. The new
 * draft opens with what could not be copied said at its top (`copy-notice`).
 */
export function CopyMemoDialog({ memo, onClose }: { memo: MemoView; onClose: () => void }) {
  const intl = useIntl()
  const types = useQuery(listMemoTypesOptions())
  const title = intl.formatMessage(cpm.title)
  if (!types.data) {
    return (
      <Dialog
        open
        title={title}
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
      >
        {types.isError ? (
          <SectionError
            title={intl.formatMessage(cpm.typesFailed)}
            correlationId={isProblem(types.error) ? types.error.correlationId : undefined}
            onRetry={() => void types.refetch()}
          />
        ) : (
          <LoadingState rows={2} />
        )}
      </Dialog>
    )
  }
  return <CopyForm memo={memo} types={types.data} onClose={onClose} />
}

function CopyForm({
  memo,
  types,
  onClose,
}: {
  memo: MemoView
  types: Parameters<typeof MemoTypeChooser>[0]['types']
  onClose: () => void
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  // One key per opening: a second click makes no second draft; a refusal made none, so the next try is a new one.
  const [key, setKey] = useState(() => newIdempotencyKey())
  const [typeGone, setTypeGone] = useState(false)
  const askType = typeGone || !types.some((t) => t.id === memo.type.id)
  const form = useAppForm({ defaultValues: { typeId: '', copyDocument: false } })

  const refusal = (problem: unknown): Refusal => {
    if (!isProblem(problem)) return intl.formatMessage(mm.failed)
    if (problem.status !== undefined && problem.status < 500) setKey(newIdempotencyKey())
    const type = problem.errors?.find((e) => e.field === 'typeId')
    if (type) {
      setTypeGone(true)
      return { fields: { typeId: intl.formatMessage(cpm.typeOff) } }
    }
    return problem.detail ?? intl.formatMessage(mm.failed)
  }

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(cpm.title)}
      description={intl.formatMessage(cpm.lead)}
      submitLabel={intl.formatMessage(cpm.create)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      problemMessage={refusal}
      onSubmit={async ({ typeId, copyDocument }) => {
        const { data } = await copyMemo({
          path: { id: memo.id },
          headers: { 'Idempotency-Key': key },
          body: { ...(typeId ? { typeId } : {}), copyDocument },
          throwOnError: true,
        })
        await navigate({
          to: '/memos/$memoId',
          params: { memoId: data.memoId },
          state: copyNoticeState({
            from: memo.reference ?? memo.subject,
            approvers: data.approversLeftOut,
            details: data.detailsLeftOut,
            document: data.documentCopied ? 'copied' : copyDocument ? 'failed' : 'none',
          }),
        })
      }}
      onClose={onClose}
    >
      {askType ? (
        <>
          <p role="note" className="rounded-md bg-status-warn-bg px-3 py-2 text-sm text-status-warn-fg">
            {intl.formatMessage(cpmv.typeGone, { type: memo.type.name })}
          </p>
          <form.AppField name="typeId" validators={{ onDynamic: required }}>
            {(field) => (
              <MemoTypeChooser
                required
                types={types}
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                }}
                {...(field.state.meta.errors.length > 0
                  ? { error: formatFormError(intl, field.state.meta.errors[0]) }
                  : {})}
              />
            )}
          </form.AppField>
        </>
      ) : null}
      {memo.document ? (
        <form.AppField name="copyDocument">
          {(field) => (
            <field.CheckboxField label={intl.formatMessage(cpm.document)} hint={intl.formatMessage(cpm.documentHint)} />
          )}
        </form.AppField>
      ) : null}
    </FormDialog>
  )
}
