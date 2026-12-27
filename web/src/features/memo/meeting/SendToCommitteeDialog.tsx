import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { getMemoQueryKey, listForumNamesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { sendMemoToForum } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Alert } from '@/components/ui/alert'
import { atMost, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { refreshPapers } from '@/features/forums/submissions'
import { useTerms } from '@/features/terms/terms'
import { mm } from '../memo-messages'
import { committeeField } from './committee-field'
import { tm, tmt, tmv } from './meeting-messages'

type Purpose = 'DISCUSSION' | 'DECISION'

/** The reads that a memo now waiting for a committee changes: its page, its record and the lists it was a task in. */
const WAITING_QUERIES = new Set(['getMemoHistory', 'listMemoNotes', 'listMyTasks', 'queryMyTasks', 'queryMyMemos'])

async function refreshWaiting(queryClient: QueryClient, memoId: string): Promise<void> {
  await Promise.all([
    refreshPapers(queryClient),
    queryClient.invalidateQueries({ queryKey: getMemoQueryKey({ path: { id: memoId } }) }),
    queryClient.invalidateQueries({
      predicate: (query) => WAITING_QUERIES.has((query.queryKey[0] as { _id?: string } | undefined)?._id ?? ''),
    }),
  ])
}

/**
 * "Send to a committee" and "Ask a committee to decide" (board `2-send-a-memo-to-a-committee`, ADR-0086). For
 * discussion, a submitted memo goes to a committee while its approvals carry on. For a decision, the approver whose turn
 * it is says what to decide, and the memo waits for the committee before it comes back to them. The list holds every
 * active committee within the reader's level, by name only. [asks] opens it for the decision alone, from the approver's
 * menu. Where the memo's type names every approver there is nothing to ask for, and it says so.
 */
export function SendToCommitteeDialog({
  memo,
  asks = false,
  onClose,
}: {
  memo: MemoView
  asks?: boolean
  onClose: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const committees = useQuery(listForumNamesOptions())
  const mayAsk = memo.allowedActions.includes('ASK_COMMITTEE')
  const form = useAppForm<{ purpose: Purpose; forumId: string; message: string }>({
    defaultValues: { purpose: asks ? 'DECISION' : 'DISCUSSION', forumId: '', message: '' },
  })
  const deciding = useSelector(form.store, (s) => s.values.purpose === 'DECISION')
  // A route its author drew up has entries; without any, or when its approver may not ask, the memo's type names the approvers.
  const fixed = memo.route.length === 0 || (!mayAsk && memo.allowedActions.includes('APPROVE'))
  const inReview = memo.status === 'IN_REVIEW'

  const refusal = (problem: unknown): Refusal => {
    if (!isProblem(problem)) return intl.formatMessage(mm.failed)
    if (problem.reason === 'ALREADY_THERE') {
      return { fields: { forumId: intl.formatMessage(tmt.alreadyThere, terms) } }
    }
    if (problem.reason === 'NOT_SUBMITTED') return intl.formatMessage(tm.notSubmitted)
    if (problem.reason === 'NOT_YOUR_TURN') return intl.formatMessage(tm.notYourTurn)
    if (problem.errors?.some((e) => e.field === 'forumId')) {
      return { fields: { forumId: intl.formatMessage(tmt.gone, terms) } }
    }
    return problem.detail ?? intl.formatMessage(mm.failed)
  }

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(deciding ? tmt.askTitle : tmt.title, terms)}
      description={intl.formatMessage(deciding ? tmt.askLead : tmt.lead, terms)}
      submitLabel={intl.formatMessage(deciding ? tmt.ask : tmt.send, terms)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      problemMessage={refusal}
      onSubmit={async ({ purpose, forumId, message }) => {
        await sendMemoToForum({
          path: { memoId: memo.id },
          body: { forumId, message: message.trim() || null, purpose },
          throwOnError: true,
        })
        toast.show(intl.formatMessage(purpose === 'DECISION' ? tmt.asked : tmt.sent, terms), 'success')
        onClose()
        await (purpose === 'DECISION' ? refreshWaiting(queryClient, memo.id) : refreshPapers(queryClient))
      }}
      onClose={onClose}
    >
      <form.AppField name="forumId" validators={{ onDynamic: required }}>
        {(field) => <field.ComboboxField {...committeeField(intl, terms, committees, (f) => f.id)} required />}
      </form.AppField>
      {!asks && !fixed && inReview ? (
        <form.AppField name="purpose">
          {(field) => (
            <field.RadioField<Purpose>
              label={intl.formatMessage(tm.purpose)}
              options={[
                {
                  value: 'DISCUSSION',
                  label: intl.formatMessage(tm.forDiscussion),
                  detail: intl.formatMessage(tm.forDiscussionHint),
                },
                {
                  value: 'DECISION',
                  label: intl.formatMessage(tm.forDecision),
                  detail: mayAsk
                    ? intl.formatMessage(tmt.forDecisionHint, terms)
                    : memo.holders.length > 0
                      ? intl.formatMessage(tmv.onlyTheApprover, {
                          names: intl.formatList(memo.holders.map((h) => h.name)),
                          count: memo.holders.length,
                        })
                      : intl.formatMessage(tm.onlyTheApprover),
                  disabled: !mayAsk,
                },
              ]}
            />
          )}
        </form.AppField>
      ) : null}
      {!asks && fixed && inReview ? (
        <p className="text-meta text-muted-foreground">{intl.formatMessage(tmt.typeDecides, terms)}</p>
      ) : null}
      {deciding ? (
        <>
          <form.AppField
            key="question"
            name="message"
            validators={{ onDynamic: ({ value }) => required({ value: value.trim() }) ?? atMost(2000)({ value }) }}
          >
            {(field) => <field.TextareaField label={intl.formatMessage(tm.question)} required rows={3} />}
          </form.AppField>
          <Alert role="note">
            <div className="flex flex-col gap-1 text-meta">
              <p className="font-medium">{intl.formatMessage(tm.next)}</p>
              <ul className="list-disc ps-4">
                <li>{intl.formatMessage(tm.nextApproved)}</li>
                <li>{intl.formatMessage(tm.nextRejected)}</li>
              </ul>
            </div>
          </Alert>
        </>
      ) : (
        <form.AppField key="word" name="message" validators={{ onDynamic: atMost(2000) }}>
          {(field) => <field.TextareaField label={intl.formatMessage(tm.message)} optional rows={2} />}
        </form.AppField>
      )}
    </FormDialog>
  )
}
