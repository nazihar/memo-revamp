// The notices a "Tell" step can send, by name (feature updates, item 20). The workflow keeps the key; the person told
// reads the same short notice for each ("News about ML-2026-0012"), which never says what was decided.
import { defineMessages, type IntlShape } from 'react-intl'

const nm = defineMessages({
  memoUpdate: { id: 'builder.notice.memoUpdate', defaultMessage: 'The memo reached this step' },
  memoDecided: { id: 'builder.notice.memoDecided', defaultMessage: 'The memo was decided' },
  creditDecided: { id: 'builder.notice.creditDecided', defaultMessage: 'The credit proposal was decided' },
  unset: { id: 'builder.notice.unset', defaultMessage: 'none' },
})

const other = defineMessages<{ other: { key: string } }>({
  other: { id: 'builder.notice.other', defaultMessage: 'Another notice ({key})' },
})

export const NOTICES = ['memoUpdate', 'memoDecided', 'creditDecided'] as const

/** A notice's name; one a workflow was imported with is named by its key. */
export function noticeLabel(intl: IntlShape, key: string): string {
  if (key === '') return intl.formatMessage(nm.unset)
  const known = NOTICES.find((n) => n === key)
  return known ? intl.formatMessage(nm[known]) : intl.formatMessage(other.other, { key })
}
