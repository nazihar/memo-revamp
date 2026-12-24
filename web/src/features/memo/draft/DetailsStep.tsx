import { useQueryClient } from '@tanstack/react-query'
import { forwardRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { getMemoQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { updateMemo } from '@/api/generated/sdk.gen'
import type { MemoField, MemoView } from '@/api/generated/types.gen'
import { isProblem, PROBLEM } from '@/api/http'
import { useSelector } from '@tanstack/react-form'
import { UnsavedChangesGuard } from '@/components/page/FormPage'
import { Button } from '@/components/ui/button'
import { FormRefusal, useAppForm, useFormSubmit, type Refusal } from '@/components/ui/form'
import { dm as decideMessages } from '../decide/decide-messages'
import { detailText, dm } from '../memo-details'
import { memoFormValues, memoRefusal, memoRequestOf } from '../memo-form'
import { TypeDetailsFields } from '../MemoFields'
import { drm, drmv } from './draft-messages'
import { DraftStep } from './DraftStep'
import { missingFields } from './readiness'

/**
 * Step 1 of the draft (the `Draft` board, 2026-12-13): the type's details. Closed, one line sums them up ("Meghna Agro
 * Ltd. · BDT 250,000,000 · …") or names the fields still needed; open, the type's fields in place with "Save and
 * continue", which saves with gaps: there are no required-field rules while drafting. Submit for approval checks them:
 * pressed with details missing, it opens this step with "Required." under each (owner feedback 2026-12-19). It sends `If-Match` with the memo's version,
 * as Edit details does. The template is filled from these details, so they come before the document.
 */
export const DetailsStep = forwardRef<
  HTMLElement,
  {
    n: number
    view: MemoView
    fields: readonly MemoField[] | undefined
    open: boolean
    /** Submit for approval was pressed with required details missing: each says "Required." under it. */
    checked?: boolean
    /** What Submit for approval found wrong here. */
    problems: readonly string[]
    onToggle: () => void
    onSaved: (memo: MemoView) => void
  }
>(function DetailsStep({ n, view, fields, open, checked = false, problems, onToggle, onSaved }, ref) {
  const intl = useIntl()
  const editable = view.allowedActions.includes('EDIT')
  const missing = missingFields(view, fields)
  const done = fields !== undefined && missing.length === 0
  const values = new Map(view.details.map((d) => [d.key, d]))
  const filled = (fields ?? [])
    .map((f) => values.get(f.key))
    .filter((d) => d !== undefined)
    .map((d) => detailText(intl, d))
    .filter((text) => text.trim() !== '')
  const summary =
    open && editable
      ? intl.formatMessage(drm.detailsLead)
      : missing.length > 0
        ? intl.formatMessage(drmv.detailsNeeded, {
            fields: intl.formatList(missing.map((f) => f.label)),
            count: missing.length,
          })
        : filled.length > 0
          ? filled.join(' · ')
          : intl.formatMessage(drm.detailsNone)

  return (
    <DraftStep
      ref={ref}
      name="details"
      n={n}
      problems={problems}
      title={intl.formatMessage(drmv.detailsTitle, { type: view.type.name })}
      done={done}
      open={open}
      warn={!open && missing.length > 0}
      summary={summary}
      action={
        editable && !open ? (
          <Button variant="outline" aria-expanded={false} onClick={onToggle}>
            {intl.formatMessage(done ? drm.stepEdit : drm.stepFillIn)}
          </Button>
        ) : null
      }
    >
      {view.staleDetails.length > 0 ? (
        <>
          <p role="note" className="rounded-md bg-status-warn-bg p-3 text-sm text-status-warn-fg">
            {intl.formatMessage(dm.stale)}
          </p>
          {/* The values the type dropped stay readable on the draft, as on the memo page's details. */}
          <h3 className="text-sm font-semibold">{intl.formatMessage(dm.noLongerOnForm)}</h3>
          <dl className="grid gap-x-4 gap-y-2.5 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            {view.staleDetails.map((d) => (
              <div key={d.key} className="contents">
                <dt className="text-muted-foreground">{d.label}</dt>
                <dd className="break-words whitespace-pre-line">{detailText(intl, d)}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      {open && editable && fields ? (
        <DetailsForm view={view} fields={fields} checked={checked} onSaved={onSaved} />
      ) : null}
    </DraftStep>
  )
})

function DetailsForm({
  view,
  fields,
  checked,
  onSaved,
}: {
  view: MemoView
  fields: readonly MemoField[]
  checked: boolean
  onSaved: (memo: MemoView) => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const [defaultValues] = useState(() => memoFormValues(view))
  const form = useAppForm({ defaultValues })
  const dirty = useSelector(form.store, (st) => st.isDirty)

  const problemMessage = (error: unknown): Refusal => {
    if (isProblem(error) && (error.type === PROBLEM.conflict || error.status === 409 || error.status === 412)) {
      void queryClient.invalidateQueries({ queryKey: getMemoQueryKey({ path: { id: view.id } }) })
      return intl.formatMessage(decideMessages.conflict)
    }
    return memoRefusal(intl, error)
  }
  const { ref, submit, busy, notDone } = useFormSubmit(form, problemMessage)

  return (
    // One field under another, as wide as a line of text; Save and continue at the start, the note beside it (the
    // `Draft` board): the step reads top to bottom and the button follows the last field.
    <form
      ref={ref}
      noValidate
      className="flex flex-col gap-4 sm:ps-10"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(async (values) => {
          const saved = await updateMemo({
            path: { id: view.id },
            headers: { 'If-Match': `"${view.version}"` },
            body: memoRequestOf(values, 'always'),
            throwOnError: true,
          })
          onSaved(saved.data)
        })
      }}
    >
      <div className="max-w-xl">
        <TypeDetailsFields form={form} fields={fields} requireNow={checked} />
      </div>
      <FormRefusal sentences={notDone} />
      <UnsavedChangesGuard when={dirty && !busy} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button type="submit" disabled={busy}>
          {intl.formatMessage(drm.saveContinue)}
        </Button>
        <p className="text-xs text-muted-foreground">{intl.formatMessage(drm.saveGaps)}</p>
      </div>
    </form>
  )
}
