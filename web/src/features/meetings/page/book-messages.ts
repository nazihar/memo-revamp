import { defineMessages, type IntlShape } from 'react-intl'

/**
 * The "Board book" panel on the officers' Agenda tab and its viewer (Phase 5 E01 T5, design §6), with the readers'
 * copies and what changed (E02 T4, design §6). In the `meetingPage` catalogue part, loaded on `/meetings` pages only.
 */
export const bk = defineMessages({
  title: { id: 'meetingPage.book.title', defaultMessage: 'Board book' },
  none: { id: 'meetingPage.book.none', defaultMessage: 'The book is made when the agenda is published.' },
  planning: { id: 'meetingPage.book.planning', defaultMessage: 'Planning the book for each reader…' },
  waiting: {
    id: 'meetingPage.book.waiting',
    defaultMessage: 'Waiting for papers to finish converting. The book is compiled as soon as they are ready.',
  },
  failed: { id: 'meetingPage.book.failed', defaultMessage: 'The book could not be compiled.' },
  yours: { id: 'meetingPage.book.yours', defaultMessage: 'Yours' },
  open: { id: 'meetingPage.book.open', defaultMessage: 'Open the book' },
  seeSomeone: { id: 'meetingPage.book.seeSomeone', defaultMessage: 'See someone’s book' },
  compileAgain: { id: 'meetingPage.book.compileAgain', defaultMessage: 'Compile again' },
  compileAsked: { id: 'meetingPage.book.compileAsked', defaultMessage: 'The book will be compiled again.' },
  NOTHING_TO_COMPILE: {
    id: 'meetingPage.book.nothingToCompile',
    defaultMessage: 'There is nothing to compile again: every version is ready or on its way.',
  },
  tooOften: {
    id: 'meetingPage.book.tooOften',
    defaultMessage: 'The book has been asked for too often in the last hour. Try again later.',
  },
  compileRefused: {
    id: 'meetingPage.book.compileRefused',
    defaultMessage: 'The book could not be compiled again. Try again, or reload the page.',
  },
  readFailed: { id: 'meetingPage.book.readFailed', defaultMessage: 'Where the board book stands could not be read.' },
  // Why a version failed, or why the meeting's plan was refused, in words.
  TOO_MANY_PAGES: {
    id: 'meetingPage.book.reason.tooManyPages',
    defaultMessage: 'The book is longer than the organisation’s page limit.',
  },
  TIME_LIMIT: { id: 'meetingPage.book.reason.timeLimit', defaultMessage: 'Compiling it took longer than allowed.' },
  SPOOL_FULL: {
    id: 'meetingPage.book.reason.spoolFull',
    defaultMessage: 'The server ran out of working space while compiling it.',
  },
  GAVE_UP: {
    id: 'meetingPage.book.reason.gaveUp',
    defaultMessage: 'The papers could not be read after several tries.',
  },
  TOO_MANY_VIEWS: {
    id: 'meetingPage.book.reason.tooManyViews',
    defaultMessage: 'The readers see too many different versions of the agenda (more than 60).',
  },
  PLAN_TOO_LARGE: {
    id: 'meetingPage.book.reason.planTooLarge',
    defaultMessage: 'The agenda has too many papers to make a book of.',
  },
  otherReason: { id: 'meetingPage.book.reason.other', defaultMessage: 'Something went wrong while compiling it.' },
  // See someone's book
  seeTitle: { id: 'meetingPage.book.see.title', defaultMessage: 'See someone’s book' },
  seeLead: {
    id: 'meetingPage.book.see.lead',
    defaultMessage: 'The book as this person reads it now. Opening it is recorded with their name.',
  },
  person: { id: 'meetingPage.book.see.person', defaultMessage: 'Person' },
  searchPeople: { id: 'meetingPage.book.see.search', defaultMessage: 'Search people' },
  noPeople: { id: 'meetingPage.book.see.noPeople', defaultMessage: 'No one found' },
  openTheirs: { id: 'meetingPage.book.see.open', defaultMessage: 'Open their book' },
  cancel: { id: 'meetingPage.book.see.cancel', defaultMessage: 'Cancel' },
  RECUSED: {
    id: 'meetingPage.book.see.recused',
    defaultMessage: 'You declared an interest in an item of this meeting, so you cannot see others’ books.',
  },
  // The readers' copies (E02 T4)
  copiesBar: { id: 'meetingPage.book.copies.bar', defaultMessage: 'Copies made' },
  myCopyMaking: {
    id: 'meetingPage.book.copies.mineMaking',
    defaultMessage: 'Your copy is being made. Until it is, Open the book opens the book without your name.',
  },
  // What changed in a revision (E02 T4)
  changesReading: { id: 'meetingPage.book.changes.reading', defaultMessage: 'Reading what changed…' },
  changesFailed: { id: 'meetingPage.book.changes.failed', defaultMessage: 'What changed could not be read.' },
  changesCountsOnly: {
    id: 'meetingPage.book.changes.countsOnly',
    defaultMessage: 'You declared an interest in an item of this meeting, so only the numbers are shown.',
  },
  changesDetails: {
    id: 'meetingPage.book.changes.details',
    defaultMessage: 'The meeting’s date, time, place or mode changed.',
  },
  flagAdded: { id: 'meetingPage.book.flag.added', defaultMessage: 'new' },
  flagNowInBook: { id: 'meetingPage.book.flag.nowInBook', defaultMessage: 'now in full, no longer a placeholder' },
  flagNowPlaceholder: { id: 'meetingPage.book.flag.nowPlaceholder', defaultMessage: 'now a placeholder' },
  flagRetitled: { id: 'meetingPage.book.flag.retitled', defaultMessage: 'retitled' },
  flagPaperAdded: { id: 'meetingPage.book.flag.paperAdded', defaultMessage: 'paper added' },
  flagPaperReplaced: { id: 'meetingPage.book.flag.paperReplaced', defaultMessage: 'paper replaced' },
  flagOther: { id: 'meetingPage.book.flag.other', defaultMessage: 'changed' },
  NOT_IN_AUDIENCE: {
    id: 'meetingPage.book.see.notInAudience',
    defaultMessage: 'The meeting is not for this person, so there is no book of theirs.',
  },
})

