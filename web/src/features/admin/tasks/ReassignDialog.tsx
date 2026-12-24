// The Reassign dialog of Open tasks (redesign E07 T3, design §4.1, the Tasks boards): who has the task now, a search
// for the new approver with each person found and whether they may take it (X3, said beside them, not only greyed),
// and the reason. People who may not take it cannot be chosen; a refusal still shows in "Not done".
import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { searchDirectoryOptions } from '@/api/generated/@tanstack/react-query.gen'
import { checkReassignCandidates, reassignTask } from '@/api/generated/sdk.gen'
import type { AdminTaskResponse, ReassignCandidate } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Input } from '@/components/ui/input'
import { all, atMost, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { referenceOf } from '@/features/memo/memo-fields'
import { memoTitles, mm } from '@/features/memo/memo-messages'
import { SEARCH_PAUSE_MS } from '@/features/org/directory-search'
import { newIdempotencyKey } from '@/lib/idempotency'
import { tm, tmv } from './tasks-messages'

/** The people a search shows (the check takes at most 20). */
const FOUND = 10

interface Found {
  id: string
  name: string
  position?: string | undefined
}

const WHY = {
  SAME_ASSIGNEE: tm.whySAME_ASSIGNEE,
  INITIATOR_AS_APPROVER: tm.whyINITIATOR_AS_APPROVER,
  ASSIGNEE_IN_ROUND: tm.whyASSIGNEE_IN_ROUND,
  INACTIVE: tm.whyINACTIVE,
  NO_CLEARANCE: tm.whyNO_CLEARANCE,
} as const

const REFUSALS = [
  'ASSIGNEE_NOT_ELIGIBLE',
  'ASSIGNEE_IN_ROUND',
  'INITIATOR_AS_APPROVER',
  'SAME_ASSIGNEE',
  'TASK_NOT_OPEN',
  'WRONG_STATE',
] as const

export function ReassignDialog({
  task,
  onClose,
  onDone,
}: {
  task: AdminTaskResponse
  onClose: () => void
  onDone: () => Promise<unknown>
}) {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const ids = useId()
  const [key] = useState(() => newIdempotencyKey())
  const form = useAppForm({ defaultValues: { person: '', reason: '' } })

  // The search: after a pause in typing, as the directory picker does.
  const [text, setText] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(text.trim())
    }, SEARCH_PAUSE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text])
  const ready = term.length >= 2
  const search = useQuery({
    ...searchDirectoryOptions({ query: { q: term, kind: ['user'], limit: FOUND } }),
    enabled: ready,
  })
  const found: Found[] = ready
    ? (search.data?.users ?? []).map((u) => ({
        id: u.person.id,
        name: u.person.displayName,
        position: u.position ? `${u.position.title} · ${u.position.unitName}` : undefined,
      }))
    : []

  // The one chosen stays in the list when a new search does not find them.
  const [chosen, setChosen] = useState<Found>()
  const shown = chosen && !found.some((f) => f.id === chosen.id) ? [chosen, ...found] : found

  // X3: whether each person shown may take the task, in one call for all of them.
  const candidateIds = shown.map((f) => f.id)
  const check = useQuery({
    queryKey: ['reassign-check', task.taskId, candidateIds],
    queryFn: async ({ signal }) => {
      const answer = await checkReassignCandidates({
        path: { taskId: task.taskId },
        body: { candidateIds },
        signal,
        throwOnError: true,
      })
      return new Map<string, ReassignCandidate>(answer.data.candidates.map((c) => [c.userId, c]))
    },
    enabled: candidateIds.length > 0,
    staleTime: 30_000,
  })

  const typed = text.trim()
  const status =
    typed.length < 2
      ? intl.formatMessage(tm.typeTwo)
      : term !== typed || search.isPending
        ? intl.formatMessage(tm.searching)
        : search.isError
          ? intl.formatMessage(tm.searchFailed)
          : found.length === 0
            ? intl.formatMessage(tm.nobodyFound)
            : undefined

  const s = task.subject
  // A restricted memo keeps its reference in titles, not its title.
  const reference = referenceOf(intl, s.reference)

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(tmv.reassignFor, { reference })}
      description={intl.formatMessage(tm.reassignLead)}
      submitLabel={intl.formatMessage(tm.reassign)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      problemMessage={(problem) => {
        const reason = isProblem(problem) ? problem.reason : undefined
        const known = REFUSALS.find((r) => r === reason)
        return known ? intl.formatMessage(tm[known]) : intl.formatMessage(mm.failed)
      }}
      onSubmit={async ({ person, reason }) => {
        await withStepUp(() =>
          reassignTask({
            path: { taskId: task.taskId },
            headers: { 'Idempotency-Key': key },
            body: { newAssigneeId: person, reason: reason.trim() },
            throwOnError: true,
          }),
        )
        toast.show(intl.formatMessage(mm.done), 'success')
        await onDone()
        onClose()
      }}
      onClose={onClose}
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-muted/50 px-3 py-2 text-sm">
        <dt className="text-muted-foreground">{intl.formatMessage(tm.factMemo)}</dt>
        <dd className="min-w-0" dir="auto">
          {s.restricted ? intl.formatMessage(memoTitles.restricted) : s.title}
        </dd>
        <dt className="text-muted-foreground">{intl.formatMessage(tm.factNowWith)}</dt>
        <dd>
          {task.blocked
            ? intl.formatMessage(tmv.nowWith, {
                name: task.assignee?.name ?? intl.formatMessage(tm.nobody),
                reason: intl.formatMessage(tm[task.blocked]),
              })
            : (task.assignee?.name ?? intl.formatMessage(tm.nobody))}
        </dd>
      </dl>
      <form.AppField
        name="person"
        validators={{ onDynamic: required }}
        listeners={{
          onChange: ({ value }) => {
            // The one chosen stays listed while the search changes.
            setChosen(shown.find((f) => f.id === value))
          },
        }}
      >
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(tm.newAssignee)}
            required
            before={
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-find`} className="text-sm text-muted-foreground">
                  {intl.formatMessage(tm.findPerson)}
                </label>
                <Input
                  id={`${ids}-find`}
                  type="search"
                  autoComplete="off"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value)
                  }}
                />
                <p role="status" className="text-xs text-muted-foreground empty:hidden">
                  {status ?? (check.isPending && candidateIds.length > 0 ? intl.formatMessage(tm.checking) : '')}
                </p>
              </div>
            }
            options={shown.map((f) => {
              const verdict = check.data?.get(f.id)
              const why = verdict?.reason ? WHY[verdict.reason] : undefined
              return {
                value: f.id,
                // Not known yet, or not allowed: cannot be chosen (the reason is said, not only greyed).
                disabled: verdict?.eligible !== true,
                label: f.name,
                detail: (
                  <span className="flex flex-col">
                    {f.position ? <span>{f.position}</span> : null}
                    {verdict ? (
                      <span className={verdict.eligible ? 'text-status-ok-fg' : 'text-muted-foreground'}>
                        {verdict.eligible ? intl.formatMessage(tm.eligible) : why ? intl.formatMessage(why) : ''}
                      </span>
                    ) : null}
                  </span>
                ),
              }
            })}
          />
        )}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(4000)) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(tm.reason)}
            hint={intl.formatMessage(tm.reasonHint)}
            required
            rows={2}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
