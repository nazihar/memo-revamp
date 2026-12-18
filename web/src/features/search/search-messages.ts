import { defineMessages, type NoMessageValues } from 'react-intl'

/**
 * The top bar's search button and the search palette (flow H1, E03 T3). Every signed-in page shows the button, so these
 * are in the core catalogue (`searchBox.*`).
 */
export const sbm = defineMessages<{
  label: NoMessageValues
  button: NoMessageValues
  shortcut: { apple: string }
  placeholder: NoMessageValues
  searchFor: { text: string }
  groupMemos: NoMessageValues
  groupRecent: NoMessageValues
  groupSaved: NoMessageValues
  allSaved: NoMessageValues
  options: { count: number }
}>({
  label: { id: 'searchBox.label', defaultMessage: 'Search memos' },
  button: { id: 'searchBox.button', defaultMessage: 'Search memos…' },
  shortcut: { id: 'searchBox.shortcut', defaultMessage: '{apple, select, true {⌘K} other {Ctrl K}}' },
  placeholder: { id: 'searchBox.placeholder', defaultMessage: 'Search memos, notes and documents…' },
  searchFor: { id: 'searchBox.searchFor', defaultMessage: 'Search for “{text}”' },
  groupMemos: { id: 'searchBox.group.memos', defaultMessage: 'Memos' },
  groupRecent: { id: 'searchBox.group.recent', defaultMessage: 'Recent' },
  groupSaved: { id: 'searchBox.group.saved', defaultMessage: 'Saved searches' },
  allSaved: { id: 'searchBox.allSaved', defaultMessage: 'All saved searches' },
  options: {
    id: 'searchBox.options',
    defaultMessage: '{count, plural, =0 {No suggestions} one {# suggestion} other {# suggestions}}',
  },
})

