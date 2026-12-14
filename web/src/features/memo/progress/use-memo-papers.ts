import { useQuery } from '@tanstack/react-query'
import { listMemoForumSubmissionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView, SubmissionResponse } from '@/api/generated/types.gen'

/** The memo's committee papers, read only when a step of its route is a committee's. */
export function useMemoPapers(view: MemoView): SubmissionResponse[] | undefined {
  const committees = view.progress.some((s) => s.forum)
  const papers = useQuery({ ...listMemoForumSubmissionsOptions({ path: { memoId: view.id } }), enabled: committees })
  return papers.data
}
