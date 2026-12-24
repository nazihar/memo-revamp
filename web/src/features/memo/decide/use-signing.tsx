import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMemoSigningPreviewOptions, getMemoSigningPreviewQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { isProblem } from '@/api/http'
import type { Refusal } from '@/components/ui/form'
import { ag } from '@/features/autograph/messages'
import { PlacedSignature } from '@/features/autograph/PlacedSignature'
import { useSaveSignature, whyNotSaved, type Ink } from '@/features/autograph/saved'
import { AddSignature } from './AddSignature'
import { dm } from './decide-messages'

/** Nothing was drawn or chosen yet. */
class NothingDrawn extends Error {}

/**
 * The signature an approval places (ADR-0084; the "Approving places your signature" board): what goes on the memo, shown
 * before approving, or, when the memo type needs a signature and the person has none, somewhere to add it, which is saved
 * first and used at once. `settle` answers the signature to approve with; the server refuses when it is no longer the one
 * the person was shown.
 */
export function useSigning(
  memoId: string,
  approving: boolean,
): {
  part: ReactNode
  /** What is placed is not known yet, so nothing can be approved yet. */
  waiting: boolean
  /** The person adds their signature here. */
  adding: boolean
  settle: () => Promise<string | null>
  /** A refusal that is about the signature. */
  refusal: (problem: unknown) => Refusal | undefined
} {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const path = { path: { id: memoId } }
  // Read as the dialog opens: what is shown is what is placed.
  const preview = useQuery({ ...getMemoSigningPreviewOptions(path), enabled: approving, staleTime: 0 })
  const save = useSaveSignature()
  const [ink, setInk] = useState<Ink>()
  const [error, setError] = useState<string>()
  const data = preview.data
  const adding = approving && data?.required === true && !data.signatureId

  const settle = async (): Promise<string | null> => {
    if (!adding) return data?.signatureId ?? null
    if (!ink) throw new NothingDrawn()
    const saved = await save(ink)
    // From here the dialog shows it, so a step-up that is cancelled does not ask for it again.
    await queryClient.invalidateQueries({ queryKey: getMemoSigningPreviewQueryKey(path) })
    return saved
  }
  const refusal = (problem: unknown): Refusal | undefined => {
    if (problem instanceof NothingDrawn) {
      setError(intl.formatMessage(ag.missing))
      return {}
    }
    const why = whyNotSaved(problem)
    if (why !== undefined) {
      setError(typeof why === 'string' ? why : intl.formatMessage(why))
      return {}
    }
    if (isProblem(problem) && (problem.reason === 'SIGNATURE_CHANGED' || problem.reason === 'SIGNATURE_REQUIRED')) {
      void queryClient.invalidateQueries({ queryKey: getMemoSigningPreviewQueryKey(path) })
      return intl.formatMessage(ag.changed)
    }
    return undefined
  }

  let part: ReactNode = null
  if (approving) {
    part = adding ? (
      <AddSignature
        error={error}
        onInk={(next) => {
          setError(undefined)
          setInk(() => next)
        }}
      />
    ) : (
      <PlacedSignature
        title={intl.formatMessage(dm.whatGoesOn)}
        time={intl.formatMessage(ag.timeAdded)}
        placing={data}
        failed={preview.isError}
        onRetry={() => void preview.refetch()}
      />
    )
  }
  // The step is no longer the person's: approving says so, as any other decision does.
  const gone = isProblem(preview.error) && preview.error.status === 404
  return { part, waiting: approving && !data && !gone, adding, settle, refusal }
}
