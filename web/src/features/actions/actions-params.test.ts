import { describe, expect, it } from 'vitest'
import { actionListParam, actionListsOf, parseActionsSearch, ragsOf } from './actions-params'

describe('the address of Actions', () => {
  it('keeps what is well formed and leaves the defaults out', () => {
    expect(parseActionsSearch({})).toEqual({})
    expect(parseActionsSearch({ list: 'mine' })).toEqual({ list: 'mine' })
    // Your part: given to you and to verify when absent; `all` when none is chosen; in the parts' order, once each.
    expect(parseActionsSearch({ list: 'verify,mine' })).toEqual({})
    expect(parseActionsSearch({ list: 'all', sort: 'changed' })).toEqual({ list: 'all', sort: 'changed' })
    expect(parseActionsSearch({ tab: 'actions', list: 'nope', sort: 'due', forum: '../x', rag: 'x' })).toEqual({})
    expect(parseActionsSearch({ forum: 42, rag: 'due_soon,overdue,overdue' })).toEqual({
      forum: '42',
      rag: 'overdue,due_soon',
    })
  })

  it('reads the parts and the words', () => {
    expect(actionListsOf({})).toEqual(['mine', 'verify'])
    expect(actionListsOf({ list: 'all' })).toEqual([])
    expect(actionListParam(['involved', 'mine'])).toBe('mine,involved')
    expect(actionListParam(['verify', 'mine'])).toBeUndefined()
    expect(actionListParam([])).toBe('all')
    expect(ragsOf({ rag: 'due_soon' })).toEqual(['due_soon'])
  })
})
