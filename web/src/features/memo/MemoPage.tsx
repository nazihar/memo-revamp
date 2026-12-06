import { useEffect, useState } from 'react'
import { PageSkeleton, pageStateFor } from '@/components/page/States'
import { DecisionDialog } from './decide/DecisionDialog'
import { DraftPage } from './draft/DraftPage'
import type { DecisionKind } from './decide/decision-kinds'
import { EditMemoDialog } from './EditMemoDialog'
import { ImportedPage } from './imported/ImportedPage'
import { NextTaskContext, useNextTask } from './next/useNextTask'
import { loadNoteEditor } from './notes/note-editor-lazy'
import { MemoReadPage, type MemoPageApi } from './page/MemoReadPage'
import type { MemoSearch } from './page/memo-search'
import { useMemoProblem, useMemoView, useReplaceMemo } from './page/use-memo-view'

/**
 * `/memos/$memoId` (redesign E05 design §2): loads the memo, then chooses its page from the page model (§3): the read
 * page for every status after submission, the draft page, or the imported memo. It also owns what the pages share: the
 * decision dialogs and Edit details. A memo that does not exist and one the person may not see read the same.
 */
export function MemoPage({ memoId, search = {} }: { memoId: string; search?: MemoSearch }) {
  const { memo, model, me } = useMemoView(memoId)
  const replaceMemo = useReplaceMemo(memoId)
  const problem = useMemoProblem(() => memo.refetch())
  const [dialog, setDialog] = useState<DecisionKind>()
  const [editing, setEditing] = useState(false)
  // Next task (T13): the queue the memo was opened from, and what opens after a decision that leaves the task.
  const nextTask = useNextTask(memo.data, search.from)
  // The note editor's code, ahead of the dialogs that write with it (E10 T1, `notes/note-editor-lazy`).
  useEffect(() => {
    void loadNoteEditor()
  }, [])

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
    page = <ImportedPage view={view} legacy={view.legacy} model={model} search={search} api={api} />
  } else if (model.kind === 'draft') {
    page = <DraftPage view={view} search={search} api={api} />
  } else {
    page = <MemoReadPage view={view} model={model} search={search} api={api} />
  }

  return (
    <>
      <NextTaskContext value={nextTask}>{page}</NextTaskContext>
      {dialog ? (
        <DecisionDialog
          memo={view}
          kind={dialog}
          nextTask={nextTask.offer}
          onClose={() => {
            setDialog(undefined)
          }}
          onDone={(next) => {
            setDialog(undefined)
            nextTask.decided(view, next, dialog)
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
        />
      ) : null}
    </>
  )
}
