import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useContext, useEffect, useRef, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getMemoHistoryOptions,
  getMemoHistoryQueryKey,
  getMemoQueryKey,
  listMemoApprovalsQueryKey,
  listMemoForumSubmissionsQueryKey,
  listMemoNotesQueryKey,
  listMyMemosInfiniteQueryKey,
  listMyTasksInfiniteQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  answerTask,
  approveTask,
  askOnTask,
  closeMemo,
  delegateTask,
  discardMemo,
  forwardTask,
  giveOpinion,
  recallMemo,
  recuseFromTask,
  referTask,
  rejectTask,
  resubmitMemo,
  returnTask,
  sendBackTask,
  submitMemo,
  withdrawMemo,
} from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem, PROBLEM } from '@/api/http'
import { Button } from '@/components/ui/button'
import { required, useAppForm, type AppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { ToastContext } from '@/components/ui/toast-context'
import { useSession } from '@/features/auth/session'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { newIdempotencyKey } from '@/lib/idempotency'
import type { NoteDoc } from '../notes/note-doc'
import { referenceOf } from '../memo-fields'
import { rsm } from '../page/restore-messages'
import { useRestoreMemo } from '../page/use-restore'
import { routeProblem } from '../submit/submit-check'
import { NoPlaceLine } from '../signatures/SignatureNote'
import { NextTaskBox } from '../next/NextTaskBox'
import type { NextTaskOffer } from '../next/useNextTask'
import { actionButtons, dialogLeads, dialogTitles, mm, mmv } from '../memo-messages'
import {
  DECISION_RULES,
  REFER_MAX,
  decisionDefaults,
  type DecisionKind,
  type DecisionRule,
  type DecisionValues,
} from './decision-kinds'
import { dm, dmv } from './decide-messages'
import { forgetRemarks, keepRemark, keptRemark } from './remark-drafts'
import { RemarkField } from './RemarkField'
import { useSendComments } from './SendComments'
import { useSigning } from './use-signing'

export type { DecisionKind } from './decision-kinds'

export interface DecisionDialogProps {
  memo: MemoView
  kind: DecisionKind
  onClose: () => void
  /**
   * The change went through: the memo as the server answered. The dialog has said "Done." and refreshed the memo's
   * reads; the caller closes it and decides what opens next.
   */
  onDone: (next: MemoView) => void
  /**
   * T13: "Open my next task after this" in the dialogs that leave the task (design §7, §8), for a memo opened from My
   * tasks. With it the caller says what was done in its own toast ("Approved …. Opening your next task: …"), so the
   * dialog does not say "Done.". Left out where the caller decides what opens next (E04's reading pane).
   */
  nextTask?: NextTaskOffer | undefined
}

/**
 * One memo decision or lifecycle action in the kit's form dialog (E05 design §7): TanStack Form through `useAppForm`,
 * `noValidate`, its mistakes under the fields with the focus on the first, the button never disabled for a mistake, and
 * the server's refusals in the "Not done" alert, keeping what was typed. The `Idempotency-Key` is made when the dialog
 * opens and reused on every retry, through step-up too, so a double submit acts once. A conflict reloads the memo and
 * says so. Closing it keeps the words until the decision is sent (`remark-drafts`). On phones the dialog is the
 * kit's bottom sheet with the action first.
 */
/** The confirm button's colour: the status the action leads to (Reject stays red through `destructive`). */
const TONES: Partial<Record<DecisionKind, 'approve' | 'submit' | 'return'>> = {
  approve: 'approve',
  recommend: 'approve',
  submit: 'submit',
  resubmit: 'submit',
  return: 'return',
}

export function DecisionDialog({ memo, kind, onClose, onDone, nextTask }: DecisionDialogProps) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const toast = useContext(ToastContext)
  const withStepUp = useWithStepUp()
  const { restore } = useRestoreMemo()
  const [key] = useState(() => newIdempotencyKey())
  const person = useSession().data?.user?.id
  // What was typed the last time this dialog was open and not sent: it closes without losing a word (item 16).
  const [kept] = useState(() => keptRemark(person, memo, kind))
  const remarkDoc = useRef<NoteDoc | null>(kept?.doc ?? null)
  const form = useAppForm<DecisionValues>({ defaultValues: kept?.values ?? decisionDefaults(memo) })
  const sent = useRef(false)
  const rule = DECISION_RULES[kind]
  // The comments ticked to go with it (item 2): none until the person ticks them, kept with the words.
  const [chosen, setChosen] = useState<readonly string[]>(kept?.comments ?? [])
  const comments = useSendComments({
    memoId: memo.id,
    documentVersion: memo.document?.number,
    enabled: rule.comments === true,
    chosen,
    onChosen: setChosen,
  })
  useEffect(() => {
    const keep = () => {
      if (sent.current) return
      keepRemark(person, memo, kind, { values: form.state.values, doc: remarkDoc.current, comments: chosen })
    }
    keep()
    const { unsubscribe } = form.store.subscribe(keep)
    return unsubscribe
  }, [form, person, memo, kind, chosen])
  const offer = rule.leavesTask ? nextTask : undefined
  const signing = useSigning(memo.id, kind === 'approve')

  const send = async (value: DecisionValues): Promise<MemoView> => {
    const headers = { 'Idempotency-Key': key }
    const text = value.remark.trim() || undefined
    // A note-sheet remark goes as the note; its plain text is what the workflow keeps.
    const doc = remarkDoc.current
    const body = rule.rich && doc && text ? { remarkBody: doc as never } : { remark: text }
    const decision = comments.ids.length ? { ...body, commentIds: comments.ids } : body
    const memoPath = { path: { id: memo.id }, headers, throwOnError: true as const }
    const taskPath = { path: { taskId: memo.myTask?.id ?? '' }, headers, throwOnError: true as const }
    const to = value.person?.id ?? ''
    switch (kind) {
      case 'approve': {
        const signatureId = await signing.settle()
        return (await withStepUp(() => approveTask({ ...taskPath, body: { ...decision, signatureId } }))).data
      }
      case 'recommend':
        // A review step's positive action is Recommend; the server records which one it was.
        return (await withStepUp(() => approveTask({ ...taskPath, body: decision }))).data
      case 'return':
        return (await returnTask({ ...taskPath, body: decision })).data
      case 'reject':
        return (await rejectTask({ ...taskPath, body: decision })).data
      case 'sendBack':
        return (await sendBackTask({ ...taskPath, body: { targetStepId: value.step, remark: text } })).data
      case 'forward':
        return (await forwardTask({ ...taskPath, body: { to, remark: text } })).data
      case 'delegate':
        return (await delegateTask({ ...taskPath, body: { to, remark: text } })).data
      case 'ask':
        return (await askOnTask({ ...taskPath, body: { to, remark: text } })).data
      case 'refer':
        return (await referTask({ ...taskPath, body: { to: value.people.map((p) => p.id), remark: text } })).data
      case 'answer':
        return (await answerTask({ ...taskPath, body })).data
      case 'opinion':
        return (await giveOpinion({ ...taskPath, body })).data
      case 'recuse':
        return (await recuseFromTask({ ...taskPath, body })).data
      case 'submit':
        return (await submitMemo({ ...memoPath, body })).data
      case 'resubmit':
        return (await resubmitMemo({ ...memoPath, body })).data
      case 'withdraw':
        return (await withdrawMemo({ ...memoPath, body })).data
      case 'recall':
        return (await recallMemo({ ...memoPath, body })).data
      case 'discard':
        return (await discardMemo(memoPath)).data
      case 'close':
        return (await closeMemo({ ...memoPath, body })).data
    }
  }

  const confirm = async (value: DecisionValues): Promise<Refusal | undefined> => {
    let next: MemoView
    try {
      next = await send(value)
    } catch (problem) {
      const unsigned = signing.refusal(problem)
      if (unsigned !== undefined) return unsigned
      return refusalOf(intl, queryClient, memo, rule, problem)
    }
    sent.current = true
    forgetRemarks(person, memo, kind)
    if (kind === 'discard') {
      toast?.show(intl.formatMessage(rsm.discarded), 'success', [
        { label: intl.formatMessage(rsm.undo), onClick: () => void restore(memo.id) },
      ])
    } else if (!offer) toast?.show(intl.formatMessage(mm.done), 'success')
    void refreshAfterDecision(queryClient, next)
    onDone(next)
    return undefined
  }

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(dialogTitles[kind], { reference: referenceOf(intl, memo.reference) })}
      description={intl.formatMessage(dialogLeads[kind], { number: memo.document?.number ?? 0 })}
      submitLabel={intl.formatMessage(signing.adding ? dm.saveAndApprove : actionButtons[kind])}
      waiting={signing.waiting}
      cancelLabel={intl.formatMessage(kind === 'discard' ? dm.keepIt : mm.cancel)}
      destructive={rule.destructive}
      {...(TONES[kind] ? { tone: TONES[kind] } : {})}
      onSubmit={confirm}
      // Nothing is lost by closing: the words are kept (`remark-drafts`).
      asksBeforeClosing={false}
      onClose={onClose}
    >
      {kind === 'answer' || kind === 'opinion' ? <AskedQuote memoId={memo.id} kind={kind} /> : null}
      {rule.target === 'step' ? <StepField form={form} memo={memo} /> : null}
      {rule.target === 'person' ? <PersonField form={form} /> : null}
      {rule.target === 'people' ? <PeopleField form={form} /> : null}
      <RemarkField
        form={form}
        kind={kind}
        {...(kept?.doc ? { initial: kept.doc } : {})}
        onDoc={(doc) => {
          remarkDoc.current = doc
        }}
      />
      {signing.part}
      {kind === 'submit' || kind === 'resubmit' ? <NoPlaceLine memo={memo} /> : null}
      {comments.part}
      {offer ? <NextTaskBox offer={offer} /> : null}
    </FormDialog>
  )
}

