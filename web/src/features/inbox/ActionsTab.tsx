import { MyActions } from '@/features/actions/MyActions'
import type { ActionRagFilter, MyActionsFilter } from '@/features/actions/my-actions'
import { inboxSearch, listParam, ragsOf, wordsHash, wordsOf, type InboxSearch, type RagFilter } from './inbox-params'
import type { TabProps } from './tabs'

/** The Status filter's words: in the address (`rag=overdue,due_soon`) and in `POST /me/actions/query`. */
const RAG = {
  overdue: 'OVERDUE',
  due_soon: 'DUE_SOON',
  at_risk: 'AT_RISK',
  on_track: 'ON_TRACK',
  to_verify: 'TO_VERIFY',
} as const satisfies Record<RagFilter, ActionRagFilter>

const RAG_PARAM = Object.fromEntries(Object.entries(RAG).map(([param, rag]) => [rag, param])) as Record<
  ActionRagFilter,
  RagFilter
>

/** What the address narrows the list by: the committee and the words shown from the query string, the words from the fragment. */
function filterOf(search: InboxSearch, hash: string): MyActionsFilter {
  const q = wordsOf(hash)
  return {
    ...(search.forum ? { forumId: search.forum } : {}),
    rags: ragsOf(search).map((r) => RAG[r]),
    ...(q ? { q } : {}),
  }
}

/**
 * My actions in the Inbox's frame. Its list (`list=verify`, `list=involved`; To do when absent), committee (`forum`) and
 * Status (`rag`) are in the address; the words are in the fragment (`#q=…`), never in a URL a server sees. Another list
 * keeps the filters and words.
 */
export function ActionsTab({ search, hash, go }: TabProps) {
  const filter = filterOf(search, hash)
  const show = (list: InboxSearch['list'], next: MyActionsFilter, replace = false) => {
    go(
      inboxSearch('actions', {
        list,
        forum: next.forumId,
        rag: listParam(next.rags.map((r) => RAG_PARAM[r])),
      }),
      { hash: wordsHash(next.q), replace },
    )
  }
  return (
    <MyActions
      list={search.list ?? 'mine'}
      onList={(list) => {
        show(list === 'mine' ? undefined : list, filter)
      }}
      filter={filter}
      onFilter={(next) => {
        // New words replace the history entry (each pause would add one); a filter is a step that Back undoes.
        const wordsOnly = next.forumId === filter.forumId && listParam(next.rags) === listParam(filter.rags)
        show(search.list, next, wordsOnly)
      }}
    />
  )
}

export default ActionsTab
