import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { findMemos } from '@/api/generated/sdk.gen'
import { isProblem } from '@/api/http'

/** From how many characters the words are looked for; fewer still show the memos opened recently. */
export const MIN_WORDS = 2

/** Waits [ms] after the last change of [value] before giving it. */
function useSettled(value: string, ms = 300): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => {
      setSettled(value)
    }, ms)
    return () => {
      clearTimeout(t)
    }
  }, [value, ms])
  return settled
}

/**
 * The memos [words] find, once typing pauses, or those opened recently before anything is typed. [enabled] turns the
 * search off, where memos are only one of the things offered. The words go in the body only (AGENTS.md §3.4).
 */
export function useFoundMemos(
  words: string,
  {
    linkFrom,
    exclude = [],
    enabled = true,
  }: { linkFrom?: string | undefined; exclude?: readonly string[]; enabled?: boolean } = {},
) {
  const typed = useSettled(words.trim())
  const q = typed.length >= MIN_WORDS ? typed : ''
  return useQuery({
    queryKey: ['memos', 'find', q, linkFrom, exclude],
    queryFn: async ({ signal }) => {
      const { data } = await findMemos({
        body: {
          ...(q ? { q } : {}),
          ...(linkFrom ? { linkFrom } : {}),
          ...(exclude.length > 0 ? { exclude: exclude.slice(0, 100) } : {}),
        },
        signal,
        throwOnError: true,
      })
      return { words: q, memos: data }
    },
    enabled,
    placeholderData: keepPreviousData,
    // Opened a memo in another tab: it should be offered at once.
    staleTime: 0,
    retry: (count, problem) => count < 1 && !isProblem(problem),
  })
}