type Form = AppForm<DecisionValues>

/** Send back's step: the steps already done this round, which grow with the route (a Combobox, E02 design §5). */
function StepField({ form, memo }: { form: Form; memo: MemoView }) {
  const intl = useIntl()
  return (
    <form.AppField name="step" validators={{ onDynamic: required }}>
      {(field) => (
        <field.ComboboxField
          label={intl.formatMessage(mm.sendBackTo)}
          required
          options={memo.sendBackTargets.map((t) => ({
            value: t.stepId,
            label: intl.formatMessage(mmv.sendBackTarget, { step: t.name ?? '', name: t.holder.name }),
          }))}
          searchLabel={intl.formatMessage(mm.searchSteps)}
          emptyText={intl.formatMessage(mm.noSteps)}
        />
      )}
    </form.AppField>
  )
}

/** Forward, Delegate and Ask: one person from the directory. */
function PersonField({ form }: { form: Form }) {
  const intl = useIntl()
  return (
    <form.AppField name="person" validators={{ onDynamic: required }}>
      {(field) => (
        <field.CustomField label={intl.formatMessage(mm.handTo)} required>
          {(p) => (
            <PeoplePicker
              id={p.id}
              kind="user"
              value={field.state.value ?? undefined}
              invalid={Boolean(p['aria-invalid'])}
              {...(p['aria-describedby'] ? { describedBy: p['aria-describedby'] } : {})}
              onChange={(next) => {
                field.handleChange(next ?? null)
                field.handleBlur()
              }}
            />
          )}
        </field.CustomField>
      )}
    </form.AppField>
  )
}

