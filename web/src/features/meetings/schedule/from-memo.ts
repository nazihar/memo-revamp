import { useQuery } from '@tanstack/react-query'
import { getMemoOptions, listMemoSharesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView, Named, ShareView } from '@/api/generated/types.gen'
import { useSession } from '@/features/auth/session'
import type { FromMemo } from './form'

/** The people of a memo, each once: its authors, its approvers and those it is shared with; without the organiser. */
export function peopleOf(memo: MemoView, shares: ShareView[], me: string | undefined): FromMemo['people'] {
  const approvers = memo.route.flatMap((e) => [e.approver, ...(e.group?.members ?? []).map((m) => m.approver)])
  const all: (Named | null | undefined)[] = [
    memo.initiator,
    ...memo.coauthors,
    ...approvers,
    ...shares.map((s) => s.person),
  ]
  const named = all.filter((p): p is Named => Boolean(p) && p?.id !== me)
  return [...new Map(named.map((p) => [p.id, { id: p.id, label: p.name }])).values()]
}

/** The memo [memoId] as "Schedule a meeting" is filled in with it; nothing when the reader may not open it. */
export function useFromMemo(memoId: string): { pending: boolean; data: FromMemo | undefined } {
  const session = useSession()
  const memo = useQuery({ ...getMemoOptions({ path: { id: memoId } }), retry: false })
  const shares = useQuery({ ...listMemoSharesOptions({ path: { id: memoId } }), retry: false })
  return {
    pending: memo.isPending || shares.isPending || session.isPending,
    data: memo.data && {
      memoId,
      subject: memo.data.subject,
      people: peopleOf(memo.data, shares.data ?? [], session.data?.user?.id),
    },
  }
}
