import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getSuggestedActionDueOptions,
  listClassificationLevelsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { isProblem } from '@/api/http'
import { editAction, issueAction, raiseDirectAction, raiseMeetingAction } from '@/api/generated/sdk.gen'
import type { ActionPerson, ActionResponse, ActionWarning, MeetingResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { DatePicker } from '@/components/ui/date-picker'
import { Dialog } from '@/components/ui/dialog'
import { FormRefusal, useAppForm, useFormSubmit, type Refusal } from '@/components/ui/form'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { day, ownerWords } from '../words'
import { Choice, ChoiceGroup } from './Frame'
import { problemOf, useActionSend } from './send'
import { ao } from './messages'
import { ownerChoice, ownerInput } from './owner'
import { ContributorsField, OwnerPicker } from './OwnerPicker'
import { officerFieldProblems, officerRefusal } from './problems'
import { ifMatch, later, refreshActions, todayIso, useNextMeeting } from './shared'

const TITLE_MAX = 200
const DESCRIPTION_MAX = 4000
const CONTEXT_MAX = 2000
const NOTE_MAX = 300
const REASON_MAX = 500

/** Where a new action comes from (design §1.2): a decision (and one of its conditions), an item, the meeting, or none. */
export type RaiseFrom =
  | {
      kind: 'DECISION'
      meeting: MeetingResponse
      itemId: string
      /** "Item 5", for the title. */
      item: string
      decisionId: string
      conditionIndex?: number
      conditionText?: string
    }
  | { kind: 'ITEM'; meeting: MeetingResponse; itemId: string; item: string }
  | { kind: 'MEETING'; meeting: MeetingResponse }
  | { kind: 'DIRECT'; forumId: string; forumName: string }

/** What the form reports when it saved: the action as it is now, and the sentence the page announces. */
export type Saved = (action: ActionResponse, said: string) => void

/**
 * The action form (flow AJ2, design §1.1–§1.3), a side sheet (a tall bottom sheet on phones): what is to be done,
 * details, what the owner is told (with what they will not see), the owner (a person or a position), the people also
 * involved, the due date (by the next meeting, or a date with quick picks), priority and level. Raising: "Save as
 * draft", and once the meeting is held "Save and send to the owner". Editing a draft: the same. Editing a sent action:
 * what may change, with a reason; the owner and the date have their own buttons. Warnings about the people named come
 * in words (OWNER_RECUSED, NOT_CLEARED).
 *
 * On TanStack Form through the kit (redesign E02 T6c): fields' problems under the fields, the rest in the "Not done"
 * alert. It is not `FormDialog`, because Enter and the first button save a draft while "Save and send" is the filled
 * one: FormDialog's filled button is its submit, so Enter would send the action to its owner.
 */
export function ActionForm({
  from,
  action,
  canSend,
  onClose,
  onSaved,
}: {
  /** Raising: where it comes from. */
  from?: RaiseFrom
  /** Editing: the action as it is. */
  action?: ActionResponse
  /** Whether "Save and send to the owner" is offered (raising after the meeting is held, or a direct action). */
  canSend: boolean
  onClose: () => void
  onSaved: Saved
}) {
  const intl = useIntl()
  const terms = useTerms()
  // Raising outside the meeting's window (409 WRONG_STATE) says when actions are raised.
  const s = useActionSend({
    refusalWords: (problem) =>
      !action && from?.kind !== 'DIRECT' && isProblem(problem) && problem.reason === 'WRONG_STATE'
        ? intl.formatMessage(ao.refusedRaiseWindow)
        : officerRefusal(intl, terms, problem),
  })
  const queryClient = useQueryClient()
  const levels = useQuery(listClassificationLevelsOptions())
  const forumId = action?.forumId ?? (from?.kind === 'DIRECT' ? from.forumId : (from?.meeting.forumId ?? ''))
  const meetingId = from && from.kind !== 'DIRECT' ? from.meeting.id : (action?.source.meetingId ?? undefined)
  const next = useNextMeeting(forumId, meetingId ?? undefined)
  const [current, setCurrent] = useState<ActionResponse | undefined>(action)
  const issued = current ? current.status !== 'DRAFT' : false
  // The committee type's default due date (design §1.13 defaultDue), worked out by the server on the business calendar.
  const suggested = useQuery({
    ...getSuggestedActionDueOptions({ path: { forumId } }),
    enabled: Boolean(forumId) && !issued,
    staleTime: 60_000,
  })
  const byWorkingDays =
    suggested.data?.basis === 'WORKING_DAYS' && suggested.data.date && suggested.data.workingDays
      ? { date: suggested.data.date, days: suggested.data.workingDays }
      : undefined
  const direct = current ? current.source.kind === 'DIRECT' : from?.kind === 'DIRECT'
  const condition = from?.kind === 'DECISION' ? from.conditionText : undefined

  const form = useAppForm({
    defaultValues: {
      title: action?.title ?? condition ?? '',
      description: action?.description ?? '',
      context: action?.context ?? condition ?? '',
      sourceNote: action?.source.note ?? '',
      owner: ownerChoice(action?.owner),
      contributors: action?.contributors ?? ([] as ActionPerson[]),
      dueDate: action?.dueDate ?? '',
      priority: action?.priority ?? 'NORMAL',
      classificationId: action?.classificationId ?? '',
      reason: '',
    },
  })
  type Values = typeof form.state.values
  const { ref, submit, busy, notDone } = useFormSubmit(form)
  const [dueMode, setDueMode] = useState<'next' | 'date' | undefined>(action?.dueDate ? 'date' : undefined)
  const dueDate = useSelector(form.store, (state) => state.values.dueDate)
  const [sendKey] = useState(() => newIdempotencyKey())
  const ids = { due: useId(), dueDate: useId() }

  // "By the next meeting" is the first choice when one is planned, unless a date was chosen or the committee type counts
  // working days instead (WORKING_DAYS), whose date is then the first quick pick.
  const mode = dueMode ?? (next && suggested.data?.defaultDue !== 'WORKING_DAYS' ? 'next' : 'date')
  const dueOf = (date: string) => (mode === 'next' ? next?.date : date || undefined)
  const due = dueOf(dueDate)

  const formTitle = current
    ? issued
      ? intl.formatMessage(ao.editIssued, { reference: current.reference ?? '' })
      : intl.formatMessage(ao.editDraft)
    : from?.kind === 'DECISION' && from.conditionIndex != null
      ? intl.formatMessage(ao.newFromCondition, { item: from.item, number: from.conditionIndex + 1 })
      : from?.kind === 'DECISION' || from?.kind === 'ITEM'
        ? intl.formatMessage(ao.newFromItem, { item: from.item })
        : from?.kind === 'MEETING'
          ? intl.formatMessage(ao.newFromMeeting)
          : intl.formatMessage(ao.newDirect, { ...terms, forum: from?.forumName ?? terms.forum })

  const currentRank = levels.data?.find((l) => l.id === current?.classificationId)?.rank
  const levelChoices = (levels.data ?? [])
    .filter((l) => currentRank == null || l.rank >= currentRank)
    .sort((a, b) => a.rank - b.rank)

  const fields = (v: Values) => {
    const common = {
      title: v.title.trim(),
      description: v.description.trim() || null,
      context: v.context.trim() || null,
      contributors: v.contributors.map((c) => c.id),
      priority: v.priority,
      classificationId: v.classificationId || null,
    }
    if (issued) return { ...common, reason: v.reason.trim() }
    return {
      ...common,
      owner: ownerInput(v.owner) ?? null,
      dueDate: dueOf(v.dueDate) ?? null,
      ...(direct ? { sourceNote: v.sourceNote.trim() || null } : {}),
    }
  }

  const SHOWN = ['title', 'description', 'context', 'sourceNote', 'owner', 'contributors', 'dueDate', 'priority']
  const shown = [...SHOWN, 'classificationId', 'reason', 'conditionIndex']

  const save =
    (send: boolean) =>
    async (v: Values): Promise<Refusal | undefined> => {
      // Sending to the owner also needs an owner and a date (a draft does not).
      const missing: Record<string, string> = {}
      if (send && !v.owner.picked) missing.owner = intl.formatMessage(ao.fieldRequiredOwner)
      if (send && !dueOf(v.dueDate)) missing.dueDate = intl.formatMessage(ao.fieldRequiredDue)
      if (Object.keys(missing).length) return { fields: missing }
      const out: { saved?: ActionResponse } = {}
      const refusal = await s.run(shown, async (headers) => {
        if (current) {
          out.saved = (
            await editAction({
              path: { actionId: current.id },
              headers: ifMatch(current),
              body: fields(v),
              throwOnError: true,
            })
          ).data
        } else if (from?.kind === 'DIRECT') {
          out.saved = (
            await raiseDirectAction({ path: { forumId: from.forumId }, headers, body: fields(v), throwOnError: true })
          ).data
        } else if (from) {
          out.saved = (
            await raiseMeetingAction({
              path: { meetingId: from.meeting.id },
              headers,
              body: {
                source: from.kind,
                ...(from.kind !== 'MEETING' ? { itemId: from.itemId } : {}),
                ...(from.kind === 'DECISION'
                  ? {
                      decisionId: from.decisionId,
                      ...(from.conditionIndex != null ? { conditionIndex: from.conditionIndex } : {}),
                    }
                  : {}),
                ...fields(v),
              },
              throwOnError: true,
            })
          ).data
        }
      })
      if (refusal !== undefined || !out.saved) return refusal
      const draft = out.saved
      setCurrent(draft)
      if (!send) {
        await refreshActions(queryClient, draft.id)
        onSaved(draft, intl.formatMessage(issued ? ao.saved : ao.savedDraft, { title: draft.title }))
        return undefined
      }
      // Sending is its own request: a refusal leaves the saved draft, and the form stays open on it with the reason.
      try {
        const sent = await issueAction({
          path: { actionId: draft.id },
          headers: { ...ifMatch(draft), 'Idempotency-Key': sendKey },
          throwOnError: true,
        })
        await refreshActions(queryClient, draft.id)
        onSaved(sent.data, intl.formatMessage(ao.savedSent, { reference: sent.data.reference ?? '' }))
        return undefined
      } catch (problem) {
        await refreshActions(queryClient, draft.id)
        const byField = officerFieldProblems(intl, terms, problem)
        return {
          fields: Object.fromEntries(Object.entries(byField).filter(([f]) => shown.includes(f))),
          message: intl.formatMessage(ao.savedSentNot, { why: officerRefusal(intl, terms, problem) }),
        }
      }
    }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={formTitle}
      side="end"
      form={{
        ref,
        onSubmit: (e) => {
          e.preventDefault()
          void submit(save(false))
        },
      }}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            {intl.formatMessage(ao.cancel)}
          </Button>
          {issued ? (
            <Button type="submit" disabled={busy}>
              {intl.formatMessage(ao.save)}
            </Button>
          ) : (
            <>
              <Button type="submit" variant={canSend ? 'outline' : 'default'} disabled={busy}>
                {intl.formatMessage(ao.saveDraft)}
              </Button>
              {canSend ? (
                <Button type="button" disabled={busy} onClick={() => void submit(save(true))}>
                  {intl.formatMessage(ao.saveSend)}
                </Button>
              ) : null}
            </>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {current?.warnings.length ? <Warnings action={current} /> : null}
        {!canSend && !issued && from && from.kind !== 'DIRECT' ? (
          <p className="text-sm text-muted-foreground">{intl.formatMessage(ao.inMeeting)}</p>
        ) : null}
        <form.AppField
          name="title"
          validators={{
            onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(ao.fieldRequiredTitle)),
          }}
        >
          {(field) => <field.TextField label={intl.formatMessage(ao.title)} required maxLength={TITLE_MAX} />}
        </form.AppField>
        <form.AppField name="description">
          {(field) => (
            <field.TextareaField
              label={intl.formatMessage(ao.description)}
              optionalLabel={intl.formatMessage(ao.optional)}
              rows={3}
              maxLength={DESCRIPTION_MAX}
            />
          )}
        </form.AppField>
        <form.AppField name="context">
          {(field) => (
            <field.TextareaField
              label={intl.formatMessage(ao.context)}
              hint={intl.formatMessage(ao.contextHint)}
              optionalLabel={intl.formatMessage(ao.optional)}
              rows={3}
              maxLength={CONTEXT_MAX}
            />
          )}
        </form.AppField>
        {direct && !issued ? (
          <form.AppField name="sourceNote">
            {(field) => (
              <field.TextField
                label={intl.formatMessage(ao.sourceNote)}
                hint={intl.formatMessage(ao.sourceNoteHint)}
                optionalLabel={intl.formatMessage(ao.optional)}
                maxLength={NOTE_MAX}
              />
            )}
          </form.AppField>
        ) : null}
        {issued ? (
          <p className="text-sm">
            {intl.formatMessage(ao.ownerNow, { owner: ownerWords(intl, current?.owner) ?? '' })}
          </p>
        ) : (
          <form.AppField name="owner">
            {(field) => (
              <OwnerPicker
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                }}
                error={problemOf(intl, field.state.meta.errors)}
              />
            )}
          </form.AppField>
        )}
        <form.AppField name="contributors">
          {(field) => (
            <ContributorsField
              value={field.state.value}
              onChange={(next) => {
                field.handleChange(next)
              }}
              error={problemOf(intl, field.state.meta.errors)}
            />
          )}
        </form.AppField>
        {issued ? null : (
          <form.AppField name="dueDate">
            {(field) => {
              const error = problemOf(intl, field.state.meta.errors)
              return (
                <ChoiceGroup
                  label={intl.formatMessage(ao.due)}
                  describedBy={ids.due}
                  value={mode}
                  onValueChange={setDueMode}
                  error={error}
                  after={
                    <>
                      {mode === 'date' ? (
                        <div className="flex flex-col gap-2 ps-2">
                          <label htmlFor={ids.dueDate} className="text-sm font-medium">
                            {intl.formatMessage(ao.dueDate)}
                          </label>
                          <DatePicker
                            id={ids.dueDate}
                            min={todayIso()}
                            className="w-fit"
                            value={field.state.value}
                            aria-invalid={error ? true : undefined}
                            aria-describedby={ids.due}
                            onChange={(next) => {
                              field.handleChange(next)
                            }}
                          />
                          <div
                            role="group"
                            aria-label={intl.formatMessage(ao.dueQuick)}
                            className="flex flex-wrap gap-2"
                          >
                            {byWorkingDays ? (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                  field.handleChange(byWorkingDays.date)
                                }}
                              >
                                {intl.formatMessage(ao.dueSuggested, { ...terms, days: byWorkingDays.days })}
                              </Button>
                            ) : null}
                            {(
                              [
                                [ao.in2Weeks, { days: 14 }],
                                [ao.in1Month, { months: 1 }],
                                [ao.in3Months, { months: 3 }],
                              ] as const
                            ).map(([label, offset]) => (
                              <Button
                                key={label.id}
                                type="button"
                                variant="outline"
                                onClick={() => {
                                  field.handleChange(later(offset))
                                }}
                              >
                                {intl.formatMessage(label)}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      <p id={ids.due} className="text-xs text-muted-foreground">
                        {due
                          ? intl.formatMessage(ao.dueChosen, { date: day(intl, due) })
                          : intl.formatMessage(ao.dueHint)}
                      </p>
                    </>
                  }
                >
                  {next ? (
                    <Choice value="next">
                      {intl.formatMessage(ao.dueNextMeeting, { date: day(intl, next.date) })}
                    </Choice>
                  ) : null}
                  <Choice value="date">{intl.formatMessage(ao.dueOnDate)}</Choice>
                </ChoiceGroup>
              )
            }}
          </form.AppField>
        )}
        <form.AppField name="priority">
          {(field) => (
            <ChoiceGroup
              label={intl.formatMessage(ao.priority)}
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(next)
              }}
              error={problemOf(intl, field.state.meta.errors)}
              className="flex-row flex-wrap"
            >
              {(['NORMAL', 'HIGH'] as const).map((p) => (
                <Choice key={p} value={p}>
                  {intl.formatMessage(ao[`priority${p}`])}
                </Choice>
              ))}
            </ChoiceGroup>
          )}
        </form.AppField>
        <form.AppField name="classificationId">
          {(field) => (
            <field.CustomField label={intl.formatMessage(ao.level)} hint={intl.formatMessage(ao.levelHint)}>
              {(p) => (
                // The organisation's classification levels: a Combobox (redesign E02 T6c, design §5). "As its source"
                // is the option '' (the server takes the source's level).
                <ComboboxSelect
                  {...p}
                  className="w-fit"
                  value={field.state.value}
                  onValueChange={(chosen) => {
                    if (chosen !== null) field.handleChange(chosen)
                  }}
                  options={[
                    ...(current ? [] : [{ value: '', label: intl.formatMessage(ao.levelSource) }]),
                    ...levelChoices.map((l) => ({ value: l.id, label: l.name })),
                  ]}
                  searchLabel={intl.formatMessage(ao.levelSearch)}
                  emptyText={intl.formatMessage(ao.levelNone)}
                />
              )}
            </field.CustomField>
          )}
        </form.AppField>
        {issued ? (
          <form.AppField
            name="reason"
            validators={{
              onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(ao.fieldRequiredReason)),
            }}
          >
            {(field) => (
              <field.TextareaField
                label={intl.formatMessage(ao.reason)}
                hint={intl.formatMessage(ao.reasonHint)}
                required
                rows={2}
                maxLength={REASON_MAX}
              />
            )}
          </form.AppField>
        ) : null}
        <FormRefusal sentences={notDone} />
      </div>
    </Dialog>
  )
}

/** The people named on the action, by id: the owner and the people involved. */
function namesOf(a: ActionResponse): Map<string, string> {
  const names = new Map<string, string>()
  for (const p of [a.owner?.person, a.owner?.holder, ...a.contributors]) if (p) names.set(p.id, p.name)
  return names
}

/** "S. Chowdhury declared an interest in item 5. They will see this action, but not the item." (flow AJ2), for officers. */
export function Warnings({ action, title }: { action: ActionResponse; title?: string }) {
  const intl = useIntl()
  const names = namesOf(action)
  return (
    <div
      role="note"
      className="rounded-md border border-status-warn-fg/40 bg-status-warn-bg px-3 py-2 text-status-warn-fg"
    >
      <p className="font-medium">{title ?? intl.formatMessage(ao.warnings)}</p>
      <ul className="list-disc ps-5">
        {action.warnings.map((w: ActionWarning) => (
          <li key={`${w.code}-${w.userId}`}>
            {intl.formatMessage(w.code === 'OWNER_RECUSED' ? ao.warnOWNER_RECUSED : ao.warnNOT_CLEARED, {
              name: names.get(w.userId) ?? intl.formatMessage(ao.someone),
            })}
          </li>
        ))}
      </ul>
    </div>
  )
}
