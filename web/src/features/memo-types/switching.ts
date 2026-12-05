// Switching a memo type on and off (redesign E07 T5): from the list's row menu and from the type's own page.
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import { listAllMemoTypesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { setMemoTypeActive } from '@/api/generated/sdk.gen'
import type { MemoType } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { useToast } from '@/components/ui/toast-context'
import { tm } from './messages'

/** Sends the switch behind the type's version; the list is read again either way (a refusal may follow another's change). */
export function useSetActive() {
  const queryClient = useQueryClient()
  return async (type: MemoType, active: boolean) => {
    try {
      await setMemoTypeActive({
        path: { id: type.id },
        headers: { 'If-Match': `"${String(type.version)}"` },
        body: { active },
        throwOnError: true,
      })
    } finally {
      await queryClient.invalidateQueries({ queryKey: listAllMemoTypesQueryKey() })
    }
  }
}

/** A refused switch in words: the last type in use keeps its own sentence. */
export function switchRefusal(error: unknown): MessageDescriptor {
  return isProblem(error) && error.reason === 'LAST_ACTIVE' ? tm.LAST_ACTIVE : tm.failed
}

/**
 * Switching a type on: no question, since nothing is lost. A refusal is the page's "Not done" line (`refusal`), not a
 * toast. Switching off asks first (`SwitchOffDialog`).
 */
export function useSwitchOn() {
  const intl = useIntl()
  const toast = useToast()
  const setActive = useSetActive()
  const [refusal, setRefusal] = useState<string>()
  const switchOn = async (type: MemoType) => {
    setRefusal(undefined)
    try {
      await setActive(type, true)
      toast.show(intl.formatMessage(tm.done))
    } catch (error) {
      setRefusal(intl.formatMessage(switchRefusal(error)))
    }
  }
  return { switchOn, refusal }
}
