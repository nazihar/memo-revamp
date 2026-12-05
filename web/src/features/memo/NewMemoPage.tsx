import { useSelector } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { FileText, Link2, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { getMemoOptions, getMemoTypeFormOptions, listMemoTypesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { createMemo } from '@/api/generated/sdk.gen'
import type { MemoRequest, MemoTypeOption, MemoView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { formatFormError, required, useAppForm, type Refusal } from '@/components/ui/form'
import { newIdempotencyKey } from '@/lib/idempotency'
import { cn } from '@/lib/utils'
import { cm, cmLegacy } from './create/create-messages'
import { referenceOf } from './memo-fields'
import { mm } from './memo-messages'
import { memoFormValues, memoRefusal, memoRequestOf, useTypeChange, type MemoForm } from './memo-form'
import { ClassificationField, SubjectField, TypeDetailsFields } from './MemoFields'
import { MemoTypeChooser } from './MemoTypeChooser'

/** A memo that can be followed up: numbered and readable, never a draft or a discarded one (X5). */
function followable(memo: MemoView): boolean {
  return memo.status !== 'DRAFT' && memo.status !== 'DISCARDED'
}

/**
 * `/memos/new` (redesign E05 T10, design §10.2, the `NewMemo` board): a `FormPage` of 760 px at most. The type first
 * (card choices up to six, a list above that), then subject and classification, then the type's own fields (ADR-0043);
 * "From draft to decision" beside it. A draft saves with required details still empty; submit checks them. The draft
 * opens next, for the document and the approvers.
 *
 * `?followsUp={id}` (X5) names that memo above the form with Remove, chooses its type, and sends `followsUpId`, so the
 * draft is created with its FOLLOWS_UP link in the same transaction. A memo that cannot be followed up says so in an
 * alert and the form stays.
 */
export function NewMemoPage({ followsUp }: { followsUp?: string }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const types = useQuery(listMemoTypesOptions())
  const form = useAppForm({ defaultValues: memoFormValues() })
  const changeType = useTypeChange(form)
  // One key per draft: a double click creates one draft; a refusal (nothing created) starts a new key.
  const [key, setKey] = useState(() => newIdempotencyKey())

  const typeId = useSelector(form.store, (s) => s.values.typeId)
  const type = types.data?.find((t) => t.id === typeId)
  const details = useQuery({ ...getMemoTypeFormOptions({ path: { id: typeId } }), enabled: type?.hasFields === true })
  const fields = type?.hasFields ? (details.data?.fields ?? []) : []

  const followed = useQuery({
    ...getMemoOptions({ path: { id: followsUp ?? '' } }),
    enabled: followsUp !== undefined,
    retry: false,
  })

  // Until the person picks one: the followed memo's type, else the first active type.
  const first = types.data?.[0]?.id
  useEffect(() => {
    if (typeId === '' && first) form.setFieldValue('typeId', first, { dontUpdateMeta: true })
  }, [typeId, first, form])
  const chosen = useRef(false)
  const followedType = followed.data?.type.id
  useEffect(() => {
    if (chosen.current || !followedType || !types.data?.some((t) => t.id === followedType)) return
    chosen.current = true
    if (form.getFieldValue('typeId') !== followedType) {
      form.setFieldValue('typeId', followedType, { dontUpdateMeta: true })
      changeType(followedType)
    }
  }, [followedType, types.data, form, changeType])

  const removeFollowUp = () => {
    setKey(newIdempotencyKey())
    // The same page with what was typed: not a leave, so the unsaved-changes guard does not ask.
    void navigate({ to: '/memos/new', search: {}, replace: true, ignoreBlocker: true })
  }

  const problemMessage = (error: unknown): Refusal => {
    // A refusal created nothing, so the next try may use a new key.
    if (isProblem(error) && error.status !== undefined && error.status < 500) setKey(newIdempotencyKey())
    return followUpRefusal(intl, error, followsUp) ?? memoRefusal(intl, error)
  }

  return (
    <section aria-labelledby="new-memo-title">
      <PageHeader
        title={<span id="new-memo-title">{intl.formatMessage(mm.createTitle)}</span>}
        description={intl.formatMessage(cm.lead)}
      />
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex max-w-[47.5rem] min-w-0 flex-[999_1_32rem] flex-col gap-5">
          {followsUp ? (
            <FollowsUpBanner memo={followed.data} failed={followed.isError} onRemove={removeFollowUp} />
          ) : null}
          <FormPage
            form={form}
            submitLabel={intl.formatMessage(mm.create)}
            discard={false}
            problemMessage={problemMessage}
            actions={
              <>
                <p className="me-auto self-center text-xs text-muted-foreground">{intl.formatMessage(cm.savedNote)}</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void navigate({ to: '/inbox', search: { tab: 'drafts' } })}
                >
                  {intl.formatMessage(mm.cancel)}
                </Button>
              </>
            }
            onSubmit={async (values) => {
              const body: MemoRequest = memoRequestOf(values, 'filled')
              if (followsUp) body.followsUpId = followsUp
              const created = await createMemo({ headers: { 'Idempotency-Key': key }, body, throwOnError: true })
              await navigate({ to: '/memos/$memoId', params: { memoId: created.data.id } })
            }}
          >
            <div className="flex flex-col gap-5">
              <TypeChoice form={form} types={types.data} onChange={changeType} />
              {type?.template ? (
                <p role="note" className="-mt-2 flex items-center gap-2 text-[0.8125rem] text-muted-foreground">
                  <FileText aria-hidden="true" className="size-3.5 shrink-0" />
                  {intl.formatMessage(cmLegacy.template, { type: type.name })}
                </p>
              ) : null}
              <div className="flex flex-col gap-4 border-t pt-5">
                <SubjectField form={form} hint={intl.formatMessage(cm.subjectHint)} />
                <ClassificationField form={form} className="max-w-[22.5rem]" />
              </div>
              {fields.length > 0 && type ? (
                <div className="border-t pt-5">
                  <fieldset className="flex min-w-0 flex-col gap-4">
                    <legend className="text-sm font-semibold">
                      {intl.formatMessage(cmLegacy.details, { type: type.name })}
                    </legend>
                    <p className="-mt-3 text-[0.8125rem] text-muted-foreground">
                      {intl.formatMessage(cmLegacy.detailsLead)}
                    </p>
                    <TypeDetailsFields form={form} fields={fields} columns />
                  </fieldset>
                </div>
              ) : null}
            </div>
          </FormPage>
        </div>
        <NextSteps type={type} />
      </div>
    </section>
  )
}

/** The create's refusals of the follow-up (T5): a memo that cannot be read or found, and a draft or discarded one. */
const FOLLOW_UP_CODES = new Set(['LINK_TARGET_UNREADABLE', 'FOLLOW_UP_TARGET_STATE'])

/**
 * The create's refusal of the follow-up (X5: a draft, a discarded memo, one the person cannot read and one that does not
 * exist all read the same), or undefined when the refusal is about something else.
 */
function followUpRefusal(intl: IntlShape, error: unknown, followsUp: string | undefined): Refusal | undefined {
  if (!followsUp || !isProblem(error)) return undefined
  const about = (e: { field: string; code?: string }) =>
    e.field === 'followsUpId' || (e.code !== undefined && FOLLOW_UP_CODES.has(e.code))
  const aboutFollowUp = error.errors?.some(about) ?? false
  if (!aboutFollowUp && error.status !== 404) return undefined
  const others = (error.errors ?? []).filter((e) => !about(e))
  return {
    message: intl.formatMessage(cm.followsUpRefused),
    fields: Object.fromEntries(others.map((e) => [e.field, e.message])),
  }
}

/** The memo type: card choices or a list (`MemoTypeChooser`, whose props other features rely on), as a form field. */
function TypeChoice({
  form,
  types,
  onChange,
}: {
  form: MemoForm
  types: MemoTypeOption[] | undefined
  onChange: (typeId: string) => void
}) {
  const intl = useIntl()
  return (
    <form.AppField name="typeId" validators={{ onDynamic: required }}>
      {(field) =>
        // Only once the types are known: how many there are decides between choices and a list.
        types ? (
          <div
            data-slot="field"
            data-invalid={field.state.meta.errors.length > 0 ? '' : undefined}
            className="flex flex-col"
          >
            <MemoTypeChooser
              types={types}
              value={field.state.value}
              onChange={(next) => {
                if (next === field.state.value) return
                field.handleChange(next)
                onChange(next)
              }}
              {...(field.state.meta.errors.length > 0
                ? { error: formatFormError(intl, field.state.meta.errors[0]) }
                : {})}
            />
          </div>
        ) : null
      }
    </form.AppField>
  )
}

/** "Follows up {reference} · {subject}" with Remove; a memo that cannot be followed up says so instead. */
function FollowsUpBanner({
  memo,
  failed,
  onRemove,
}: {
  memo: MemoView | undefined
  failed: boolean
  onRemove: () => void
}) {
  const intl = useIntl()
  const refused = failed || (memo !== undefined && !followable(memo))
  if (!memo && !refused) return null
  const remove = (
    <Button type="button" variant="ghost" size="sm" className="col-start-3 row-span-2 row-start-1" onClick={onRemove}>
      {intl.formatMessage(cm.followsUpRemove)}
    </Button>
  )
  if (refused || !memo) {
    return (
      <Alert variant="destructive" className="has-[>svg]:grid-cols-[auto_1fr_auto]">
        <TriangleAlert aria-hidden="true" />
        <AlertTitle>{intl.formatMessage(cm.followsUpRefused)}</AlertTitle>
        {remove}
      </Alert>
    )
  }
  return (
    <Alert role="note" className="has-[>svg]:grid-cols-[auto_1fr_auto] items-center">
      <Link2 aria-hidden="true" />
      <AlertDescription className="text-foreground">
        {intl.formatMessage(cm.followsUp, { reference: referenceOf(intl, memo.reference), subject: memo.subject })}
      </AlertDescription>
      {remove}
    </Alert>
  )
}

/** "From draft to decision" (the board's aside): the four steps, the last as the type numbers its memos. */
function NextSteps({ type }: { type: MemoTypeOption | undefined }) {
  const intl = useIntl()
  const steps = [
    [cm.stepDetails, cm.stepDetailsText],
    [cm.stepDocument, cm.stepDocumentText],
    [cm.stepApprovers, cm.stepApproversText],
    [cm.stepSubmit, type?.numberingMoment === 'ON_APPROVAL' ? cm.stepSubmitOnApproval : cm.stepSubmitOnSubmit],
  ] as const
  return (
    <aside
      aria-labelledby="new-memo-steps"
      className="flex max-w-80 min-w-0 flex-[1_1_16rem] flex-col gap-3 rounded-lg border bg-card px-4 py-3.5"
    >
      <h2 id="new-memo-steps" className="text-sm font-semibold">
        {intl.formatMessage(cm.steps)}
      </h2>
      <ol className="flex flex-col">
        {steps.map(([title, text], i) => (
          <li key={title.id} className="flex gap-2.5">
            <div aria-hidden="true" className="flex w-5 shrink-0 flex-col items-center">
              <span
                className={cn(
                  'inline-flex size-5 items-center justify-center rounded-full text-[0.6875rem] font-semibold',
                  i === 0 ? 'bg-primary text-primary-foreground' : 'border-[1.5px] border-border text-muted-foreground',
                )}
              >
                {intl.formatNumber(i + 1)}
              </span>
              {i < steps.length - 1 ? <span className="my-0.5 min-h-3 w-0.5 flex-1 bg-border" /> : null}
            </div>
            <div className="flex min-w-0 flex-col gap-px pb-3">
              <span className={cn('text-[0.8125rem] font-medium', i > 0 && 'text-muted-foreground')}>
                {intl.formatMessage(title)}
              </span>
              <span className="text-xs text-muted-foreground">{intl.formatMessage(text)}</span>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  )
}
