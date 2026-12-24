import { useSyncExternalStore } from 'react'
import { isPlatformPath, isProblem, PROBLEM } from '@/api/http'

/**
 * "You were signed out" (redesign E03 design §7, NOTES 9). The API answers 401 `session-ended` when the session behind
 * the browser's cookie ended mid-task; `main.tsx` raises the flag here and the frame (`SignedOutDialog`) shows it, once
 * however many requests fail, until the person goes to sign in again.
 */
let ended = false
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => {
    listener()
  })
}

/** The sign-in steps, where a 401 belongs to the step itself and there is nothing left to come back to. */
const SIGN_IN_PATHS = [
  '/login',
  '/reset-password',
  '/invitation',
  '/confirm-email',
  '/platform/login',
  '/platform/enrol',
]

export function isSignInPath(pathname: string): boolean {
  return SIGN_IN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
}

/** Raises the flag, unless the person is already on a sign-in step (a request that ended after they left). */
export function signalSessionEnded(pathname: string = window.location.pathname): void {
  if (ended || isSignInPath(pathname)) return
  ended = true
  emit()
}

export function clearSessionEnded(): void {
  if (!ended) return
  ended = false
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** True from the first `session-ended` answer until "Sign in again". */
export function useSessionEnded(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => ended,
    () => false,
  )
}

/** What an API error means for the frame: nothing, the signed-out notice, or straight to sign-in (as before T6). */
export function unauthorizedAction(error: unknown): 'none' | 'sessionEnded' | 'signIn' {
  if (!isProblem(error) || error.status !== 401) return 'none'
  // Wrong credentials and step-up prompts are handled where they happen.
  if (error.type === PROBLEM.stepUpRequired || error.type === PROBLEM.invalidCredentials) return 'none'
  return error.type === PROBLEM.sessionEnded ? 'sessionEnded' : 'signIn'
}

/**
 * Where "Sign in again" goes: the console's own sign-in for an operator; otherwise sign-in, then back to [path] and
 * [search]. The fragment stays behind (it may hold search words); `next` must be the app's own path, one leading "/".
 */
export function signInAgain(
  path: string,
  search: string,
): { to: '/platform/login' } | { to: '/login'; search: { next?: string } } {
  if (isPlatformPath(path)) return { to: '/platform/login' }
  const next = path + search
  return { to: '/login', search: next.startsWith('/') && !next.startsWith('//') ? { next } : {} }
}
