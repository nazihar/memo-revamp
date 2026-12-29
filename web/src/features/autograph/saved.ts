import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { getMySignatureOptions, getMySignatureQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { csrfFetch, isProblem } from '@/api/http'
import { fileHeaders } from '@/api/upload'
import { useSession } from '@/features/auth/session'
import { newIdempotencyKey } from '@/lib/idempotency'
import { InkError, pngOf } from './ink'
import { ag } from './messages'

/** The signed-in person's saved signature, with the name and position printed under it. */
export function useMySignature(enabled = true) {
  return useQuery({ ...getMySignatureOptions(), enabled })
}

/** Where the signed-in person's picture is; [id] changes with the picture, so a kept copy is never an old one. */
export const myPicture = (id: string) => `/api/v1/me/signature/picture?v=${id}`

/** What the person drew or chose, ready to be saved. */
export type Ink = () => HTMLCanvasElement

/** The server refused the picture, in its own words. */
export class NotSaved extends Error {}

async function send(queryClient: QueryClient, owner: string, ink: Ink): Promise<string> {
  const file = await pngOf(ink())
  const query = new URLSearchParams({ purpose: 'autograph.picture', owner })
  const response = await csrfFetch(`/api/v1/files?${query.toString()}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: fileHeaders(file, newIdempotencyKey()),
    body: file,
  })
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined)
    throw new NotSaved(isProblem(body) ? body.detail : undefined)
  }
  await queryClient.invalidateQueries({ queryKey: getMySignatureQueryKey() })
  const saved = await queryClient.query(getMySignatureOptions())
  if (!saved.id) throw new NotSaved()
  return saved.id
}

/** Saves the signed-in person's signature and answers its id. */
export function useSaveSignature(): (ink: Ink) => Promise<string> {
  const queryClient = useQueryClient()
  const me = useSession().data?.user?.id
  return useCallback(
    (ink) => {
      if (!me) return Promise.reject(new NotSaved())
      return send(queryClient, me, ink)
    },
    [queryClient, me],
  )
}

/** Why it was not saved: our own words for the picture, else the server's (undefined: neither). */
export function whyNotSaved(problem: unknown): (typeof ag)[keyof typeof ag] | string | undefined {
  if (problem instanceof InkError && problem.reason === 'emptyFrame') return ag.emptyFrame
  if (problem instanceof InkError) return problem.reason === 'noInk' ? ag.missing : ag.unreadable
  if (problem instanceof NotSaved) return problem.message || ag.failed
  return undefined
}

/** Whether the server refused because another signature was saved since the one shown; then it is read again. */
export function signatureChanged(queryClient: QueryClient, problem: unknown): boolean {
  if (!isProblem(problem) || problem.reason !== 'SIGNATURE_CHANGED') return false
  void queryClient.invalidateQueries({ queryKey: getMySignatureQueryKey() })
  return true
}
