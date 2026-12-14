import { createIntl } from 'react-intl'
import { describe, expect, it } from 'vitest'
import type { MemoView, StepProgressView } from '@/api/generated/types.gen'
import { nextStepOf, nextWords } from './next-step'

const intl = createIntl({ locale: 'en' })

const step = (ordinal: number, state: StepProgressView['state'], who: string[], title = `Step ${String(ordinal)}`) =>
  ({
    ordinal,
    of: 3,
    round: 1,
    title,
    state,
    who: who.map((id) => ({ id, name: id === 'me' ? 'Farhana Rahman' : 'Imran Hossain' })),
  }) as StepProgressView

const view = (progress: StepProgressView[], allowed: MemoView['allowedActions'] = ['APPROVE', 'RETURN']) =>
  ({ progress, allowedActions: allowed, initiator: { id: 'ta', name: 'Tanvir Ahmed' } }) as unknown as MemoView

describe('what deciding does next (the `Memo` board, 2026-12-14)', () => {
  it('names the next step with its one person, and that returning goes back to the initiator', () => {
    const v = view([step(1, 'CURRENT', ['me']), step(2, 'UPCOMING', ['ih'], 'Chief Risk Officer')])
    expect(nextWords(intl, v, 'me')).toEqual({
      long: 'Approving sends it to Imran Hossain, Chief Risk Officer (step 2). Returning sends it back to Tanvir Ahmed to change.',
      short: 'Approving sends it to Imran Hossain, Chief Risk Officer.',
    })
  })

  it('says the reader is the last approver when nothing comes after their step', () => {
    const v = view([step(1, 'DONE', ['ih']), step(2, 'CURRENT', ['me'])], ['APPROVE'])
    expect(nextStepOf(v, 'me')).toBeNull()
    expect(nextWords(intl, v, 'me')?.short).toBe('You are the last approver.')
  })

  it('says nothing when another step of the round is still open, or the reader holds no step', () => {
    expect(nextStepOf(view([step(2, 'CURRENT', ['me']), step(2, 'CURRENT', ['ih'])]), 'me')).toBeUndefined()
    expect(nextWords(intl, view([step(1, 'CURRENT', ['ih']), step(2, 'UPCOMING', ['me'])]), 'me')).toBeUndefined()
    expect(nextWords(intl, view([step(1, 'CURRENT', ['me'])], ['OPINION']), 'me')).toBeUndefined()
  })

  it('recommends to the next step by its title when a group holds it', () => {
    const v = view(
      [step(1, 'CURRENT', ['me']), { ...step(2, 'UPCOMING', ['a', 'b'], 'Credit risk analysts') }],
      ['RECOMMEND'],
    )
    expect(nextWords(intl, v, 'me')?.long).toBe('Recommending sends it to Credit risk analysts (step 2).')
  })
})
