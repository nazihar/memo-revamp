import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { getSessionQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import type { Problem } from '@/api/http'
import { signalSessionEnded, unauthorizedAction, useSessionEnded } from '@/components/shell/signed-out'
import { LiveContext, LiveStore } from './live'

/**
 * A 401 on the stream is what it is anywhere else (`main.tsx`): `session-ended` shows "You were signed out" (the reconnect
 * after `bye SESSION_ENDED` gets it); any other asks the server for the session again, which sends the page to sign-in.
 */
function signedOut(queryClient: QueryClient, problem: Problem | undefined) {
  if (problem && unauthorizedAction({ status: 401, ...problem }) === 'sessionEnded') signalSessionEnded()
  else void queryClient.invalidateQueries({ queryKey: getSessionQueryKey() })
}

/**
 * The live channel for the signed-in frame (E07 T4, ADR-0079): one stream per tab while [userId] is signed in and their
 * session has not ended. The client (`client.ts`) is loaded once signed in, apart from the frame's start-up script (NFR
 * P5); until it has started, and whenever it is not live, every screen polls as before ([useLiveInterval]).
 */
export function LiveProvider({ userId, children }: { userId: string | undefined; children: ReactNode }) {
  const queryClient = useQueryClient()
  const ended = useSessionEnded()
  const [store] = useState(() => new LiveStore())
  useEffect(() => {
    if (!userId || ended) return undefined
    let client: { stop: () => void } | undefined
    let cancelled = false
    import('./client')
      .then(({ startLive }) => {
        if (cancelled) return
        client = startLive({
          store,
          queryClient,
          onSignedOut: (problem) => {
            signedOut(queryClient, problem)
          },
        })
      })
      // The chunk did not load (offline, a new release): the screens keep polling.
      .catch(() => undefined)
    return () => {
      cancelled = true
      client?.stop()
    }
  }, [userId, ended, queryClient, store])
  return <LiveContext value={store}>{children}</LiveContext>
}
