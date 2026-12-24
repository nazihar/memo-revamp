import { isProblem } from '@/api/http'
import { searchMailLog } from '@/api/generated/sdk.gen'
import type { MailLogSearch } from '@/api/generated/types.gen'

async function read(body: MailLogSearch, signal: AbortSignal) {
  const { data } = await searchMailLog({ body, signal, throwOnError: true })
  return data
}

const retry = (count: number, error: unknown) => count < 1 && !isProblem(error)

/** The email log's pages (`useShowMore` adds the paging). The address searched for travels in the body, not the URL. */
export function mailLogOptions(body: MailLogSearch) {
  return {
    queryKey: [{ _id: 'searchMailLog', _infinite: true, body }] as const,
    queryFn: ({ pageParam, signal }: { pageParam: string | undefined; signal: AbortSignal }) =>
      read(pageParam ? { ...body, cursor: pageParam } : body, signal),
    retry,
  }
}

/** How many emails [body] finds, for the tabs. */
export function mailCountOptions(body: MailLogSearch) {
  return {
    queryKey: [{ _id: 'searchMailLog', body }] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) => read({ ...body, limit: 1 }, signal),
    select: (page: { total?: number | null }) => page.total ?? undefined,
    retry,
  }
}
