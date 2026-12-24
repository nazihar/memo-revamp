import { describe, expect, it } from 'vitest'
import type { HistoryAction, StepProgressView } from '@/api/generated/types.gen'
import { timelineOf } from './progress-model'

/** The `Sent` board's example: resubmitted in round 2, two steps decided, the head of credit holds it now. */
const step = (
  s: Partial<StepProgressView> & Pick<StepProgressView, 'ordinal' | 'title' | 'state'>,
): StepProgressView => ({ of: 4, round: 2, who: [], ...s })

const action = (a: Partial<HistoryAction> & Pick<HistoryAction, 'seq' | 'kind' | 'occurredAt'>): HistoryAction => ({
  actor: { id: 'u5', name: 'Mahmud Karim' },
  documentNumber: 1,
  to: [],
  details: {},
  ...a,
})

const progress: StepProgressView[] = [
  step({
    ordinal: 1,
    title: 'Head of Corporate Banking',
    state: 'DONE',
    outcome: 'RECOMMENDED',
    actedBy: { id: 'u5', name: 'Mahmud Karim' },
    actedAt: '2026-11-15T10:22:00Z',
  }),
  step({
    ordinal: 2,
    title: 'Credit risk analysts',
    state: 'DONE',
    outcome: 'RECOMMENDED',
    actedBy: { id: 'u6', name: 'Sadia Islam' },
    actedAt: '2026-11-16T13:58:00Z',
  }),
  step({ ordinal: 3, title: 'Head of Credit', state: 'CURRENT', since: '2026-11-16T13:58:00Z' }),
  step({ ordinal: 4, title: 'Managing Director', state: 'UPCOMING' }),
]

const rounds = [
  {
    round: 1,
    actions: [
      action({ seq: 1, kind: 'SUBMIT', actor: { id: 'u1', name: 'Tanvir Ahmed' }, occurredAt: '2026-11-09T08:00:00Z' }),
      action({ seq: 2, kind: 'RECOMMEND', occurredAt: '2026-11-10T08:00:00Z', remark: 'Fine by me.' }),
      action({
        seq: 3,
        kind: 'RETURN',
        actor: { id: 'u6', name: 'Sadia Islam' },
        occurredAt: '2026-11-11T08:00:00Z',
        remark: 'Attach the valuation.',
      }),
      // Not shown when the round is unfolded: only who submitted, who decided and what ended it.
      action({ seq: 4, kind: 'NOTIFY', occurredAt: '2026-11-11T09:00:00Z' }),
    ],
  },
  {
    round: 2,
    actions: [
      action({
        seq: 5,
        kind: 'RESUBMIT',
        actor: { id: 'u1', name: 'Tanvir Ahmed' },
        occurredAt: '2026-11-14T09:00:00Z',
        remark: 'Valuation attached.',
      }),
      action({ seq: 6, kind: 'RECOMMEND', occurredAt: '2026-11-15T10:22:00Z', remark: 'Collateral is adequate.' }),
      // Sadia acts for her colleague: the step names her, the action names whom she acted for.
      action({
        seq: 7,
        kind: 'RECOMMEND',
        actor: { id: 'u7', name: 'Imran Hossain' },
        actingFor: { id: 'u6', name: 'Sadia Islam' },
        occurredAt: '2026-11-16T13:58:00Z',
        remark: 'Within appetite.',
      }),
    ],
  },
] as const satisfies readonly { round: number; actions: HistoryAction[] }[]

describe('timelineOf (the Sent board)', () => {
  it('starts with the resubmission, and gives each decided step its remark', () => {
    const t = timelineOf({ round: 2, progress }, rounds, 'u1', undefined)
    expect(t.start).toEqual({
      actor: { id: 'u1', name: 'Tanvir Ahmed' },
      again: true,
      at: '2026-11-14T09:00:00Z',
      remark: 'Valuation attached.',
    })
    expect(t.steps.map((s) => [s.step.title, s.remark])).toEqual([
      ['Head of Corporate Banking', 'Collateral is adequate.'],
      ['Credit risk analysts', 'Within appetite.'],
      ['Head of Credit', undefined],
      ['Managing Director', undefined],
    ])
    expect(t.newCount).toBe(0)
  })

  it('marks the steps decided by others since the last visit as new', () => {
    const t = timelineOf({ round: 2, progress }, rounds, 'u1', '2026-11-16T00:00:00Z')
    expect(t.steps.map((s) => s.isNew)).toEqual([false, true, false, false])
    expect(t.newCount).toBe(1)
    // The reader's own decision is never news to them.
    expect(timelineOf({ round: 2, progress }, rounds, 'u6', '2026-11-16T00:00:00Z').newCount).toBe(0)
  })

  it('puts each reminder under the step the memo waited at when it was sent', () => {
    const by = { id: 'u1', name: 'Tanvir Ahmed' }
    const sent = (at: string) => ({ by, at, recipients: 1 })
    const withReminders = [
      { ...rounds[0], reminders: [sent('2026-11-10T09:00:00Z')] },
      {
        ...rounds[1],
        reminders: [sent('2026-11-18T09:00:00Z'), sent('2026-11-15T09:00:00Z'), sent('2026-11-17T09:00:00Z')],
      },
    ]
    const t = timelineOf({ round: 2, progress }, withReminders, 'u1', undefined)
    expect(t.steps.map((s) => s.reminders.map((r) => r.at.slice(0, 10)))).toEqual([
      ['2026-11-15'],
      [],
      ['2026-11-17', '2026-11-18'],
      [],
    ])
    expect(t.earlier[0]?.reminders).toHaveLength(1)
  })

  it('folds earlier rounds, newest first, with what ended each', () => {
    const t = timelineOf({ round: 2, progress }, rounds, 'u1', undefined)
    expect(t.earlier).toHaveLength(1)
    const [first] = t.earlier
    expect(first?.round).toBe(1)
    expect(first?.endedBy?.kind).toBe('RETURN')
    expect(first?.actions.map((a) => a.kind)).toEqual(['SUBMIT', 'RECOMMEND', 'RETURN'])
  })

  it('keeps only the current round’s steps, and copes without history', () => {
    const old = step({ ordinal: 1, title: 'Old step', state: 'RETURNED', round: 1 })
    const t = timelineOf({ round: 2, progress: [old, ...progress] }, undefined, 'u1', undefined)
    expect(t.start).toBeUndefined()
    expect(t.earlier).toEqual([])
    expect(t.steps.map((s) => s.step.title)).not.toContain('Old step')
    expect(t.steps.every((s) => s.remark === undefined)).toBe(true)
  })
})