/** Ask for opinions: up to ten people, each removable, with how many are chosen. */
function PeopleField({ form }: { form: Form }) {
  const intl = useIntl()
  return (
    <form.AppField name="people" validators={{ onDynamic: required }}>
      {(field) => {
        const people = field.state.value
        const add = (next: Picked | undefined) => {
          if (next && !people.some((x) => x.id === next.id) && people.length < REFER_MAX) {
            field.handleChange([...people, next])
          }
          field.handleBlur()
        }
        return (
          <div className="flex flex-col gap-2">
            <field.CustomField
              label={intl.formatMessage(mm.referTo)}
              required
              hint={intl.formatMessage(dmv.chosen, { count: people.length, max: REFER_MAX })}
            >
              {(p) => (
                <PeoplePicker
                  id={p.id}
                  kind="user"
                  invalid={Boolean(p['aria-invalid'])}
                  {...(p['aria-describedby'] ? { describedBy: p['aria-describedby'] } : {})}
                  onChange={add}
                />
              )}
            </field.CustomField>
            {people.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {people.map((person) => (
                  <li key={person.id} className="flex items-center gap-1 rounded-md border ps-2 text-sm">
                    {person.label}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={intl.formatMessage(mmv.routeRemove, { name: person.label })}
                      onClick={() => {
                        field.handleChange(people.filter((x) => x.id !== person.id))
                      }}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )
      }}
    </form.AppField>
  )
}

/**
 * The question an answer replies to, or the request an opinion is given on (the `MemoDialogs` board): the latest Ask
 * or Ask for opinions of this round that named the reader, from the history the page already reads.
 */
function AskedQuote({ memoId, kind }: { memoId: string; kind: 'answer' | 'opinion' }) {
  const intl = useIntl()
  const me = useSession().data?.user?.id
  const history = useQuery(getMemoHistoryOptions({ path: { id: memoId } }))
  const wanted = kind === 'answer' ? 'ASK' : 'REFER'
  const asked = history.data
    ?.find((round) => round.current)
    ?.actions.filter((a) => a.kind === wanted && a.remark && (!me || a.to.some((t) => t.id === me)))
    .at(-1)
  if (!asked?.remark) return null
  return (
    <figure className="flex flex-col gap-1 rounded-md border bg-muted/40 px-3 py-2 text-sm">
      <figcaption className="text-muted-foreground">
        {intl.formatMessage(kind === 'answer' ? dmv.asked : dmv.askedOpinions, {
          name: asked.actor.name,
          time: intl.formatDate(asked.occurredAt, { dateStyle: 'medium', timeStyle: 'short' }),
        })}
      </figcaption>
      <blockquote className="whitespace-pre-line">{asked.remark}</blockquote>
    </figure>
  )
}

/**
 * The server's refusal in words for the dialog (design §7; no page toasts): a mistake in a field under that field,
 * anything else in the "Not done" alert. A conflict (409, or 412 for a stale version) reloads the memo.
 */
function refusalOf(
  intl: IntlShape,
  queryClient: QueryClient,
  memo: MemoView,
  rule: DecisionRule,
  problem: unknown,
): Refusal {
  if (!isProblem(problem)) return intl.formatMessage(mm.failed)
  if (problem.type === PROBLEM.stepUpRequired) return intl.formatMessage(dm.stepUpCancelled)
  if (problem.reason === 'DOCUMENT_BEING_EDITED') return intl.formatMessage(mm.beingEdited)
  if (problem.type === PROBLEM.conflict || problem.status === 409 || problem.status === 412) {
    void queryClient.invalidateQueries({ queryKey: getMemoQueryKey({ path: { id: memo.id } }) })
    return intl.formatMessage(dm.conflict)
  }
  if (problem.errors?.length) {
    const sentences: string[] = []
    const fields: Record<string, string> = {}
    for (const e of problem.errors) {
      if (e.code === 'doa-missing') sentences.push(e.message)
      else if (e.field === 'document') sentences.push(intl.formatMessage(mm.documentRequired))
      else if (e.field === 'route' && e.code === 'empty') sentences.push(intl.formatMessage(mm.routeRequired))
      else if (e.field.startsWith('route')) sentences.push(routeProblem(intl, memo, e))
      else if (e.field === 'remark' || e.field === 'remarkBody') fields.remark = e.message
      else if (e.field === 'to' && rule.target === 'people') fields.people = e.message
      else if (e.field === 'to' && rule.target === 'person') fields.person = e.message
      else if (e.field === 'targetStepId') fields.step = e.message
      else sentences.push(e.message)
    }
    const message = [...new Set(sentences)].join(' ')
    return { fields, ...(message ? { message } : {}) }
  }
  return problem.detail ?? intl.formatMessage(mm.failed)
}

/** After a decision: the memo as the server answered, and the reads it changes (its history, notes, the inbox lists). */
async function refreshAfterDecision(queryClient: QueryClient, next: MemoView): Promise<void> {
  const id = next.id
  queryClient.setQueryData(getMemoQueryKey({ path: { id } }), next)
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: getMemoHistoryQueryKey({ path: { id } }) }),
    queryClient.invalidateQueries({ queryKey: listMemoNotesQueryKey({ path: { id } }) }),
    queryClient.invalidateQueries({ queryKey: listMemoApprovalsQueryKey({ path: { id } }) }),
    queryClient.invalidateQueries({ queryKey: listMemoForumSubmissionsQueryKey({ path: { memoId: id } }) }),
    queryClient.invalidateQueries({ queryKey: listMyTasksInfiniteQueryKey({ query: { limit: 25 } }) }),
    queryClient.invalidateQueries({ queryKey: listMyMemosInfiniteQueryKey({ query: { box: 'sent', limit: 25 } }) }),
    queryClient.invalidateQueries({ queryKey: [{ _id: 'queryMyMemos' }] }),
  ])
}
