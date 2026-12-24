import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/**
 * What the viewer shows (redesign E09 T3, design §5): a paper, a reader's copy, the record or the template's sample; and
 * a signed extract (Phase 5 E06 T5), opened from the resolution's page; a meeting's board book (Phase 5 E01 T5), the one
 * use with the PDF's outline beside the pages; or the reader's own copy of their board book in the book viewer (`myBook`,
 * Phase 5 E03 T5), with its outline too; a written decision with its signed answers (`decision`, ADR-0084); or a version of
 * a memo's document on its reading page (`memo`; feature updates, item 2) and where its signatures are placed.
 */
export type DocUse = 'paper' | 'copy' | 'record' | 'template' | 'extract' | 'book' | 'myBook' | 'decision' | 'memo'

/** The viewer's own words, in the `docViewer` catalogue part (the meeting pages and the committee type editor). */
export const dv = defineMessages({
  pages: { id: 'docViewer.pages', defaultMessage: 'Pages' },
  zoomOut: { id: 'docViewer.zoomOut', defaultMessage: 'Zoom out' },
  zoomIn: { id: 'docViewer.zoomIn', defaultMessage: 'Zoom in' },
  fitWidth: { id: 'docViewer.fitWidth', defaultMessage: 'Fit width' },
  tryAgain: { id: 'docViewer.tryAgain', defaultMessage: 'Try again' },
  contents: { id: 'docViewer.bookmarks', defaultMessage: 'Bookmarks' },
})

/** Where the reader is: "3 / 40" in the bar, "Page 3 of 40" for screen readers and as each page's name. */
export const dvPage = defineMessages<Record<'page' | 'counter', { page: number; pages: number }>>({
  page: { id: 'docViewer.page', defaultMessage: 'Page {page} of {pages}' },
  counter: { id: 'docViewer.counter', defaultMessage: '{page} / {pages}' },
})

/** Back, in each use's words; the template's names the organisation's committee (ADR-0032). */
const backs = defineMessages<
  Record<'agenda' | 'minutes' | 'committeeType' | 'resolution' | 'meeting' | 'memo', TermValues>
>({
  agenda: { id: 'docViewer.back.agenda', defaultMessage: 'Back to the agenda' },
  minutes: { id: 'docViewer.back.minutes', defaultMessage: 'Back to the minutes' },
  committeeType: { id: 'docViewer.back.committeeType', defaultMessage: 'Back to the {forum} type' },
  resolution: { id: 'docViewer.back.resolution', defaultMessage: 'Back to the resolution' },
  meeting: { id: 'docViewer.back.meeting', defaultMessage: 'Back to the meeting' },
  memo: { id: 'docViewer.back.memo', defaultMessage: 'Back to the memo' },
})