/** The Search and Saved searches pages (flows H2 and H3); they load with `/search` (the `search` catalogue part). */
export const sm = defineMessages({
  title: { id: 'search.title', defaultMessage: 'Search' },
  saveThis: { id: 'search.save', defaultMessage: 'Save this search' },
  savedLink: { id: 'search.savedLink', defaultMessage: 'Saved searches' },
  queryLabel: { id: 'search.query', defaultMessage: 'Words to find' },
  placeholder: { id: 'search.placeholder', defaultMessage: 'Search memos by words or number…' },
  prompt: {
    id: 'search.prompt',
    defaultMessage: 'Type words from a memo’s details, notes or documents, or a memo number.',
  },
  searching: { id: 'search.searching', defaultMessage: 'Searching…' },
  clearFilters: { id: 'search.clearFilters', defaultMessage: 'Clear filters' },
  activeFilters: { id: 'search.activeFilters', defaultMessage: 'Active filters' },
  sortRelevance: { id: 'search.sort.relevance', defaultMessage: 'Relevance' },
  filters: { id: 'search.filters', defaultMessage: 'Filters' },
  facetStatus: { id: 'search.facet.status', defaultMessage: 'Status' },
  facetType: { id: 'search.facet.type', defaultMessage: 'Type' },
  facetUnit: { id: 'search.facet.unit', defaultMessage: 'Unit' },
  date: { id: 'search.date', defaultMessage: 'Date' },
  from: { id: 'search.date.from', defaultMessage: 'From' },
  to: { id: 'search.date.to', defaultMessage: 'To' },
  amount: { id: 'search.amount', defaultMessage: 'Amount' },
  amountMin: { id: 'search.amount.min', defaultMessage: 'Minimum' },
  amountMax: { id: 'search.amount.max', defaultMessage: 'Maximum' },
  facetSource: { id: 'search.facet.source', defaultMessage: 'Found in' },
  origin: { id: 'search.origin', defaultMessage: 'Origin' },
  originAll: { id: 'search.origin.all', defaultMessage: 'All memos' },
  originNative: { id: 'search.origin.native', defaultMessage: 'Created here' },
  originImported: { id: 'search.origin.imported', defaultMessage: 'Imported' },
  imported: { id: 'search.imported', defaultMessage: 'Imported' },
  sourceMetadata: { id: 'search.in.metadata', defaultMessage: 'Details' },
  sourceNotes: { id: 'search.in.notes', defaultMessage: 'Notes' },
  sourceDocuments: { id: 'search.in.documents', defaultMessage: 'Documents' },
  showResults: { id: 'search.showResults', defaultMessage: 'Show results' },
  clear: { id: 'search.clear', defaultMessage: 'Clear' },
  footnote: { id: 'search.footnote', defaultMessage: 'Only memos you are cleared to read are shown.' },
  newestFirst: { id: 'search.sort.newestFirst', defaultMessage: 'Newest first' },
  results: { id: 'search.results', defaultMessage: 'Results' },
  whereDetails: { id: 'search.where.details', defaultMessage: 'In the details' },
  whereNoteAnyone: { id: 'search.where.noteAnyone', defaultMessage: 'In a note:' },
  whereDocument: { id: 'search.where.document', defaultMessage: 'In the document:' },
  whereAttachmentAny: { id: 'search.where.attachmentAny', defaultMessage: 'In an attachment:' },
  loadMore: { id: 'search.loadMore', defaultMessage: 'Show more' },
  emptyTitle: { id: 'search.emptyTitle', defaultMessage: 'No memos match' },
  emptyHint: { id: 'search.emptyHint', defaultMessage: 'Check the spelling, or remove filters.' },
  recentTitle: { id: 'search.start.recent', defaultMessage: 'Recent searches' },
  recentEmpty: {
    id: 'search.start.recentEmpty',
    defaultMessage: 'The words you search for appear here until you close the page.',
  },
  allSaved: { id: 'search.start.allSaved', defaultMessage: 'All saved searches' },
  allSavedShort: { id: 'search.start.allSavedShort', defaultMessage: 'All' },
  startHelp: {
    id: 'search.start.help',
    defaultMessage:
      'Words are found in a memo’s details, notes and documents. A memo number, or just its last digits, finds that memo. Only memos you are cleared to read are shown.',
  },
  rateLimited: { id: 'search.rateLimited', defaultMessage: 'Too many searches in a minute. Try again shortly.' },
  timeout: { id: 'search.timeout', defaultMessage: 'That search took too long. Add words or filters.' },
  invalid: { id: 'search.invalid', defaultMessage: 'Check the search words and filters.' },
  qRequired: { id: 'search.error.q.required', defaultMessage: 'Type at least one word.' },
  qTooLong: { id: 'search.error.q.tooLong', defaultMessage: 'The search is too long. Use fewer words.' },
  qTooManyTerms: { id: 'search.error.q.tooManyTerms', defaultMessage: 'Too many words. Keep the most telling ones.' },
  toBeforeFrom: { id: 'search.error.to.beforeFrom', defaultMessage: 'The end date is before the start date.' },
  maxBelowMin: { id: 'search.error.amount.belowMin', defaultMessage: 'The maximum is below the minimum.' },
  inRequired: { id: 'search.error.in.required', defaultMessage: 'Choose at least one place to search.' },
  tooManyValues: { id: 'search.error.filters.tooMany', defaultMessage: 'Too many values in one filter. Choose fewer.' },
  badFilter: { id: 'search.error.filter', defaultMessage: 'Check this filter.' },

  saveTitle: { id: 'search.saveDialog.title', defaultMessage: 'Save this search' },
  name: { id: 'search.saveDialog.name', defaultMessage: 'Name' },
  privacy: {
    id: 'search.saveDialog.privacy',
    defaultMessage: 'Only you see your saved searches. Each time you open one, it shows what you may read then.',
  },
  save: { id: 'search.saveDialog.save', defaultMessage: 'Save' },
  whatIsSaved: { id: 'search.saveDialog.whatIsSaved', defaultMessage: 'What is saved' },
  whatIsSavedHint: {
    id: 'search.saveDialog.whatIsSavedHint',
    defaultMessage: 'The words, filters and sort, not the results: they are worked out again each time you open it.',
  },
  viewSaved: { id: 'search.viewSaved', defaultMessage: 'View saved searches' },
  cancel: { id: 'search.cancel', defaultMessage: 'Cancel' },
  saved: { id: 'search.saved', defaultMessage: 'Search saved.' },
  nameRequired: { id: 'search.error.name.required', defaultMessage: 'Enter a name.' },
  nameTooLong: { id: 'search.error.name.tooLong', defaultMessage: 'Use at most 100 characters.' },
  tooLarge: {
    id: 'search.error.criteria.tooLarge',
    defaultMessage: 'This search is too large to save. Remove some filters.',
  },
  limit: {
    id: 'search.error.limit',
    defaultMessage: 'You have as many saved searches as you can keep. Delete one on the Saved searches page first.',
  },
  changed: {
    id: 'search.error.changed',
    defaultMessage: 'It was changed in another window. Reload the page and try again.',
  },
  failed: { id: 'search.error.failed', defaultMessage: 'That did not work. Try again.' },

  savedTitle: { id: 'search.savedPage.title', defaultMessage: 'Saved searches' },
  savedLead: {
    id: 'search.savedPage.lead',
    defaultMessage: 'Only you see these. Each one shows what you may read when you open it.',
  },
  savedEmpty: { id: 'search.savedPage.emptyTitle', defaultMessage: 'No saved searches yet' },
  savedEmptyHint: { id: 'search.savedPage.emptyHint', defaultMessage: 'Run a search and choose Save this search.' },
  newSearch: { id: 'search.savedPage.newSearch', defaultMessage: 'New search' },
  open: { id: 'search.savedPage.open', defaultMessage: 'Open' },
  savedFoot: {
    id: 'search.savedPage.footNote',
    defaultMessage:
      'Each saved search keeps its words, filters and sort; the results are worked out again when you open it.',
  },
  listLabel: { id: 'search.savedPage.listLabel', defaultMessage: 'Search saved searches' },
  wordsLabel: { id: 'search.savedPage.wordsLabel', defaultMessage: 'A name or words' },
  colName: { id: 'search.savedPage.colName', defaultMessage: 'Saved search' },
  colSaved: { id: 'search.savedPage.colSaved', defaultMessage: 'Saved' },
  colActions: { id: 'search.savedPage.colActions', defaultMessage: 'Actions' },
  noMatchHint: {
    id: 'search.savedPage.noMatchWordsHint',
    defaultMessage: 'Names and the searches’ words are searched here. To search memos, use Search.',
  },
  renameLead: {
    id: 'search.savedPage.renameLead',
    defaultMessage: 'Only the name changes; the words, filters and sort stay as they are.',
  },
  typeGone: { id: 'search.savedPage.typeGone', defaultMessage: 'A type no longer in use' },
  unitGone: { id: 'search.savedPage.unitGone', defaultMessage: 'A unit no longer in use' },
  rename: { id: 'search.savedPage.rename', defaultMessage: 'Rename' },
  renameTitle: { id: 'search.savedPage.renameTitle', defaultMessage: 'Rename saved search' },
  delete: { id: 'search.savedPage.delete', defaultMessage: 'Delete' },
  deleteLead: {
    id: 'search.savedPage.deleteLead',
    defaultMessage: 'Only the saved search goes; no memo is affected.',
  },
  keep: { id: 'search.savedPage.keep', defaultMessage: 'Keep' },
  renamed: { id: 'search.savedPage.renamed', defaultMessage: 'Saved search renamed.' },
  deleted: { id: 'search.savedPage.deleted', defaultMessage: 'Saved search deleted.' },
})

