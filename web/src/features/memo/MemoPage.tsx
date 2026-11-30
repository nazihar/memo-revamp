import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { PageSkeleton, pageStateFor } from '@/components/page/States'
import { useToast } from '@/components/ui/toast-context'
import { ActionDialog, type MemoActionKind } from './ActionDialog'
import { EditMemoDialog } from './EditMemoDialog'
import { ImportedMemo } from './ImportedMemo'
import { mm } from './memo-messages'
import { MemoBackLink } from './page/MemoHeader'
import { MemoReadPage, type MemoPageApi } from './page/MemoReadPage'
import type { MemoSearch } from './page/memo-search'
import { useMemoProblem, useMemoView, useReplaceMemo } from './page/use-memo-view'

/** After these the task is no longer the person's, so the page goes back to their tasks. */
const LEAVES_TASK = new Set<MemoActionKind>([
  'approve',
  'recommend',
  'return',
  'reject',
  'sendBack',
  'forward',
  'answer',
  'opinion',
  'recuse',
])

/**
 * `/memos/$memoId` (redesign E05 design §2): loads the memo, then chooses its page from the page model (§3): the read
 * page for every status after submission, the draft page, or the imported memo. It also owns what the pages share: the
 * decision dialogs and Edit details. A memo that does not exist and one the person may not see read the same.
 */
export function MemoPage({ memoId, search = {} }: { memoId: string; search?: MemoSearch }) {
  const intl = useIntl()
  const toast = useToast()
  const navigate = useNavigate()
  const { memo, model, me } = useMemoView(memoId)
  const replaceMemo = useReplaceMemo(memoId)
  const problem = useMemoProblem(() => memo.refetch())
  const [dialog, setDialog] = useState<MemoActionKind>()
  const [editing, setEditing] = useState(false)

  if (memo.isPending) return <PageSkeleton />
  if (memo.isError || !model) {
    return pageStateFor(memo.error, { onRetry: () => void memo.refetch(), missing: {} })
  }
  const view = memo.data
  const api: MemoPageApi = {
    replace: (next) => void replaceMemo(next),
    refetch: () => void memo.refetch(),
    onProblem: (p) => void problem(p),
    openDialog: setDialog,
    editDetails: () => {
      setEditing(true)
    },
    me,
  }

  let page
  if (model.kind === 'imported' && view.legacy) {
    // The imported memo keeps its own page until T19 moves it onto the read page's parts.
    page = (
      <>
        <MemoBackLink from={search.from} />
        <ImportedMemo view={view} legacy={view.legacy} onReplace={api.replace} onProblem={api.onProblem} />
      </>
    )
  } else if (model.kind === 'draft') {
    // T18: the draft page (`draft/DraftPage`).
    page = <MemoReadPage view={view} model={model} search={search} api={api} />
  } else {
    page = <MemoReadPage view={view} model={model} search={search} api={api} />
  }

  return (
    <>
      {page}
      {dialog ? (
        <ActionDialog
          memo={view}
          kind={dialog}
          onClose={() => {
            setDialog(undefined)
          }}
          onDone={(next) => {
            setDialog(undefined)
            toast.show(intl.formatMessage(mm.done), 'success')
            api.replace(next)
            if (LEAVES_TASK.has(dialog)) {
              void navigate({ to: '/inbox', search: { tab: 'tasks' } })
            }
          }}
          onProblem={(p) => {
            setDialog(undefined)
            api.onProblem(p)
          }}
        />
      ) : null}
      {editing ? (
        <EditMemoDialog
          memo={view}
          onClose={() => {
            setEditing(false)
          }}
          onSaved={(saved) => {
            setEditing(false)
            api.replace(saved)
          }}
          onProblem={api.onProblem}
        />
      ) : null}
    </>
  )
}
