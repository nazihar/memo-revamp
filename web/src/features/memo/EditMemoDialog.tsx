import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getMemoQueryKey,
  getMemoTypeFormOptions,
  listMemoTypesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { updateMemo } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem, PROBLEM } from '@/api/http'
import { useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { cm } from './create/create-messages'
import { dm } from './decide/decide-messages'
import { drm } from './draft/draft-messages'
import { mm } from './memo-messages'
import { memoFormValues, memoRefusal, memoRequestOf } from './memo-form'
import { ClassificationField, SubjectField, TypeDetailsFields, TypeField } from './MemoFields'
import { pm } from './page/page-messages'

/**
 * Edit details (redesign E05 T10, design §10.3): a side sheet on the kit's `FormDialog`, since it holds the type's
 * fields. Subject; the type and the type's details while a draft (another type starts its details afresh); the
 * classification, fixed once the memo was submitted. It sends `If-Match` with the memo's version: when someone changed
 * the memo meanwhile, its alert says so, the memo is read again, and what was typed stays for another try.
 */
export function EditMemoDialog({
  memo,
  focus,
  basics = false,
  onClose,
  onSaved,
}: {
  memo: MemoView
  /**
   * The draft's pencil (the `Draft` board, 2026-12-13): the subject and the classification only, a small dialog; the
   * details stay in the draft's first step and are sent unchanged (none sent).
   */
  basics?: boolean
  /** A detail's key: the focus goes to its field once the type's fields are shown (the draft's "Add", T18). */
  focus?: string
  onClose: () => void
  onSaved: (memo: MemoView) => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const draft = memo.status === 'DRAFT' && !basics
  const [defaultValues] = useState(() => memoFormValues(memo))
  const form = useAppForm({ defaultValues })
  const typeId = useSelector(form.store, (s) => s.values.typeId)
  const types = useQuery(listMemoTypesOptions())
  const type = types.data?.find((t) => t.id === typeId)
  const details = useQuery({
    ...getMemoTypeFormOptions({ path: { id: typeId } }),
    enabled: draft && type?.hasFields === true,
  })
  const fields = draft && type?.hasFields ? (details.data?.fields ?? []) : []
  const focused = useRef(false)
  useEffect(() => {
    if (!focus || focused.current || fields.length === 0) return
    // After the dialog's own first focus, on the field the person asked for.
    const timer = setTimeout(() => {
      const target = Array.from(document.querySelectorAll<HTMLElement>('[data-field]'))
        .find((el) => el.dataset.field === focus)
        ?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, button, [tabindex="0"]')
      if (target) {
        target.focus()
        focused.current = true
      }
    }, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [focus, fields.length])

  const problemMessage = (error: unknown): Refusal => {
    if (isProblem(error) && (error.type === PROBLEM.conflict || error.status === 409 || error.status === 412)) {
      void queryClient.invalidateQueries({ queryKey: getMemoQueryKey({ path: { id: memo.id } }) })
      return intl.formatMessage(dm.conflict)
    }
    return memoRefusal(intl, error)
  }

  return (
    <FormDialog
      form={form}
      side={!basics}
      title={intl.formatMessage(basics ? drm.rename : pm.editDetails)}
      submitLabel={intl.formatMessage(mm.save)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      problemMessage={problemMessage}
      onSubmit={async (values) => {
        const saved = await updateMemo({
          path: { id: memo.id },
          // The memo as the page has it now: after a conflict, the version read again.
          headers: { 'If-Match': `"${memo.version}"` },
          body: memoRequestOf(values, draft ? 'always' : 'never'),
          throwOnError: true,
        })
        onSaved(saved.data)
      }}
      onClose={onClose}
    >
      <SubjectField form={form} />
      {draft ? <TypeField form={form} /> : null}
      <ClassificationField
        form={form}
        locked={!draft && !basics}
        {...(draft || basics ? {} : { hint: intl.formatMessage(cm.classificationFixed) })}
      />
      {fields.length > 0 ? <TypeDetailsFields form={form} fields={fields} /> : null}
    </FormDialog>
  )
}