/** Texts with values (react-intl checks them against the message). */
export const smv = defineMessages<{
  count: { count: number }
  countCapped: { count: number }
  cappedHint: { count: number }
  filtersButton: { count: number }
  chip: { name: string; value: string }
  removeFilter: { filter: string }
  facetOption: { label: string; count: number }
  updated: { date: string }
  whereNote: { name: string }
  whereAttachment: { name: string }
  words: { q: string }
  counter: { count: number; max: number }
  savedOn: { created: string }
  savedLine: { count: number; max: number }
  matchLine: { shown: number; count: number }
  noMatch: { q: string }
  actionsFor: { name: string }
  renameFor: { name: string }
  deleteFor: { name: string }
  deleteTitle: { name: string }
}>({
  count: { id: 'search.resultCount', defaultMessage: '{count, plural, one {# result} other {# results}}' },
  countCapped: { id: 'search.resultCountCapped', defaultMessage: '{count, number}+ results' },
  cappedHint: {
    id: 'search.cappedHint',
    defaultMessage: 'Showing the best matches among the first {count, number}. Add words or filters to narrow it.',
  },
  filtersButton: { id: 'search.filtersCount', defaultMessage: '{count, plural, =0 {Filters} other {Filters · #}}' },
  chip: { id: 'search.chip', defaultMessage: '{name}: {value}' },
  removeFilter: { id: 'search.removeFilter', defaultMessage: 'Remove filter {filter}' },
  facetOption: { id: 'search.facetOption', defaultMessage: '{label} ({count, number})' },
  updated: { id: 'search.updatedOn', defaultMessage: 'Updated {date}' },
  whereNote: { id: 'search.where.noteBy', defaultMessage: 'In a note by {name}:' },
  whereAttachment: { id: 'search.where.attachmentNamed', defaultMessage: 'In {name}:' },
  words: { id: 'search.savedPage.words', defaultMessage: '“{q}”' },
  counter: { id: 'search.saveDialog.counter', defaultMessage: '{count, number} / {max, number}' },
  savedOn: { id: 'search.savedPage.savedOn', defaultMessage: 'Saved {created}' },
  savedLine: { id: 'search.savedPage.line', defaultMessage: '{count, number} of {max, number} saved · newest first' },
  matchLine: { id: 'search.savedPage.matchLine', defaultMessage: '{shown, number} of {count, number} match' },
  noMatch: { id: 'search.savedPage.noMatchWords', defaultMessage: 'No saved search matches “{q}”' },
  actionsFor: { id: 'search.savedPage.actionsFor', defaultMessage: 'Actions for {name}' },
  renameFor: { id: 'search.savedPage.renameFor', defaultMessage: 'Rename {name}' },
  deleteFor: { id: 'search.savedPage.deleteFor', defaultMessage: 'Delete {name}' },
  deleteTitle: { id: 'search.savedPage.deleteTitle', defaultMessage: 'Delete “{name}”?' },
})
