import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingAgreedOptions, getMeetingAgreedQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { writeMeetingAgreed } from '@/api/generated/sdk.gen'
import type { AgreedItemResponse, AgreedResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { om } from './messages'

/** What was agreed per item, as the reader may see it: the organiser's while it is written, everyone's once it is shared. */
export function useAgreed(meetingId: string, enabled: boolean) {
  const { data, error, isPending, isError, isSuccess, refetch } = useQuery({
    ...getMeetingAgreedOptions({ path: { meetingId } }),
    enabled,
  })
  const byItem = new Map<string, AgreedItemResponse>((data?.items ?? []).map((i) => [i.itemId, i]))
  return { byItem, error, isPending, isError, isSuccess, refetch }
}

/** What of an item's record changes; the rest stays as it was last saved. */
export interface AgreedChange {
  text?: string
  showOnMemo?: boolean
}

/**
 * Writes what was agreed on an item; answers the refusal in words. One after another, each with the version the one
 * before it left (`If-Match`; none for an item's first text), so two pauses in typing never refuse each other.
 */
export function useWriteAgreed(meetingId: string) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const turn = useRef<Promise<unknown>>(Promise.resolve())
  const key = getMeetingAgreedQueryKey({ path: { meetingId } })

  const send = async (itemId: string, change: AgreedChange): Promise<string | undefined> => {
    const now = queryClient.getQueryData<AgreedResponse>(key)?.items.find((i) => i.itemId === itemId)
    try {
      const { data } = await writeMeetingAgreed({
        path: { meetingId, itemId },
        headers: now ? { 'If-Match': `"${String(now.version)}"` } : {},
        body: {
          text: (change.text ?? now?.text ?? '').trim() || null,
          showOnMemo: change.showOnMemo ?? now?.showOnMemo ?? false,
        },
        throwOnError: true,
      })
      // A reload that began before this save (the live hint of the one before) must not put the earlier answer back.
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData(key, data)
      return undefined
    } catch (problem) {
      const stale = isProblem(problem) && (problem.status === 412 || problem.status === 428)
      return intl.formatMessage(stale ? om.conflict : om.failed)
    }
  }

  return (itemId: string, change: AgreedChange): Promise<string | undefined> => {
    const mine = turn.current.then(() => send(itemId, change))
    turn.current = mine
    return mine
  }
}
