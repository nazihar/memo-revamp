import type { IntlShape } from 'react-intl'
import type { SignatureSlotView } from '@/api/generated/types.gen'
import { sg } from './messages'

/** When a signature was made (the claimed time), as the minutes write a moment. */
export function signedWhen(intl: IntlShape, at: string): string {
  return intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' })
}

export function roleWords(intl: IntlShape, role: SignatureSlotView['role']): string {
  return intl.formatMessage(sg[role])
}

/** Where the request's newest revision is read (ranges, `inline`). */
export function documentUrl(requestId: string): string {
  return `/api/v1/signatures/requests/${encodeURIComponent(requestId)}/document`
}
