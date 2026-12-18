import type { InboxItem, InboxMemo, MyMemoItem, Named } from '@/api/generated/types.gen'
import type { TaskSort } from './inbox-params'

/**
 * A memo sent back to its author, as one row of Waiting for you (the `InboxTasks` board's "Change and resubmit" row,
 * "Returned to you" under it): a return makes no task, so the row is made here from the memo's Ongoing entry.
 */
export interface ReturnedRow {
  kind: 'RETURNED'
  /** `returned:{memoId}`, so the row's id never meets a task's. */
  rowId: string
  memo: InboxMemo
  round: number
  unread: boolean
  /** Who sent it back. */
  from: Named | null
  /** When it came back: the row's Received. */
  at: string
}

/** A row of Waiting for you: a task, or a memo sent back to the reader. */
export type WaitingRow = InboxItem | ReturnedRow

export function isReturned(row: WaitingRow): row is ReturnedRow {
  return row.kind === 'RETURNED'
}

/** The row's id: the task's, or the returned memo's. */
export function waitingRowId(row: WaitingRow): string {
  return isReturned(row) ? row.rowId : row.taskId
}

/** The row of a memo sent back to the reader. */
export function returnedRow(item: MyMemoItem): ReturnedRow {
  return {
    kind: 'RETURNED',
    rowId: `returned:${item.id}`,
    memo: { id: item.id, reference: item.reference ?? null, restricted: false, subject: item.subject, type: item.type },
    round: item.round,
    unread: item.unread,
    from: item.returned?.by ?? null,
    at: item.returned?.at ?? item.updatedAt,
  }
}

/** Where a row sorts, as the server orders the tasks: by due time (none last), then when it came; or when it came. */
function position(row: WaitingRow, sort: TaskSort): [number, number] {
  const at = Date.parse(isReturned(row) ? row.at : row.assignedAt)
  if (sort === 'due') {
    const due = isReturned(row) || !row.dueAt ? Number.POSITIVE_INFINITY : Date.parse(row.dueAt)
    return [due, at]
  }
  return [sort === 'newest' ? -at : at, 0]
}

function before(a: [number, number], b: [number, number]): boolean {
  return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])
}

/**
 * The tasks loaded so far with the memos sent back placed among them in the list's order. A memo sent back that would
 * come after the last loaded task waits while the server has more tasks: it shows once they are loaded, so a row never
 * jumps above rows the person has already seen.
 */
export function withReturned(
  tasks: readonly InboxItem[],
  returned: readonly ReturnedRow[],
  sort: TaskSort,
  more: boolean,
): WaitingRow[] {
  const rows: WaitingRow[] = [...tasks]
  const placed = [...returned].sort((a, b) => {
    const pa = position(a, sort)
    const pb = position(b, sort)
    return before(pa, pb) ? -1 : before(pb, pa) ? 1 : 0
  })
  for (const row of placed) {
    const at = position(row, sort)
    const index = rows.findIndex((other) => before(at, position(other, sort)))
    if (index >= 0) rows.splice(index, 0, row)
    else if (!more) rows.push(row)
  }
  return rows
}
