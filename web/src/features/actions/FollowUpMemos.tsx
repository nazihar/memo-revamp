import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { FileText, Lock } from 'lucide-react'
import { useSelector } from '@tanstack/react-form'
import { useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getActionEntriesQueryKey,
  getActionQueryKey,
  listClassificationLevelsOptions,
  listMemoTypesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { linkActionMemo, raiseActionMemo, suggestSearch } from '@/api/generated/sdk.gen'
import type { ActionMemoResponse, ActionResponse } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { atMost, formatFormError, FormRefusal, formMessages, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Input } from '@/components/ui/input'
import { useMyAccess } from '@/features/access/access'
import { statusLabels } from '@/features/memo/memo-messages'
import { CardFrame } from '@/features/memo/aside/state-card'
import { MemoTypeChooser } from '@/features/memo/MemoTypeChooser'
import { statusIcon, statusTone } from '@/features/memo/memo-status'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { am } from './messages'
import { actionRefusal, fieldProblems, staleRefusal } from './problems'
import type { Done } from './ActionDialogs'
import { referenceWords } from './words'

type MemoStatus = keyof typeof statusLabels

/** The longest memo subject (the memo's own limit, as the field had). */
const SUBJECT_MAX = 300

const isMemoStatus = (s: string | null | undefined): s is MemoStatus => !!s && s in statusLabels

/** The memo's status in words, when the viewer is given it. */
function MemoStatusBadge({ status }: { status?: string | null }) {
  const intl = useIntl()
  if (!isMemoStatus(status)) return null
  return (
    <Badge tone={statusTone[status]} icon={statusIcon[status]}>
      {intl.formatMessage(statusLabels[status])}
    </Badge>
  )
}

/**
 * The action's follow-up memos (flow AP, design §1.11; a card on the `Action` boards, 2026-12-17): those the viewer reads
 * as a row with the memo's number, subject, how it follows the action and its status, each opening the memo; the others
 * as "A follow-up memo (you do not have access)" with the status only for the verifier and the secretaries. An approved
 * memo on an open action reminds the owner that it is theirs to mark as done.
 */
export function FollowUpMemos({ action }: { action: ActionResponse }) {
  const intl = useIntl()
  const approved = action.memos.some((m) => m.status === 'APPROVED')
  const open = action.status === 'OPEN' || action.status === 'IN_PROGRESS'
  return (
    <CardFrame id="action-memos" title={intl.formatMessage(am.memos)} sub={intl.formatMessage(am.memosSub)}>
      {action.memos.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.memosNone)}</p>
      ) : (
        <ul className="-my-2 flex flex-col divide-y divide-border/60">
          {action.memos.map((m) => (
            <li key={m.memoId}>
              <MemoRow memo={m} />
            </li>
          ))}
        </ul>
      )}
      {approved && open && action.can.markDone ? (
        <p className="rounded-md bg-status-ok-bg px-3 py-2 text-sm text-status-ok-fg">
          {intl.formatMessage(am.memoApprovedNext)}
        </p>
      ) : null}
    </CardFrame>
  )
}

/** One follow-up memo in the card: a file tile, the memo's number and subject (a link), how it follows, its status. */
function MemoRow({ memo: m }: { memo: ActionMemoResponse }) {
  const intl = useIntl()
  const kind = intl.formatMessage(m.kind === 'RAISED' ? am.memoRaisedKind : am.memoLinkedKind)
  return (
    <div className="flex flex-wrap items-center gap-3 py-2.5">
      <span
        aria-hidden="true"
        className="flex size-8.5 shrink-0 items-center justify-center rounded-md bg-muted text-text-2"
      >
        {m.readable ? <FileText className="size-4.5" /> : <Lock className="size-4.5" />}
      </span>
      <span className="flex min-w-0 flex-[1_1_12.5rem] flex-col gap-px">
        {m.readable ? (
          <Link
            to="/memos/$memoId"
            params={{ memoId: m.memoId }}
            className="text-sm font-medium underline-offset-4 hover:underline"
          >
            {intl.formatMessage(am.memoLine, {
              reference: (
                <span className="font-mono text-meta">{m.reference ?? intl.formatMessage(am.memoUnnumbered)}</span>
              ),
              subject: m.subject ?? '',
            })}
          </Link>
        ) : (
          <span className="text-sm">{intl.formatMessage(am.memoHidden)}</span>
        )}
        <span className="text-xs text-muted-foreground">{kind}</span>
      </span>
      <MemoStatusBadge status={m.status} />
    </div>
  )
}

