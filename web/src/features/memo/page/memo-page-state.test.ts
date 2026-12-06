import { describe, expect, it } from 'vitest'
import type { MemoView } from '@/api/generated/types.gen'
import { MEMO_TABS, pageModel, tabOf, type PageModel } from './memo-page-state'
import { backTargetOf, parseMemoSearch } from './memo-search'

const base: MemoView = {
  origin: 'NATIVE',
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: 'CR/2026/0142',
  subject: 'Working capital line',
  type: { id: 't1', name: 'Credit proposal' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'IN_REVIEW',
  initiator: { id: 'alice', name: 'Alice Author' },
  route: [],
  round: 1,
  holders: [],
  sendBackTargets: [],
  allowedActions: [],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-10T08:00:00Z',
  version: 1,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: false,
  coauthors: [{ id: 'cora', name: 'Cora Coauthor' }],
  rendition: 'NONE',
}

const task = (role: 'DECIDE' | 'OPINION' | 'CLARIFY') => ({ id: 'k1', role, waiting: false, shared: false })

type Row = [
  label: string,
  view: Partial<MemoView>,
  me: string,
  expected: Pick<PageModel, 'kind' | 'reader' | 'lead' | 'firstCard' | 'phone'> & {
    outcome: PageModel['outcome']
    finalRecord?: boolean
    copy?: boolean
  },
]

/** Design §3's table, row by row: status × who reads. */
const rows: Row[] = [
  [
    'in review, a DECIDE task',
    { myTask: task('DECIDE') },
    'bob',
    { kind: 'read', reader: 'decider', outcome: null, lead: [], firstCard: 'decision', phone: 'pills' },
  ],
  [
    'in review, an OPINION task',
    { myTask: task('OPINION') },
    'bob',
    { kind: 'read', reader: 'opinion', outcome: null, lead: ['question'], firstCard: 'opinion', phone: 'pills' },
  ],
  [
    'in review, a CLARIFY task',
    { myTask: task('CLARIFY') },
    'alice',
    { kind: 'read', reader: 'answerer', outcome: null, lead: ['question'], firstCard: 'answer', phone: 'pills' },
  ],
  [
    'in review, the initiator',
    {},
    'alice',
    { kind: 'read', reader: 'author', outcome: null, lead: [], firstCard: 'waiting', phone: 'pills' },
  ],
  [
    'in review, a co-author',
    {},
    'cora',
    { kind: 'read', reader: 'author', outcome: null, lead: [], firstCard: 'waiting', phone: 'pills' },
  ],
  [
    'in review, anyone else',
    { readingAs: 'APPROVER' },
    'dave',
    { kind: 'read', reader: 'other', outcome: null, lead: [], firstCard: null, phone: 'pills' },
  ],
  [
    'in review, a copy, even with a task in the view',
    { readingAs: 'COPY', myTask: task('DECIDE') },
    'erin',
    { kind: 'read', reader: 'other', copy: true, outcome: null, lead: [], firstCard: null, phone: 'pills' },
  ],
  [
    'returned, the initiator',
    { status: 'RETURNED', readingAs: 'INITIATOR' },
    'alice',
    {
      kind: 'read',
      reader: 'author',
      outcome: { tone: 'warn', toYou: true },
      lead: ['whatToChange'],
      firstCard: 'backWithYou',
      phone: 'rows',
    },
  ],
  [
    'returned, others',
    { status: 'RETURNED' },
    'dave',
    {
      kind: 'read',
      reader: 'other',
      outcome: { tone: 'warn', toYou: false },
      lead: ['whatToChange'],
      firstCard: null,
      phone: 'rows',
    },
  ],
  [
    'approved',
    { status: 'APPROVED' },
    'dave',
    {
      kind: 'read',
      reader: 'other',
      outcome: { tone: 'ok' },
      lead: ['finalDecision'],
      finalRecord: true,
      firstCard: 'approvals',
      phone: 'rows',
    },
  ],
  [
    'closed',
    { status: 'CLOSED' },
    'alice',
    {
      kind: 'read',
      reader: 'author',
      outcome: { tone: 'neutral' },
      lead: ['closingRemark', 'finalDecision'],
      finalRecord: true,
      firstCard: 'approvals',
      phone: 'rows',
    },
  ],
  [
    'rejected',
    { status: 'REJECTED' },
    'alice',
    {
      kind: 'read',
      reader: 'author',
      outcome: { tone: 'danger' },
      lead: ['reasonRejected', 'tryAgain'],
      firstCard: 'stopped',
      phone: 'rows',
    },
  ],
  [
    'withdrawn',
    { status: 'WITHDRAWN' },
    'dave',
    {
      kind: 'read',
      reader: 'other',
      outcome: { tone: 'neutral' },
      lead: ['reasonWithdrawn', 'tryAgain'],
      firstCard: 'stopped',
      phone: 'rows',
    },
  ],
  [
    'cancelled',
    { status: 'CANCELLED' },
    'dave',
    {
      kind: 'read',
      reader: 'other',
      outcome: { tone: 'neutral' },
      lead: ['reasonCancelled', 'stillStands'],
      firstCard: 'stopped',
      phone: 'rows',
    },
  ],
  [
    'discarded, the initiator',
    { status: 'DISCARDED', reference: null },
    'alice',
    {
      kind: 'read',
      reader: 'author',
      outcome: { tone: 'neutral' },
      lead: ['ifStillNeeded'],
      firstCard: 'planned',
      phone: 'rows',
    },
  ],
  [
    'a draft',
    { status: 'DRAFT', reference: null },
    'alice',
    { kind: 'draft', reader: 'author', outcome: null, lead: [], firstCard: null, phone: 'pills' },
  ],
  [
    'imported',
    { origin: 'IMPORTED', status: 'APPROVED', initiator: null },
    'dave',
    {
      kind: 'imported',
      reader: 'other',
      outcome: { tone: 'neutral' },
      lead: [],
      firstCard: 'legacyHistory',
      phone: 'rows',
    },
  ],
]

describe('the page model (redesign E05 design §3)', () => {
  it.each(rows)('%s', (_label, view, me, expected) => {
    const model = pageModel({ ...base, ...view }, me)
    expect(model).toMatchObject({ finalRecord: false, copy: false, ...expected })
  })

  it('gives every read page the five tabs in Rules §5 order, and the imported memo its four', () => {
    expect(pageModel(base, 'alice').tabs).toEqual(['overview', 'notes', 'attachments', 'links', 'history'])
    expect(pageModel({ ...base, origin: 'IMPORTED' }, 'alice').tabs).toEqual([
      'overview',
      'attachments',
      'links',
      'history',
    ])
  })

  it('takes the tab from the address, and the Overview for one the page does not have', () => {
    const model = pageModel(base, 'alice')
    expect(tabOf(model, 'notes')).toBe('notes')
    expect(tabOf(model, undefined)).toBe('overview')
    expect(tabOf(model, 'nonsense')).toBe('overview')
    expect(tabOf(pageModel({ ...base, origin: 'IMPORTED' }, 'alice'), 'notes')).toBe('overview')
    expect(MEMO_TABS[0]).toBe('overview')
  })
})

describe('the memo page address (design §4.1, §4.3)', () => {
  it('keeps only known tabs and origins: fixed words or an id, never other text', () => {
    expect(parseMemoSearch({ tab: 'notes', from: 'search' })).toEqual({ tab: 'notes', from: 'search' })
    expect(parseMemoSearch({ tab: 'overview' })).toEqual({})
    expect(parseMemoSearch({ tab: 'secret words', from: 'budget transfer' })).toEqual({})
    expect(parseMemoSearch({ from: 'committee:f-1' })).toEqual({ from: 'committee:f-1' })
    expect(parseMemoSearch({ from: 'committee:a b' })).toEqual({})
  })

  it('leads back to the Inbox tab, Search, Home, Notifications or the committee', () => {
    expect(backTargetOf('sent')).toEqual({ kind: 'inbox', tab: 'sent' })
    expect(backTargetOf(undefined)).toEqual({ kind: 'inbox' })
    expect(backTargetOf('search')).toEqual({ kind: 'search' })
    expect(backTargetOf('home')).toEqual({ kind: 'home' })
    expect(backTargetOf('notifications')).toEqual({ kind: 'notifications' })
    expect(backTargetOf('committee:f-1')).toEqual({ kind: 'committee', forumId: 'f-1' })
  })
})
