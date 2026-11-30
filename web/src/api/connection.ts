import { useSyncExternalStore } from 'react'

/**
 * Whether the app can reach the API (redesign E03 design §7, research Q4). `navigator.onLine` alone is unreliable (a
 * network without Internet counts as online), so a request to our API that fails at the network level counts too: the
 * HTTP layer (`api/http.ts`) reports each failure here. Only the offline bar's health check answering, or the browser's
 * `online` event, ends it: an endpoint that keeps failing while others answer must not make the state, and with it the
 * page's reads, flip back and forth. A hint only: nothing is disabled while offline.
 */
let failed = false
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => {
    listener()
  })
}

/** A request to our API got no answer (`fetch` rejected, not an HTTP error). */
export function reportNetworkFailure(): void {
  if (failed) return
  failed = true
  emit()
}

/** The health check got an answer (any status): the API can be reached again. */
export function reportReachable(): void {
  if (!failed) return
  failed = false
  emit()
}

export function isOffline(): boolean {
  return failed || (typeof navigator !== 'undefined' && !navigator.onLine)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const online = () => {
    failed = false
    listener()
  }
  window.addEventListener('online', online)
  window.addEventListener('offline', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('online', online)
    window.removeEventListener('offline', listener)
  }
}

/** True while the browser is offline or the last request to our API got no answer. */
export function useOffline(): boolean {
  return useSyncExternalStore(subscribe, isOffline, () => false)
}