export function MemoLine({ memo: m }: { memo: ActionMemoResponse }) {
  const intl = useIntl()
  const kind = intl.formatMessage(m.kind === 'RAISED' ? am.memoRaisedKind : am.memoLinkedKind)
  if (!m.readable) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2.5 text-sm">
        <Lock aria-hidden="true" className="size-4 shrink-0" />
        <span>{intl.formatMessage(am.memoHidden)}</span>
        <MemoStatusBadge status={m.status} />
      </div>
    )
  }
  const name = intl.formatMessage(am.memoLine, {
    reference: m.reference ?? intl.formatMessage(am.memoUnnumbered),
    subject: m.subject ?? '',
  })
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-3 py-2.5">
      <Link
        to="/memos/$memoId"
        params={{ memoId: m.memoId }}
        className="inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
      >
        <FileText aria-hidden="true" className="size-4 shrink-0" />
        {name}
      </Link>
      <MemoStatusBadge status={m.status} />
      <span className="text-xs text-muted-foreground">{kind}</span>
    </div>
  )
}

/**
 * AP1, "Raise a memo from BRC A9/2026": the memo type (the types the person may create), the subject (the action's title
 * to start with) and the level (the action's, which may be changed; lower only with a confirmation). The draft memo opens
 * next, from the type's template.
 */
export function RaiseMemoDialog({ action, onClose }: { action: ActionResponse; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const terms = useTerms()
  const navigate = useNavigate()
  const types = useQuery(listMemoTypesOptions())
  const levels = useQuery(listClassificationLevelsOptions())
  const access = useMyAccess()
  const clearance = access.data?.clearance.rank ?? 0
  const [key] = useState(() => newIdempotencyKey())
  const [changing, setChanging] = useState(false)
  const form = useAppForm({
    defaultValues: {
      typeId: '',
      subject: action.title,
      classificationId: action.classificationId,
      confirmLowerLevel: false,
    },
  })
  const typeId = useSelector(form.store, (s) => s.values.typeId)
  const level = useSelector(form.store, (s) => s.values.classificationId)

  const first = types.data?.[0]?.id ?? ''
  const chosenType = typeId !== '' ? typeId : first
  const actionLevel = levels.data?.find((l) => l.id === action.classificationId)
  const memoLevel = levels.data?.find((l) => l.id === level)
  const lower = !!actionLevel && !!memoLevel && memoLevel.rank < actionLevel.rank

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.raiseTitle, { reference: referenceWords(intl, action.reference) })}
      description={intl.formatMessage(am.raiseLead)}
      submitLabel={intl.formatMessage(am.raiseSend)}
      cancelLabel={intl.formatMessage(am.cancel)}
      onClose={onClose}
      onSubmit={async (value) => {
        const type = value.typeId !== '' ? value.typeId : first
        if (!type) return { fields: { typeId: intl.formatMessage(formMessages.required) } }
        if (lower && !value.confirmLowerLevel) {
          return { fields: { classificationId: intl.formatMessage(am.fieldLowerLevel) } }
        }
        try {
          const raised = await raiseActionMemo({
            path: { actionId: action.id },
            headers: { 'Idempotency-Key': key },
            body: {
              typeId: type,
              ...(value.subject.trim() ? { subject: value.subject.trim() } : {}),
              ...(value.classificationId !== action.classificationId
                ? { classificationId: value.classificationId }
                : {}),
              ...(lower ? { confirmLowerLevel: true } : {}),
            },
            throwOnError: true,
          })
          // Back on the action from the memo ("Raised from action …"), its page lists the new memo at once (E07 T12).
          queryClient.setQueryData(getActionQueryKey({ path: { actionId: action.id } }), raised.data.action)
          void queryClient.invalidateQueries({ queryKey: getActionEntriesQueryKey({ path: { actionId: action.id } }) })
          await navigate({ to: '/memos/$memoId', params: { memoId: raised.data.memoId } })
          return undefined
        } catch (problem) {
          const fields = Object.fromEntries(
            Object.entries(fieldProblems(intl, problem)).filter(([f]) =>
              ['typeId', 'subject', 'classificationId'].includes(f),
            ),
          )
          return Object.keys(fields).length ? { fields } : actionRefusal(intl, terms, problem)
        }
      }}
    >
      {types.data?.length === 0 ? (
        <p role="alert">{intl.formatMessage(am.raiseNoTypes)}</p>
      ) : types.data ? (
        <form.AppField
          name="typeId"
          validators={{
            // The first type stands chosen until another is: "Required." only when there is none.
            onDynamic: ({ value }) => (value || first ? undefined : formMessages.required),
          }}
        >
          {(field) => (
            <MemoTypeChooser
              required
              types={types.data}
              value={chosenType}
              onChange={(next) => {
                field.handleChange(next)
              }}
              error={formatFormError(intl, field.state.meta.errors[0])}
            />
          )}
        </form.AppField>
      ) : null}
      <form.AppField name="subject" validators={{ onDynamic: atMost(SUBJECT_MAX) }}>
        {(field) => <field.TextField label={intl.formatMessage(am.raiseSubject)} optional />}
      </form.AppField>
      {changing ? (
        <form.AppField name="classificationId">
          {(field) => (
            // The organisation's classification levels: a Combobox (redesign E02 T6c, design §5).
            <field.ComboboxField
              label={intl.formatMessage(am.raiseLevel)}
              options={(levels.data ?? [])
                .filter((l) => l.rank <= clearance || l.id === action.classificationId)
                .map((l) => ({ value: l.id, label: l.name }))}
              searchLabel={intl.formatMessage(am.raiseLevelSearch)}
              emptyText={intl.formatMessage(am.raiseLevelNone)}
              onChoose={() => {
                form.setFieldValue('confirmLowerLevel', false)
              }}
            />
          )}
        </form.AppField>
      ) : (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{intl.formatMessage(am.raiseLevel)}</span>
          <div className="flex flex-wrap items-center gap-3">
            <span>{intl.formatMessage(am.raiseLevelFromAction, { level: actionLevel?.name ?? '' })}</span>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setChanging(true)
              }}
            >
              {intl.formatMessage(am.raiseLevelChange)}
            </Button>
          </div>
        </div>
      )}
      {lower ? (
        <form.AppField name="confirmLowerLevel">
          {(field) => (
            <field.CheckboxField
              label={intl.formatMessage(am.raiseLowerConfirm, { memo: memoLevel.name, action: actionLevel.name })}
            />
          )}
        </form.AppField>
      ) : null}
    </FormDialog>
  )
}