export const bkv = defineMessages<{
  ready: { revision: number; pages: number }
  unchangedSince: { revision: number }
  versions: { books: number; people: number }
  compiling: { done: number; total: number }
  compilingSaid: { done: number }
  partlyFailed: { failed: number }
  unavailable: { count: number }
  unavailableNamed: { count: number; titles: string }
  unavailableSome: { count: number; titles: string }
  waitingFor: { count: number }
  tooManyPages: { cap: number }
  copiesMaking: { ready: number; wanted: number }
  copiesMakingSaid: { done: number }
  copiesReady: { count: number }
  copiesFailed: { count: number }
  changesTitle: { revision: number }
  changesWho: { changed: number; unchanged: number }
  changesGroup: { readers: number; items: number }
  changesFirst: { readers: number }
  changesRemoved: { count: number }
  changeLine: { number: string; changes: string }
  changeLineTitled: { number: string; title: string; changes: string }
  flagMoved: { number: string }
  flagPaperRemoved: { count: number }
  viewerTitle: { meeting: string }
  viewerTitleAs: { meeting: string; name: string }
  viewerTitlePlain: { meeting: string }
  viewerTitleCopyFor: { meeting: string; name: string }
  viewerTitleAsPlain: { meeting: string; name: string }
}>({
  ready: {
    id: 'meetingPage.book.ready',
    defaultMessage: 'Revision {revision} · {pages, plural, one {# page} other {# pages}}',
  },
  unchangedSince: {
    id: 'meetingPage.book.unchangedSince',
    defaultMessage: 'Unchanged since revision {revision}',
  },
  versions: {
    id: 'meetingPage.book.versions',
    defaultMessage:
      '{books, plural, one {One version} other {# versions}} for {people, plural, one {# person} other {# people}}',
  },
  compiling: { id: 'meetingPage.book.compiling', defaultMessage: 'Compiling… {done} of {total} pages' },
  compilingSaid: {
    id: 'meetingPage.book.compilingSaid',
    defaultMessage: 'Compiling the board book: {done, number, percent} done',
  },
  partlyFailed: {
    id: 'meetingPage.book.partlyFailed',
    defaultMessage:
      '{failed, plural, one {One version} other {# versions}} of the book could not be compiled; the others are ready.',
  },
  unavailable: {
    id: 'meetingPage.book.unavailable',
    defaultMessage:
      '{count, plural, one {# paper could not be included} other {# papers could not be included}}: the book shows a page in its place.',
  },
  // E01's missing words (E02 T4)
  unavailableNamed: {
    id: 'meetingPage.book.unavailableNamed',
    defaultMessage:
      '{count, plural, one {# paper could not be included: {titles}. The book shows a page in its place.} other {# papers could not be included: {titles}. The book shows a page in their place.}}',
  },
  unavailableSome: {
    id: 'meetingPage.book.unavailableSome',
    defaultMessage:
      '{count, plural, one {# paper could not be included, among them {titles}. The book shows a page in its place.} other {# papers could not be included, among them {titles}. The book shows a page in their place.}}',
  },
  waitingFor: {
    id: 'meetingPage.book.waitingFor',
    defaultMessage:
      'Waiting for {count, plural, one {# paper} other {# papers}} to finish converting. The book is compiled as soon as they are ready.',
  },
  tooManyPages: {
    id: 'meetingPage.book.reason.tooManyPagesCap',
    defaultMessage: 'The book is longer than the organisation’s limit of {cap, number} pages.',
  },
  // The readers' copies (E02 T4)
  copiesMaking: {
    id: 'meetingPage.book.copies.making',
    defaultMessage: 'Making copies… {ready} of {wanted}',
  },
  copiesMakingSaid: {
    id: 'meetingPage.book.copies.makingSaid',
    defaultMessage: 'Making the readers’ copies: {done, number, percent} done',
  },
  copiesReady: {
    id: 'meetingPage.book.copies.ready',
    defaultMessage: '{count, plural, one {# copy made} other {# copies made}}, each marked with its reader’s name',
  },
  copiesFailed: {
    id: 'meetingPage.book.copies.failed',
    defaultMessage: '{count, plural, one {# copy could not be made.} other {# copies could not be made.}}',
  },
  // What changed in a revision (E02 T4)
  changesTitle: { id: 'meetingPage.book.changes.title', defaultMessage: 'What changed in revision {revision}' },
  changesWho: {
    id: 'meetingPage.book.changes.who',
    defaultMessage:
      'New version for {changed, plural, one {# person} other {# people}} · {unchanged, number} unchanged',
  },
  changesGroup: {
    id: 'meetingPage.book.changes.group',
    defaultMessage:
      '{readers, plural, one {# person} other {# people}}: {items, plural, =0 {no item changed} one {# item changed} other {# items changed}}',
  },
  changesFirst: {
    id: 'meetingPage.book.changes.first',
    defaultMessage: '{readers, plural, one {# person} other {# people}}: their first copy',
  },
  changesRemoved: {
    id: 'meetingPage.book.changes.removed',
    defaultMessage: '{count, plural, one {# item no longer in the book} other {# items no longer in the book}}',
  },
  changeLine: { id: 'meetingPage.book.changes.line', defaultMessage: 'Item {number}: {changes}' },
  changeLineTitled: {
    id: 'meetingPage.book.changes.lineTitled',
    defaultMessage: 'Item {number} · {title}: {changes}',
  },
  flagMoved: { id: 'meetingPage.book.flag.moved', defaultMessage: 'moved from item {number}' },
  flagPaperRemoved: {
    id: 'meetingPage.book.flag.paperRemoved',
    defaultMessage: '{count, plural, one {a paper removed} other {# papers removed}}',
  },
  viewerTitle: { id: 'meetingPage.book.viewerTitle', defaultMessage: 'Board book · {meeting}' },
  viewerTitleAs: { id: 'meetingPage.book.viewerTitleAs', defaultMessage: 'Board book · {meeting} · as {name}' },
  viewerTitlePlain: {
    id: 'meetingPage.book.viewerTitlePlain',
    defaultMessage: 'Board book · {meeting} · not marked with a name',
  },
  viewerTitleCopyFor: { id: 'meetingPage.book.viewerTitleCopyFor', defaultMessage: 'Copy for {name} · {meeting}' },
  viewerTitleAsPlain: {
    id: 'meetingPage.book.viewerTitleAsPlain',
    defaultMessage: 'Board book · {meeting} · as {name} · their copy is not made yet',
  },
})

