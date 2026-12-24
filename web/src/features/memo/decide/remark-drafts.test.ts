import { afterEach, describe, expect, it } from 'vitest'
import type { MemoView } from '@/api/generated/types.gen'
import type { DecisionValues } from './decision-kinds'
import { forgetRemarks, keepRemark, keptRemark } from './remark-drafts'

const memo = (id: string, task: string) => ({ id, myTask: { id: task } }) as MemoView
const draft = (remark: string) => ({ values: { remark } as DecisionValues, doc: null })

/** Whether the browser asks before the tab closes. */
function asksBeforeUnload() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('remarks typed and not sent (item 16)', () => {
  const m = memo('m1', 'k1')

  afterEach(() => {
    forgetRemarks('ann', m, 'approve')
    forgetRemarks('ben', m, 'approve')
  })

  it('belong to one person, one task and one decision', () => {
    keepRemark('ann', m, 'return', draft('Add annex B'))
    expect(keptRemark('ann', m, 'return')?.values.remark).toBe('Add annex B')
    expect(keptRemark('ben', m, 'return')).toBeUndefined()
    expect(keptRemark('ann', m, 'approve')).toBeUndefined()
    expect(keptRemark('ann', memo('m1', 'k2'), 'return')).toBeUndefined()
  })

  it('go when the text is cleared', () => {
    keepRemark('ann', m, 'return', draft('Add annex B'))
    keepRemark('ann', m, 'return', draft('  '))
    expect(keptRemark('ann', m, 'return')).toBeUndefined()
  })

  it('all go once a decision ends the task, and only then does the tab close without asking', () => {
    keepRemark('ann', m, 'return', draft('Add annex B'))
    keepRemark('ann', m, 'reject', draft('Not within the limits'))
    expect(asksBeforeUnload()).toBe(true)
    forgetRemarks('ann', m, 'approve')
    expect(keptRemark('ann', m, 'return')).toBeUndefined()
    expect(keptRemark('ann', m, 'reject')).toBeUndefined()
    expect(asksBeforeUnload()).toBe(false)
  })
})
