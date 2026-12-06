// Switching a committee type on and off (redesign E09 T12, design §4.8): from the list's row menu and from the type's
// own page. Switching off asks first (`SwitchOffDialog`, decision 6); switching on does not, since nothing is lost.
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getForumTypeQueryKey, listForumTypesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { activateForumType, deactivateForumType } from '@/api/generated/sdk.gen'
import { adminKitMessages } from '@/components/admin/admin-kit-messages'
import { useToast } from '@/components/ui/toast-context'
import { ft } from './messages'

/** Sends the switch; the list and the type are read again either way (a refusal may follow another's change). */
export function useSetActive() {
  const queryClient = useQueryClient()
  return async (typeId: string, active: boolean) => {
    try {
      await (active ? activateForumType : deactivateForumType)({ path: { typeId }, throwOnError: true })
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listForumTypesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getForumTypeQueryKey({ path: { typeId } }) }),
      ])
    }
  }
}

/** Switching a type on: no question. A refusal is the page's "Not done" line (`refusal`), not a toast (Rules §6). */
export function useSwitchOn() {
  const intl = useIntl()
  const toast = useToast()
  const setActive = useSetActive()
  const [refusal, setRefusal] = useState<string>()
  const switchOn = async (typeId: string) => {
    setRefusal(undefined)
    try {
      await setActive(typeId, true)
      toast.show(intl.formatMessage(adminKitMessages.done))
    } catch {
      setRefusal(intl.formatMessage(ft.failed))
    }
  }
  return { switchOn, refusal }
}
