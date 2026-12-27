import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { isProblem } from '@/api/http'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { refreshMeetings } from '../shared'
import { openRefusal } from './words'

/** Runs a step on the meeting: refreshes the page and says [done], or answers the refusal in words. */
export function useStep() {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const run = async (change: () => Promise<unknown>, done: string): Promise<string | undefined> => {
    setBusy(true)
    try {
      await change()
      await refreshMeetings(queryClient)
      toast.show(done, 'success')
      return undefined
    } catch (problem) {
      if (isProblem(problem) && (problem.status === 412 || problem.status === 409)) await refreshMeetings(queryClient)
      return openRefusal(intl, terms, problem)
    } finally {
      setBusy(false)
    }
  }
  return { run, busy }
}
