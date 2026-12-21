import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { IntlShape } from 'react-intl'
import {
  listSignatureRequestsOptions,
  listSignatureRequestsQueryKey,
  signingStatusOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { SignatureRequestView, SignatureSlotView, SignatureSubjectView } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { newIdempotencyKey } from '@/lib/idempotency'
import { sg } from './messages'

export type SubjectKind = SignatureSubjectView['kind']
export type SlotState = SignatureSlotView['state']

/** While a signature is being added the view is asked for again this often, for at most [POLL_FOR_MS] (design E06 §6). */
export const SIGN_POLL_MS = 2_000
export const POLL_FOR_MS = 60_000

/**
 * Whether signing is on (`GET /signatures/status`): when it is off, no signature part appears anywhere (design E06 §6).
 * Read once in five minutes; a failed read counts as off.
 */
export function useSigningStatus() {
  const status = useQuery({ ...signingStatusOptions(), staleTime: 5 * 60_000, retry: false })
  return {
    enabled: status.data?.enabled === true,
    test: status.data?.provider === 'TEST',
    root: status.data?.anchors?.find((a) => a.root && a.kind === 'TEST'),
  }
}

/** A subject's requests (newest first) and the one that counts: the newest, unless it was replaced. */
export function useSignatureRequests(kind: SubjectKind, subjectId: string | undefined, enabled: boolean) {
  // Each signature under way (its request and slots) is followed for a minute, then left until the viewer asks again.
  const [timedOutFor, setTimedOutFor] = useState<string>()
  const [round, setRound] = useState(0)
  // A check asked for: the last check's time before it (`''` for none), until a newer one arrives or a minute passes.
  const [checkAfter, setCheckAfter] = useState<string>()
  const query = useQuery({
    ...listSignatureRequestsOptions({ query: { subjectKind: kind, subjectId: subjectId ?? '' } }),
    enabled: enabled && Boolean(subjectId),
    retry: false,
    refetchInterval: (q) => {
      const view = q.state.data?.[0]
      const under = underWay(view)
      const checking = checkAfter !== undefined && (view?.lastCheck?.at ?? '') === checkAfter
      return (under && under !== timedOutFor) || checking ? SIGN_POLL_MS : false
    },
  })
  const current = query.data?.[0]
  const under = underWay(current)
  useEffect(() => {
    if (!under) return
    const timer = setTimeout(() => {
      setTimedOutFor(under)
    }, POLL_FOR_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [under, round])
  useEffect(() => {
    if (checkAfter === undefined) return
    const timer = setTimeout(() => {
      setCheckAfter(undefined)
    }, POLL_FOR_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [checkAfter])
  return {
    query,
    current,
    timedOut: under !== undefined && under === timedOutFor,
    /** Follows a signature again for a minute (after Sign, or Check again). */
    follow: () => {
      setTimedOutFor(undefined)
      setRound((r) => r + 1)
      void query.refetch()
    },
    /** Follows a check asked for, until its result arrives as the view's last check (at most a minute). */
    followCheck: (before: string | undefined) => {
      setCheckAfter(before ?? '')
      void query.refetch()
    },
  }
}

/** What is under way on [view]: its slots being signed, as a key; undefined when nothing is. */
function underWay(view: SignatureRequestView | undefined): string | undefined {
  const slots = view?.slots.filter((s) => s.state === 'APPLYING').map((s) => s.id) ?? []
  return view && slots.length ? `${view.id}:${slots.join(',')}` : undefined
}

export function applying(view: SignatureRequestView | undefined): boolean {
  return view?.slots.some((s) => s.state === 'APPLYING') ?? false
}

/** Reads a subject's requests again (after any write on them). */
export function useRefreshSignatures() {
  const queryClient = useQueryClient()
  return useCallback(
    (kind: SubjectKind, subjectId: string) =>
      queryClient.invalidateQueries({
        queryKey: listSignatureRequestsQueryKey({ query: { subjectKind: kind, subjectId } }),
      }),
    [queryClient],
  )
}

/**
 * Runs a write on a request with an `Idempotency-Key` kept while the same write is sent again (a retry after a refusal,
 * or the second send after the step-up).
 */
export function useSignatureWrite() {
  const sent = useRef<{ key: string; request: string } | null>(null)
  return useCallback(async <T>(request: unknown, call: (key: string) => Promise<T>): Promise<T> => {
    const text = JSON.stringify(request)
    if (sent.current?.request !== text) sent.current = { key: newIdempotencyKey(), request: text }
    const result = await call(sent.current.key)
    sent.current = null
    return result
  }, [])
}

/** If-Match on a request's version. */
export function ifMatch(view: Pick<SignatureRequestView, 'version'>): { 'If-Match': string } {
  return { 'If-Match': `"${String(view.version)}"` }
}

/** "3fa9 c21b": the first eight hex digits of a fingerprint in two groups, as people read them out. */
export function shortFingerprint(sha256: string): string {
  return `${sha256.slice(0, 4)} ${sha256.slice(4, 8)}`
}

const REFUSALS = [
  'NO_CERTIFICATE',
  'CERTIFICATE_NOT_VALID',
  'HEAD_CHANGED',
  'CANNOT_READ',
  'NOT_A_SIGNER',
  'ALREADY_SIGNED',
  'ALREADY_SIGNER',
  'BUSY',
  'NOT_OPEN',
  'SIGNING_OFF',
  'SLOT_TAKEN',
  'NOT_ELIGIBLE',
  'NOT_A_MANAGER',
  'NOT_READY',
  'NOTHING_TO_SIGN',
  'ALREADY_OPEN',
] as const
type Refusal = (typeof REFUSALS)[number]

/** A refused write in words: the reason's sentence, the step-up left unconfirmed, a stale view, or "That did not work". */
export function refusalWords(intl: IntlShape, problem: unknown): string {
  if (problemType(problem) === PROBLEM.stepUpRequired) return intl.formatMessage(sg.stepUpCancelled)
  if (!isProblem(problem)) return intl.formatMessage(sg.failed)
  const code = problem.reason ?? problem.errors?.[0]?.code
  if (code && (REFUSALS as readonly string[]).includes(code)) return intl.formatMessage(sg[code as Refusal])
  if (problem.status === 412 || problem.status === 428) return intl.formatMessage(sg.stale)
  if (problem.status === 429) return intl.formatMessage(sg.tooManyChecks)
  return intl.formatMessage(sg.failed)
}

/** Why a slot's signing failed, in words (the job's FAILED code). */
export function failureWords(intl: IntlShape, code: string | null | undefined): string {
  switch (code) {
    case 'SOURCE_CHANGED':
    case 'PDFA_BROKEN':
    case 'SIGNING_ERROR':
    case 'STORAGE':
      return intl.formatMessage(sg[code])
    case 'NOT_OPEN':
      return intl.formatMessage(sg.errorNotOpen)
    default:
      return intl.formatMessage(sg.failed)
  }
}