/** Waits [ms] after the last change of [value] before giving it. */
function useSettled(value: string, ms = 300): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => {
      setSettled(value)
    }, ms)
    return () => {
      clearTimeout(t)
    }
  }, [value, ms])
  return settled
}

/**
 * AP3, "Link an existing memo": a search over the memos the person can read (the search suggestions, which apply the
 * memo's read rule), each found memo with its own "Link" button.
 */
export function LinkMemoDialog({
  action,
  onClose,
  onDone,
  onStale,
}: {
  action: ActionResponse
  onClose: () => void
  onDone: Done
  onStale: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const [key] = useState(() => newIdempotencyKey())
  const [q, setQ] = useState('')
  const term = useSettled(q.trim())
  const [busy, setBusy] = useState<string>()
  const [refusal, setRefusal] = useState<string>()
  const refusalRef = useRef<HTMLDivElement>(null)
  const found = useQuery({
    queryKey: ['actions', 'link-suggest', term],
    queryFn: async ({ signal }) => (await suggestSearch({ body: { q: term }, signal, throwOnError: true })).data,
    enabled: term.length >= 2,
  })
  const linked = new Set(action.memos.map((m) => m.memoId))
  const results = (found.data ?? []).filter((r) => !linked.has(r.memoId))

  const link = async (memoId: string) => {
    setBusy(memoId)
    setRefusal(undefined)
    try {
      const next = await linkActionMemo({
        path: { actionId: action.id },
        headers: { 'Idempotency-Key': `${key}-${memoId}` },
        body: { memoId },
        throwOnError: true,
      })
      onDone(next.data, intl.formatMessage(am.linkChosen))
    } catch (problem) {
      const fields = fieldProblems(intl, problem)
      setRefusal(fields.memoId ?? fields.memos ?? actionRefusal(intl, terms, problem))
      if (staleRefusal(problem)) onStale()
      refusalRef.current?.focus()
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(am.linkTitle)}
      size="list"
      footer={
        <Button type="button" variant="outline" onClick={onClose}>
          {intl.formatMessage(am.cancel)}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={intl.formatMessage(am.linkSearch)} hint={intl.formatMessage(am.linkSearchHint)}>
          {(p) => (
            <Input
              {...p}
              type="search"
              name="q"
              value={q}
              className="text-base"
              onChange={(e) => {
                setQ(e.target.value)
              }}
            />
          )}
        </Field>
        <div aria-live="polite">
          {term.length < 2 ? null : found.isPending ? (
            <p className="text-sm text-muted-foreground">{intl.formatMessage(am.linkSearching)}</p>
          ) : results.length === 0 ? (
            <p className="text-sm">{intl.formatMessage(am.linkNone)}</p>
          ) : (
            <ul aria-label={intl.formatMessage(am.linkResults)} className="flex flex-col gap-2">
              {results.map((r) => {
                const name = intl.formatMessage(am.memoLine, {
                  reference: r.number ?? intl.formatMessage(am.memoUnnumbered),
                  subject: r.subject,
                })
                return (
                  <li
                    key={r.memoId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2"
                  >
                    <span className="min-w-0 flex-1">{name}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy !== undefined}
                      aria-label={intl.formatMessage(am.linkChoose, { name })}
                      onClick={() => void link(r.memoId)}
                    >
                      {intl.formatMessage(am.linkButton)}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        {refusal ? (
          <div ref={refusalRef} tabIndex={-1} className="outline-none">
            <FormRefusal sentences={[refusal]} />
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}
