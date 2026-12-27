import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getAgendaDraftOptions, getAgendaDraftQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { keepItemWithoutMemo, remindAboutMemo, removeAgendaItem, tellAboutMemoChange } from '@/api/generated/sdk.gen'
import { isProblem } from '@/api/http'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { draftIfMatch, type Draft } from '../agenda/draft'
import { openRefusal } from '../open/words'
import { agendaQuery } from '../page/reading'
import { im } from './messages'

const REASONS = [
  'REMINDED',
  'NOBODY_WAITS',
  'ALREADY_TOLD',
  'MEMO_WITHDRAWN',
  'MEMO_NOT_WITHDRAWN',
  'TITLE_IS_THE_MEMOS',
  'MEMO_CLOSED',
] as const

/**
 * What the organiser does about the memo on an item: remind its author, tell the people of a change, or part with a
 * withdrawn one. Each answers the whole draft, which replaces the one held; the published agenda is read again. [busy]
 * and [refusal] are for the buttons; a step answers whether it was done.
 */
export function useItemMemo(meetingId: string, itemId: string) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string>()
  const path = { meetingId, itemId }

  const run = async (call: () => Promise<{ data: Draft }>, done: string): Promise<boolean> => {
    setBusy(true)
    setRefusal(undefined)
    try {
      const { data } = await call()
      queryClient.setQueryData(getAgendaDraftQueryKey({ path: { meetingId } }), data)
      await queryClient.invalidateQueries({ predicate: (q) => agendaQuery(q.queryKey, meetingId) })
      toast.show(done, 'success')
      return true
    } catch (problem) {
      const known = isProblem(problem) ? REASONS.find((r) => r === problem.reason) : undefined
      setRefusal(known ? intl.formatMessage(im[known]) : openRefusal(intl, terms, problem))
      await queryClient.invalidateQueries({ queryKey: getAgendaDraftQueryKey({ path: { meetingId } }) })
      return false
    } finally {
      setBusy(false)
    }
  }
  /** The draft's version as it is now: the meeting's page may not hold it. */
  const headers = async () =>
    draftIfMatch(await queryClient.query({ ...getAgendaDraftOptions({ path: { meetingId } }), staleTime: 0 }))

  return {
    busy,
    refusal,
    remind: () => run(() => remindAboutMemo({ path, throwOnError: true }), intl.formatMessage(im.reminded)),
    tell: () => run(() => tellAboutMemoChange({ path, throwOnError: true }), intl.formatMessage(im.told)),
    keep: () =>
      run(
        async () => keepItemWithoutMemo({ path, headers: await headers(), throwOnError: true }),
        intl.formatMessage(im.kept),
      ),
    remove: () =>
      run(
        async () => removeAgendaItem({ path, headers: await headers(), throwOnError: true }),
        intl.formatMessage(im.removed),
      ),
  }
}
