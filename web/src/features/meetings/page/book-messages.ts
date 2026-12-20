import { defineMessages } from 'react-intl'

/**
 * The "Board book" panel on the officers' Agenda tab and its viewer (Phase 5 E01 T5, design §6). In the `meetingPage`
 * catalogue part, loaded on `/meetings` pages only.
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
  viewerTitle: { meeting: string }
  viewerTitleAs: { meeting: string; name: string }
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
  viewerTitle: { id: 'meetingPage.book.viewerTitle', defaultMessage: 'Board book · {meeting}' },
  viewerTitleAs: { id: 'meetingPage.book.viewerTitleAs', defaultMessage: 'Board book · {meeting} · as {name}' },
})
