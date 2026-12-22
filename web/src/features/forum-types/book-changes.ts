import { defineMessages, type IntlShape } from 'react-intl'
import type { Change } from './changes'
import { shownNumber, type TypeSettings } from './settings'

/**
 * The book policy's lines in the changes view (Phase 5 E03 T6, board B6, design E03 §1.1): what members may do with their
 * copy, and after how many idle minutes the book closes. The ids are under `forumTypes.changes`, so they load with the
 * committee-type pages.
 */
const fbc = defineMessages({
  members: { id: 'forumTypes.changes.bookMembers', defaultMessage: 'Board book: what members may do with their copy' },
  readOnly: { id: 'forumTypes.changes.bookMembers.readOnly', defaultMessage: 'Read only' },
  print: { id: 'forumTypes.changes.bookMembers.print', defaultMessage: 'Print' },
  printAndDownload: { id: 'forumTypes.changes.bookMembers.printAndDownload', defaultMessage: 'Print and download' },
  idle: { id: 'forumTypes.changes.bookIdle', defaultMessage: 'Board book: close the book after' },
})

const fbcv = defineMessages<{ idleValue: { minutes: number } }>({
  idleValue: {
    id: 'forumTypes.changes.bookIdle.value',
    defaultMessage: '{minutes, plural, one {# minute} other {# minutes}} without use',
  },
})

type Book = TypeSettings['book']

/** The book policy's two lines (design E03 §1.1); an empty number reads as [none]. */
export function bookChanges(
  intl: IntlShape,
  before: TypeSettings,
  after: TypeSettings,
  none: string,
  changes: Change[],
) {
  const scalar = (id: string, what: string, x: string, y: string) => {
    if (x !== y) changes.push({ id, what, before: x, after: y })
  }
  const members = (b: Book) =>
    intl.formatMessage(
      b.members === 'READ_ONLY' ? fbc.readOnly : b.members === 'PRINT_AND_DOWNLOAD' ? fbc.printAndDownload : fbc.print,
    )
  scalar('bookMembers', intl.formatMessage(fbc.members), members(before.book), members(after.book))
  const idle = (b: Book) => {
    const minutes = shownNumber(b.idleMinutes)
    return minutes == null ? none : intl.formatMessage(fbcv.idleValue, { minutes })
  }
  scalar('bookIdle', intl.formatMessage(fbc.idle), idle(before.book), idle(after.book))
}
