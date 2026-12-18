import { describe, expect, it } from 'vitest'
import type { InboxItem } from '@/api/generated/types.gen'
import { withReturned, waitingRowId, type ReturnedRow } from './returned-rows'

const task = (id: string, assignedAt: string, dueAt?: string): InboxItem => ({
  taskId: id,
  assignedAt,
  dueAt: dueAt ?? null,
  kind: 'DECIDE',
  memo: { id: `m-${id}`, restricted: false },
  round: 1,
  shared: false,
  action: 'APPROVE',
  watching: false,
  unread: false,
})

const back = (id: string, at: string): ReturnedRow => ({
  kind: 'RETURNED',
  rowId: `returned:${id}`,
  memo: { id, restricted: false },
  round: 1,
  unread: false,
  from: null,
  at,
})

const ids = (rows: ReturnType<typeof withReturned>) => rows.map(waitingRowId)

describe('withReturned', () => {
  const tasks = [
    task('due1', '2026-12-01T09:00:00Z', '2026-12-10T09:00:00Z'),
    task('none1', '2026-12-02T09:00:00Z'),
    task('none2', '2026-12-05T09:00:00Z'),
  ]

  it('due first: a memo sent back has no due time, so it sorts among the tasks without one, by when it came', () => {
    expect(ids(withReturned(tasks, [back('r1', '2026-12-03T09:00:00Z')], 'due', false))).toEqual([
      'due1',
      'none1',
      'returned:r1',
      'none2',
    ])
  })

  it('newest and oldest first sort by when each came', () => {
    const newest = [...tasks].reverse()
    expect(ids(withReturned(newest, [back('r1', '2026-12-03T09:00:00Z')], 'newest', false))).toEqual([
      'none2',
      'returned:r1',
      'none1',
      'due1',
    ])
    expect(ids(withReturned(tasks, [back('r1', '2026-12-06T09:00:00Z')], 'oldest', false))).toEqual([
      'due1',
      'none1',
      'none2',
      'returned:r1',
    ])
  })

  it('one that comes after the last task loaded waits while the server has more', () => {
    const late = back('r1', '2026-12-09T09:00:00Z')
    expect(ids(withReturned(tasks, [late], 'due', true))).toEqual(['due1', 'none1', 'none2'])
    expect(ids(withReturned(tasks, [late], 'due', false))).toEqual(['due1', 'none1', 'none2', 'returned:r1'])
  })
})