/** A changed line's flags in words: "paper replaced, moved from item 4". */
export function flagWords(
  intl: IntlShape,
  item: { flags?: string[]; oldNumber?: string | null; papersRemoved?: number },
): string {
  const words = (item.flags ?? []).map((flag) => {
    switch (flag) {
      case 'ADDED':
        return intl.formatMessage(bk.flagAdded)
      case 'NOW_IN_BOOK':
        return intl.formatMessage(bk.flagNowInBook)
      case 'NOW_PLACEHOLDER':
        return intl.formatMessage(bk.flagNowPlaceholder)
      case 'RETITLED':
        return intl.formatMessage(bk.flagRetitled)
      case 'MOVED':
        return item.oldNumber
          ? intl.formatMessage(bkv.flagMoved, { number: item.oldNumber })
          : intl.formatMessage(bk.flagOther)
      case 'PAPER_ADDED':
        return intl.formatMessage(bk.flagPaperAdded)
      case 'PAPER_REPLACED':
        return intl.formatMessage(bk.flagPaperReplaced)
      case 'PAPER_REMOVED':
        return intl.formatMessage(bkv.flagPaperRemoved, { count: Math.max(item.papersRemoved ?? 1, 1) })
      default:
        return intl.formatMessage(bk.flagOther)
    }
  })
  const said = [...new Set(words)]
  return intl.formatList(said.length ? said : [intl.formatMessage(bk.flagOther)], { type: 'conjunction' })
}
