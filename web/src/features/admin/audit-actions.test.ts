// Audit actions in plain words (feature updates, item 20): the contract's codes all have words.
import { createIntl } from 'react-intl'
import { describe, expect, it } from 'vitest'
import contract from '../../../../contracts/audit-actions.json'
import { actionChoices, actionFilterText, actionText, KNOWN_ACTIONS } from './audit-actions'
import { humanised } from '@/lib/humanised'
import { fieldWords, valueWords } from './audit-words'

const intl = createIntl({ locale: 'en', onError: () => undefined })

describe('audit actions', () => {
  it('has words for exactly the actions the backend records', () => {
    expect([...KNOWN_ACTIONS].sort()).toEqual([...contract].sort())
  })

  it('says each action by one text of its own, so the filter never offers two alike', () => {
    const labels = actionChoices(intl).map((c) => c.label)
    expect(new Set(labels).size).toBe(labels.length)
    expect(labels.some((l) => /[._]/.test(l))).toBe(false)
  })

  it('offers each kind as a whole first, and only the kinds asked for', () => {
    const choices = actionChoices(intl, ['book', 'vote'])
    expect(choices.slice(0, 2)).toEqual([
      { value: 'book.', label: 'Board books: everything' },
      { value: 'vote.', label: 'Votes: everything' },
    ])
    expect(choices.every((c) => /^(book|vote)\./.test(c.value))).toBe(true)
    expect(actionFilterText(intl, 'book.copies.issued')).toBe('Board book copies issued')
  })

  it('reads an unknown code as words', () => {
    expect(actionText(intl, 'memo.brand_new')).toBe('Memo · Brand new')
  })
})

describe('recorded values in words', () => {
  const words = { people: { 'u-1': 'Leena Begum' }, yes: 'Yes', no: 'No', authenticator: 'Authenticator app' }

  it('names people, states, days and yes or no', () => {
    expect(valueWords(intl, 'u-1', words)).toBe('Leena Begum')
    expect(valueWords(intl, 'IN_REVIEW', words)).toBe('In review')
    expect(valueWords(intl, 'TOTP', words)).toBe('Authenticator app')
    expect(valueWords(intl, '2026-12-24', words)).toBe('Dec 24, 2026')
    expect(valueWords(intl, false, words)).toBe('No')
    expect(valueWords(intl, ['u-1', 'other'], words)).toBe('Leena Begum, other')
  })

  it('leaves what it does not know as recorded', () => {
    expect(valueWords(intl, 'Credit Risk', words)).toBeUndefined()
    expect(valueWords(intl, 'CRP', words)).toBeUndefined()
    expect(valueWords(intl, 12, words)).toBeUndefined()
    expect(valueWords(intl, null, words)).toBeUndefined()
  })

  it('says a field without its code', () => {
    expect(fieldWords('validFrom')).toBe('Valid from')
    expect(fieldWords('userId')).toBe('User')
    expect(fieldWords('id')).toBe('Id')
    expect(humanised('')).toBe('')
  })
})