const words = defineMessages({
  memoOpening: { id: 'docViewer.memo.loading', defaultMessage: 'Opening the document…' },
  memoMaking: {
    id: 'docViewer.memo.making',
    defaultMessage: 'This version is being prepared for reading. It opens by itself when it is ready.',
  },
  memoMissing: { id: 'docViewer.memo.missing', defaultMessage: 'This document is not available to you.' },
  memoFailed: {
    id: 'docViewer.memo.failed',
    defaultMessage: 'The document could not be shown. Try again, or download it.',
  },
  memoNotPossible: {
    id: 'docViewer.memo.notPossible',
    defaultMessage: 'This version cannot be shown here. Download it to open it.',
  },
  loadingPaper: { id: 'docViewer.paper.loading', defaultMessage: 'Loading the paper…' },
  paperNotReady: {
    id: 'docViewer.paper.notReady',
    defaultMessage: 'This paper is still being prepared. Try again in a few minutes.',
  },
  paperMissing: {
    id: 'docViewer.paper.missing',
    defaultMessage: 'That paper is not on this agenda, or it is not shown to you.',
  },
  paperFailed: {
    id: 'docViewer.paper.failed',
    defaultMessage: 'The paper could not be shown. Try again, or ask the secretary.',
  },
  openingMinutes: { id: 'docViewer.minutes.loading', defaultMessage: 'Opening the minutes…' },
  openingExtract: { id: 'docViewer.extract.loading', defaultMessage: 'Opening the extract…' },
  copyMaking: {
    id: 'docViewer.copy.making',
    defaultMessage: 'The copy is being made. It opens by itself when it is ready.',
  },
  recordMaking: {
    id: 'docViewer.record.making',
    defaultMessage: 'The approved minutes are being made into the record. They open by themselves when ready.',
  },
  copyMissing: { id: 'docViewer.copy.missing', defaultMessage: 'This copy is not available to you.' },
  copyFailed: { id: 'docViewer.copy.failed', defaultMessage: 'The copy could not be shown. Try again later.' },
  recordFailed: {
    id: 'docViewer.record.failed',
    defaultMessage: 'The record could not be made; the secretary has been told.',
  },
  templateProblems: {
    id: 'docViewer.template.problems',
    defaultMessage: 'Fix the template’s problems first: the preview needs a template memo can fill.',
  },
  bookOpening: { id: 'docViewer.book.loading', defaultMessage: 'Opening the board book…' },
  bookMaking: {
    id: 'docViewer.book.making',
    defaultMessage: 'This board book is being compiled. It opens by itself when it is ready.',
  },
  bookMissing: {
    id: 'docViewer.book.missing',
    defaultMessage: 'This board book is not available to you, or a newer one has replaced it.',
  },
  bookFailed: {
    id: 'docViewer.book.failed',
    defaultMessage: 'The board book could not be shown. Try again, or compile it again from the meeting.',
  },
  // The reader's own copy in the book viewer (Phase 5 E03 T5).
  myBookPreparing: { id: 'docViewer.book.preparing', defaultMessage: 'Your book is being prepared.' },
  myBookGone: {
    id: 'docViewer.book.gone',
    defaultMessage: 'This book is no longer available to you. An item in it may have changed.',
  },
  myBookFailed: { id: 'docViewer.book.readFailed', defaultMessage: 'Your book could not be read. Try again.' },
  decisionOpening: { id: 'docViewer.decision.loading', defaultMessage: 'Opening the decision…' },
  decisionMissing: { id: 'docViewer.decision.missing', defaultMessage: 'This decision is not available to you.' },
  decisionFailed: { id: 'docViewer.decision.failed', defaultMessage: 'The decision could not be shown. Try again.' },
  templateTooMany: {
    id: 'docViewer.template.tooMany',
    defaultMessage: 'Too many previews in the last minute. Wait a moment, then try again.',
  },
})

type Said = (typeof words)[keyof typeof words]

/** A use's words for each of its states. */
export interface UseWords {
  back: (typeof backs)[keyof typeof backs]
  opening: Said
  /** Being made, asked again by itself. */
  making: Said
  /** Still being prepared, with Try again (a paper's 409 `PAPER_NOT_READY`). */
  notReady: Said
  notAvailable: Said
  failed: Said
}

const minutes: UseWords = {
  back: backs.minutes,
  opening: words.openingMinutes,
  making: words.copyMaking,
  notReady: words.copyMaking,
  notAvailable: words.copyMissing,
  failed: words.copyFailed,
}

export const wordsOf: Record<DocUse, UseWords> = {
  paper: {
    back: backs.agenda,
    opening: words.loadingPaper,
    making: words.paperNotReady,
    notReady: words.paperNotReady,
    notAvailable: words.paperMissing,
    failed: words.paperFailed,
  },
  copy: minutes,
  record: { ...minutes, making: words.recordMaking, notReady: words.recordMaking },
  template: { ...minutes, back: backs.committeeType },
  book: {
    back: backs.meeting,
    opening: words.bookOpening,
    making: words.bookMaking,
    notReady: words.bookMaking,
    notAvailable: words.bookMissing,
    failed: words.bookFailed,
  },
  myBook: {
    back: backs.meeting,
    opening: words.bookOpening,
    making: words.myBookPreparing,
    notReady: words.myBookPreparing,
    notAvailable: words.myBookGone,
    failed: words.myBookFailed,
  },
  extract: { ...minutes, back: backs.resolution, opening: words.openingExtract },
  decision: {
    back: backs.meeting,
    opening: words.decisionOpening,
    making: words.decisionOpening,
    notReady: words.decisionFailed,
    notAvailable: words.decisionMissing,
    failed: words.decisionFailed,
  },
  memo: {
    back: backs.memo,
    opening: words.memoOpening,
    making: words.memoMaking,
    notReady: words.memoMaking,
    notAvailable: words.memoMissing,
    failed: words.memoFailed,
  },
}

/** Why a copy could not be had, in words of its own (instead of the use's "failed"). */
export const reasonWords = {
  recordFailed: words.recordFailed,
  templateProblems: words.templateProblems,
  tooMany: words.templateTooMany,
  notPossible: words.memoNotPossible,
} as const

export type FailedReason = keyof typeof reasonWords

/** The reasons that pass with time, so the viewer offers Try again (a 429, redesign E11 T6). */
export const RETRYABLE: ReadonlySet<FailedReason> = new Set(['tooMany'])

/** A copy being made after the approval is the record: its words, whatever the use. */
export const recordMaking = words.recordMaking
