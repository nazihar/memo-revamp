import { reportNetworkFailure } from './connection'
import { withCorrelationId } from './correlation'
import { client } from './generated/client.gen'

/**
 * HTTP setup of the generated client (E03 design §11):
 * - CSRF: every mutating request carries `X-XSRF-TOKEN` with the `XSRF-TOKEN` cookie value; when the cookie is missing
 *   (first visit, or after sign-in or sign-out, which rotate it) it is fetched from `/api/v1/auth/csrf` first.
 * - Errors are RFC 9457 problems; SDK calls pass `throwOnError: true` and the problem body is the thrown value.
 * - Connection: a request that gets no answer is reported to `api/connection` (the offline bar, redesign E03 T6).
 */
export const CSRF_COOKIE = 'XSRF-TOKEN'
export const CSRF_HEADER = 'X-XSRF-TOKEN'

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export const PROBLEM = {
  invalidCredentials: 'urn:memo:problem:invalid-credentials',
  mfaRequired: 'urn:memo:problem:mfa-required',
  stepUpRequired: 'urn:memo:problem:step-up-required',
  rateLimited: 'urn:memo:problem:rate-limited',
  validation: 'urn:memo:problem:validation',
  conflict: 'urn:memo:problem:conflict',
  tenantSuspended: 'urn:memo:problem:tenant-suspended',
  /** 401: the session cookie came, but its session ended (timed out, signed out elsewhere); `reason` SESSION_ENDED. */
  sessionEnded: 'urn:memo:problem:session-ended',
} as const

export interface Problem {
  type?: string
  title?: string
  status?: number
  detail?: string
  errors?: { field: string; code?: string; message: string; minLength?: number | null }[]
  stepUpWindowSeconds?: number
  reason?: string
  /** The request's correlation id from `X-Request-Id` (`api/correlation.ts`), the reference shown for support. */
  correlationId?: string
}

export function isProblem(value: unknown): value is Problem {
  return typeof value === 'object' && value !== null && ('type' in value || 'status' in value || 'title' in value)
}

export function problemType(value: unknown): string | undefined {
  return isProblem(value) ? value.type : undefined
}

export function readCookie(name: string): string | undefined {
  return document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

function aborted(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/** `fetch`, telling the connection state when the API gave no answer (a cancelled request says nothing). */
async function send(input: Request | string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch (error) {
    if (!aborted(error)) reportNetworkFailure()
    throw error
  }
}

let pending: Promise<void> | undefined

/** The operator console (ADR-0031) lives under `/platform` on its own host, with its own CSRF endpoint. */
export function isPlatformPath(pathname: string = window.location.pathname): boolean {
  return pathname === '/platform' || pathname.startsWith('/platform/')
}

function csrfPath(): string {
  return isPlatformPath() ? '/api/v1/platform/auth/csrf' : '/api/v1/auth/csrf'
}

/** The CSRF token, fetching the cookie once when it is missing (concurrent callers share one request). */
export async function csrfToken(): Promise<string> {
  const existing = readCookie(CSRF_COOKIE)
  if (existing) return decodeURIComponent(existing)
  pending ??= send(csrfPath(), { credentials: 'same-origin' })
    .then(() => undefined)
    .finally(() => {
      pending = undefined
    })
  await pending
  return decodeURIComponent(readCookie(CSRF_COOKIE) ?? '')
}

/**
 * `fetch` with the CSRF header on mutating requests. The server gives every request that arrives without the cookie a
 * new token, so on a first visit concurrent requests (the session query, the CSRF fetch) can replace the cookie while a
 * mutation is in flight with the previous value: that mutation gets 403. It is sent once more with the new value.
 */
export async function csrfFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init)
  if (!MUTATING.has(request.method.toUpperCase())) return send(request)
  const retry = request.clone()
  const sent = await csrfToken()
  request.headers.set(CSRF_HEADER, sent)
  const response = await send(request)
  const current = readCookie(CSRF_COOKIE)
  if (response.status !== 403 || !current || decodeURIComponent(current) === sent) return response
  retry.headers.set(CSRF_HEADER, decodeURIComponent(current))
  return send(retry)
}

let configured = false

/** Installs the CSRF-aware fetch once (main.tsx and tests). */
export function configureHttp(): void {
  if (configured) return
  configured = true
  client.setConfig({ credentials: 'same-origin', fetch: csrfFetch })
  client.interceptors.error.use(withCorrelationId)
}
