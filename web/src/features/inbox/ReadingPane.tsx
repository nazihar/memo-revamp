import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { useIntl } from 'react-intl'
import { getMemoQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import type { InboxItem, MemoView } from '@/api/generated/types.gen'
import type { ShowMoreState } from '@/components/page/DataTable'
import { LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { DecisionBar, DocumentCard, LatestNote, MemoHeader, SinceCard, useMemoView } from '@/features/memo'
import { useMemoProblem } from '@/features/memo/page/use-memo-view'
import { pnm, pnmv } from './pane-messages'
import { PaneList } from './PaneList'
import { MY_TASKS_KEY, queueState, useMyTasksQueue, type TaskQueue } from './queue'
import { usePaneKeys } from './use-pane-keys'

/** "{position} of {total}" over the memo, from `useMyTasksQueue` (design §7). */
interface PanePlace {
  position?: number | undefined
  total?: number | undefined
}

/** What the pane gets from My tasks' list: its rows as loaded, Show more, and the server's count. */
export interface PaneListState {
  rows: InboxItem[]
  more: ShowMoreState
  total: number | undefined
  /** The list's first batch is still on its way. */
  loading: boolean
}

/** How long the selection rests before the pane loads its memo (design §7, the threat model's "no read per row"). */
const REST_MS = 300

/**
 * My tasks with the reading pane (redesign E04 design §7): the 380 px list beside the pane. The selection is the
 * address's `task=` (a reload keeps it; back steps through the selections), or the first task the person may read. It
 * moves at once with a click, J and K (↓ and ↑ in the list); the pane loads the memo only once it has rested for
 * 300 ms, and only then is the address written, so running down the list neither opens every memo nor fills the
 * history. Enter opens the full page. A decision that takes the task away opens the next actionable task
 * (`useMyTasksQueue`), or the nearest before it, in the pane; with none left, "My tasks is clear.".
 */
export function ReadingPane({
  list,
  queue,
  task,
  onTask,
}: {
  list: PaneListState
  queue: TaskQueue
  /** The address's `task=`. */
  task: string | undefined
  /** Writes `task=` to the address, as a new history entry. */
  onTask: (taskId: string) => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Tasks decided here: out of the list at once, before it is read again.
  const [gone, setGone] = useState<readonly string[]>([])
  const rows = list.rows.filter((row) => !gone.includes(row.taskId))
  const choosable = rows.filter((row) => !row.memo.restricted)

  // The person's choice; the address's when it changes (a reload, back and forward).
  const [picked, setPicked] = useState(task)
  const [seen, setSeen] = useState(task)
  if (task !== seen) {
    setSeen(task)
    setPicked(task)
  }
  const selected = choosable.some((row) => row.taskId === picked) ? picked : choosable[0]?.taskId

  // The selection the pane shows, once it has rested.
  const [rested, setRested] = useState<string>()
  const settle = useEffectEvent((taskId: string | undefined) => {
    setRested(taskId)
    if (taskId !== undefined && picked !== undefined && taskId !== task) onTask(taskId)
  })
  useEffect(() => {
    const timer = window.setTimeout(() => {
      settle(selected)
    }, REST_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [selected])

  const where = useMyTasksQueue(queue, rested ?? '')
  const shown = rested === undefined ? undefined : choosable.find((row) => row.taskId === rested)

  const move = (step: 1 | -1) => {
    const at = choosable.findIndex((row) => row.taskId === selected)
    const next = choosable[at + step]
    if (next) setPicked(next.taskId)
  }
  const open = () => {
    const row = choosable.find((r) => r.taskId === selected)
    if (!row) return
    void navigate({
      to: '/memos/$memoId',
      params: { memoId: row.memo.id },
      search: { from: 'tasks' },
      state: queueState(queue),
    })
  }
  usePaneKeys({
    onNext: () => {
      move(1)
    },
    onPrevious: () => {
      move(-1)
    },
    onOpen: open,
  })

  const decided = (taskId: string, after: MemoView) => {
    // Asking a question or delegating may leave the task with the person: the pane stays.
    if (after.myTask?.id === taskId) return
    const target = where.next ?? where.previous
    setGone((before) => [...before, taskId])
    setPicked(target?.taskId)
    void queryClient.invalidateQueries({ queryKey: MY_TASKS_KEY })
  }

  return (
    <div className="flex h-[calc(100dvh-15rem)] min-h-[32rem] overflow-hidden rounded-lg border">
      <PaneList
        items={rows}
        selected={selected}
        total={list.total === undefined ? undefined : Math.max(0, list.total - gone.length)}
        more={list.more}
        onSelect={setPicked}
        onMove={move}
        onOpen={open}
      />
      <PaneView
        item={shown}
        place={{ position: where.position, total: where.total }}
        queue={queue}
        clear={!list.loading && choosable.length === 0}
        onDecided={decided}
      />
    </div>
  )
}

/**
 * The pane itself (redesign E04 design §7, the `InboxReading` board), named "Selected memo": the memo of the task the
 * list's selection has rested on, composed of E05's parts (`features/memo`) and nothing of its own. The state badge
 * with the subject and reference line (`MemoHeader`, compact), "{position} of {total}" and Open the full page; Since
 * you last looked, or "First time you open it."; the document; the latest note; then Your decision without the "Open
 * my next task after this" box, since the pane opens the next task itself. With nothing left, "My tasks is clear."
 */
function PaneView({
  item,
  place,
  queue,
  clear,
  onDecided,
}: {
  item: InboxItem | undefined
  place: PanePlace
  queue: TaskQueue
  clear: boolean
  onDecided: (taskId: string, next: MemoView) => void
}) {
  const intl = useIntl()
  return (
    <section aria-label={intl.formatMessage(pnm.pane)} className="flex min-h-0 min-w-0 flex-1 flex-col">
      {clear ? (
        <div role="status" className="flex flex-1 flex-col items-center justify-center gap-1 p-10 text-center">
          <span className="text-base font-medium">{intl.formatMessage(pnm.clear)}</span>
          <span className="text-sm text-muted-foreground">{intl.formatMessage(pnm.clearText)}</span>
        </div>
      ) : item ? (
        // A new memo is a new pane: nothing of the previous one's state carries over.
        <PaneMemo key={item.taskId} item={item} place={place} queue={queue} onDecided={onDecided} />
      ) : (
        <LoadingState />
      )}
    </section>
  )
}

function PaneMemo({
  item,
  place,
  queue,
  onDecided,
}: {
  item: InboxItem
  place: PanePlace
  queue: TaskQueue
  onDecided: (taskId: string, next: MemoView) => void
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const memoId = item.memo.id
  const { memo } = useMemoView(memoId)
  // Fill from the template is a one-click action, not a form: its refusal is the memo page's toast, in the page's words
  // (a conflict reads the memo again). An upload's refusal stays in the upload's own status line.
  const showProblem = useMemoProblem(() => memo.refetch())
  const full = {
    to: '/memos/$memoId',
    params: { memoId },
    search: { from: 'tasks' },
    state: queueState(queue),
  } as const
  const openNotes = () => {
    void navigate({ ...full, search: { from: 'tasks', tab: 'notes' } })
  }

  if (memo.isPending) return <LoadingState />
  if (memo.isError) {
    return (
      <p role="status" className="p-6 text-sm text-muted-foreground">
        {intl.formatMessage(pnm.failed)}
      </p>
    )
  }
  const view = memo.data
  return (
    <>
      <div className="flex flex-col gap-1 border-b px-5 pt-3.5 pb-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">
            {place.position !== undefined && place.total !== undefined
              ? intl.formatMessage(pnmv.position, { position: place.position, total: place.total })
              : null}
          </span>
          <Button variant="outline" size="sm" render={<Link {...full} />}>
            <ExternalLink aria-hidden="true" />
            {intl.formatMessage(pnm.openFull)}
          </Button>
        </div>
        <MemoHeader view={view} compact />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
        <SinceCard memoId={memoId} firstTime onRead={openNotes} />
        <DocumentCard
          view={view}
          onReplace={(next) => {
            queryClient.setQueryData(getMemoQueryKey({ path: { id: memoId } }), next)
          }}
          onUploaded={() => undefined}
          onProblem={(problem) => {
            void showProblem(problem)
          }}
        />
        <LatestNote memoId={memoId} onOpen={openNotes} />
      </div>
      <DecisionBar
        view={view}
        hideNextTask
        onDecided={onDecided}
        className="border-t bg-muted/40 px-5 py-3 [&>button]:w-auto"
      />
    </>
  )
}
