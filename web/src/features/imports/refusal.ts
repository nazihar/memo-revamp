import type { IntlShape } from 'react-intl'
import { isProblem } from '@/api/http'
import { answerText } from './codes'
import { im } from './messages'

/**
 * A step's refusal in words, for its "Not done" alert (owner feedback 2026-12-19: a refusal is said where the action
 * was, never in a passing toast): a moved-on batch, the API's code, or "That did not work…".
 */
export function stepRefusal(intl: IntlShape, error: unknown): string {
  const problem = isProblem(error) ? error : undefined
  if (problem?.status === 412) return intl.formatMessage(im.conflict)
  const code = problem?.errors?.[0]?.code ?? problem?.reason
  return code ? answerText(intl, code) : intl.formatMessage(im.failed)
}
