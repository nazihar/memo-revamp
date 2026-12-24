import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getMemoSignaturesOptions, getMemoSignaturesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoSignaturesView, MemoView } from '@/api/generated/types.gen'

const PAGES_POLL_MS = 3_000
/** After this many tries the pages are not coming by themselves (the file could not be converted). */
const PAGES_TRIES = 40

export const signaturesKey = (memo: Pick<MemoView, 'id' | 'version'>, versionId: string | undefined) => [
  ...getMemoSignaturesQueryKey({ path: { id: memo.id } }),
  memo.version,
  versionId,
]

/**
 * The signatures of [memo] as it is now: read again when the memo or its document changes, and while the document's pages
 * are being made, which their places need.
 */
export function useSignatures(memo: MemoView | undefined, enabled = true) {
  const path = { path: { id: memo?.id ?? '' } }
  return useQuery<MemoSignaturesView>({
    queryFn: getMemoSignaturesOptions(path).queryFn as never,
    queryKey: signaturesKey(memo ?? { id: '', version: 0 }, memo?.document?.versionId),
    enabled: enabled && Boolean(memo?.document),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data && !query.state.data.ready && query.state.dataUpdateCount < PAGES_TRIES ? PAGES_POLL_MS : false,
  })
}
