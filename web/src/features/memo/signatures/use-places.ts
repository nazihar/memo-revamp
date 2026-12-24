import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { setMemoSignaturePlaces } from '@/api/generated/sdk.gen'
import type { MemoSignaturesView, MemoView } from '@/api/generated/types.gen'
import { getMemoQueryKey, getMemoSignaturesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { isProblem } from '@/api/http'
import { useToast } from '@/components/ui/toast-context'
import { chosenPlaces, placesRequest, type Place, type Places } from './places'
import { sm } from './signature-messages'
import { signaturesKey } from './use-signatures'

const WAIT_MS = 400

export type SaveState = 'saved' | 'saving' | 'failed'

/**
 * The places as the author moves them, saved by themselves: a moment after the last change, one save at a time, always the
 * places as they are then. `flush` saves what is left at once and says whether everything is saved.
 */
export function usePlaces(memo: MemoView, signatures: MemoSignaturesView) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [places, setPlaces] = useState<Places>(() => chosenPlaces(signatures.signatures))
  const [state, setState] = useState<SaveState>('saved')
  const now = useRef(places)
  const dirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const running = useRef<Promise<boolean>>(undefined)
  const versionId = signatures.documentVersionId ?? ''

  const save = useCallback(async (): Promise<boolean> => {
    while (dirty.current) {
      dirty.current = false
      setState('saving')
      try {
        const answer = await setMemoSignaturePlaces({
          path: { id: memo.id },
          body: { documentVersionId: versionId, places: placesRequest(now.current) },
          throwOnError: true,
        })
        // The page and the draft's note both read it.
        queryClient.setQueryData(signaturesKey(memo, versionId), answer.data)
      } catch (problem) {
        const changed = isProblem(problem) && (problem.status === 409 || problem.status === 422)
        if (!changed) dirty.current = true
        setState('failed')
        if (changed) {
          toast.show(intl.formatMessage(sm.changed), 'error')
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: getMemoQueryKey({ path: { id: memo.id } }) }),
            queryClient.invalidateQueries({ queryKey: getMemoSignaturesQueryKey({ path: { id: memo.id } }) }),
          ])
        }
        return false
      }
    }
    setState('saved')
    return true
  }, [memo, versionId, queryClient, intl, toast])

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current)
    // The save on its way takes what changed meanwhile with it.
    running.current ??= save().finally(() => {
      running.current = undefined
    })
    return running.current
  }, [save])

  const change = useCallback(
    (slot: string, place: Place | undefined) => {
      const next = new Map(now.current)
      if (place) next.set(slot, place)
      else next.delete(slot)
      now.current = next
      dirty.current = true
      setPlaces(next)
      setState('saving')
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), WAIT_MS)
    },
    [flush],
  )

  // Leaving another way (the browser's back) still sends the last change.
  useEffect(
    () => () => {
      if (dirty.current) void flush()
    },
    [flush],
  )

  return { places, state, change, flush }
}
