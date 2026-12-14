import { useSelector } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { ChevronRight, Link2, Lock, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getMemoOptions,
  listClassificationLevelsOptions,
  listMemoTypesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { createMemo } from '@/api/generated/sdk.gen'
import type { MemoRequest, MemoTypeOption, MemoView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { formatFormError, required, useAppForm, type Refusal } from '@/components/ui/form'
import { newIdempotencyKey } from '@/lib/idempotency'
import { cm } from './create/create-messages'
import { referenceOf } from './memo-fields'
import { mm } from './memo-messages'
import { memoFormValues, memoRefusal, memoRequestOf, useTypeChange, type MemoForm } from './memo-form'
import { ClassificationField, SubjectField } from './MemoFields'
import { MemoTypeChooser } from './MemoTypeChooser'

/** A memo that can be followed up: numbered and readable, never a draft or a discarded one (X5). */
function followable(memo: MemoView): boolean {
  return memo.status !== 'DRAFT' && memo.status !== 'DISCARDED'
}

/**
 * `/memos/new` (redesign E05 T10, design §10.2; the `NewMemo` board redrawn on 2026-12-13): one column of 680 px at
 * most that asks only what a draft needs. The type first (cards up to six, each with what the type does; a list above
 * that), then the subject, then the classification as one line (the type's default, with Change), and what comes next
 * on the draft. The type's details are not asked here: they are step 1 of the draft, so they are filled in one place.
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
      <div className="flex max-w-[42.5rem] min-w-0 flex-col gap-5">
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
              <p className="me-auto basis-full self-center text-xs text-muted-foreground sm:basis-auto">
                {intl.formatMessage(cm.savedNote)}
              </p>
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
            const body: MemoRequest = memoRequestOf(values, 'never')
            if (followsUp) body.followsUpId = followsUp
            const created = await createMemo({ headers: { 'Idempotency-Key': key }, body, throwOnError: true })
            await navigate({ to: '/memos/$memoId', params: { memoId: created.data.id } })
          }}
        >
          <div className="flex flex-col gap-7">
            <TypeChoice form={form} types={types.data} onChange={changeType} />
            <SubjectField form={form} hint={intl.formatMessage(cm.subjectHint)} />
            <ClassificationLine form={form} type={type} />
            {type ? <NextOnDraft type={type} /> : null}
          </div>
        </FormPage>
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

/**
 * Classification as one line (the board): the type's default level with Change; Change, or a level already chosen,
 * shows the list (the type's default first, then the levels up to the person's clearance).
 */
function ClassificationLine({ form, type }: { form: MemoForm; type: MemoTypeOption | undefined }) {
  const intl = useIntl()
  const levels = useQuery(listClassificationLevelsOptions())
  const chosen = useSelector(form.store, (s) => s.values.classificationId)
  const [open, setOpen] = useState(false)
  if (open || chosen !== '') return <ClassificationField form={form} className="max-w-[22.5rem]" />
  const named = levels.data?.find((l) => l.id === type?.defaultClassificationId)?.name
  const level = named ?? intl.formatMessage(mm.typeDefault)
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{intl.formatMessage(mm.classification)}</span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-sm font-medium">
          <Lock aria-hidden="true" className="size-3" />
          {level}
        </span>
        {named ? (
          <span className="text-sm text-muted-foreground">{intl.formatMessage(cm.classificationLine)}</span>
        ) : null}
        <Button
          type="button"
          variant="link"
          size="sm"
          aria-label={intl.formatMessage(cm.classificationChangeLabel, { level })}
          onClick={() => {
            setOpen(true)
          }}
        >
          {intl.formatMessage(cm.classificationChange)}
        </Button>
      </div>
    </div>
  )
}

/** "Next, on the draft" (the board): the draft's steps for this type, and where its document comes from. */
function NextOnDraft({ type }: { type: MemoTypeOption }) {
  const intl = useIntl()
  const steps = [
    ...(type.hasFields ? [intl.formatMessage(cm.nextDetails, { type: type.name })] : []),
    intl.formatMessage(cm.nextDocument),
    intl.formatMessage(cm.nextApprovers),
  ]
  const note = !type.template
    ? intl.formatMessage(cm.nextOwnFile)
    : intl.formatMessage(type.hasFields ? cm.nextTemplateDetails : cm.nextTemplate, { type: type.name })
  return (
    <section
      aria-labelledby="new-memo-next"
      className="flex flex-col gap-2.5 rounded-lg border bg-muted/40 px-4 py-3.5"
    >
      <h2 id="new-memo-next" className="text-[0.8125rem] font-medium">
        {intl.formatMessage(cm.next)}
      </h2>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-[0.8125rem]">
        {steps.map((step, i) => (
          <li key={step} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-flex size-5 items-center justify-center rounded-full border-[1.5px] text-[0.6875rem] font-semibold text-muted-foreground"
            >
              {intl.formatNumber(i + 1)}
            </span>
            {step}
            {i < steps.length - 1 ? (
              <ChevronRight aria-hidden="true" className="size-3.5 text-muted-foreground rtl:rotate-180" />
            ) : null}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">{note}</p>
    </section>
  )
}
