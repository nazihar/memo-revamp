import { defineMessages } from 'react-intl'

/**
 * Annotations in the book viewer (Phase 5 E04 T5, boards A1, A2, A3, A5 and A7), in the `docViewer` catalogue part:
 * the tools, the marks on the page, a mark's card, the Notes panel and the states. The words are the boards'; the few
 * the boards did not draw are listed in the task's log.
 */
export const an = defineMessages({
  notes: { id: 'docViewer.notes.title', defaultMessage: 'Notes' },
  markThePage: { id: 'docViewer.notes.tools', defaultMessage: 'Mark the page' },
  read: { id: 'docViewer.notes.tool.read', defaultMessage: 'Read' },
  highlight: { id: 'docViewer.notes.tool.highlight', defaultMessage: 'Highlight' },
  note: { id: 'docViewer.notes.tool.note', defaultMessage: 'Note' },
  draw: { id: 'docViewer.notes.tool.draw', defaultMessage: 'Draw' },
  addNote: { id: 'docViewer.notes.tool.addNote', defaultMessage: 'Add a note' },
  colour: { id: 'docViewer.notes.colour', defaultMessage: 'Colour' },
  notForHighlights: { id: 'docViewer.notes.colour.notForHighlights', defaultMessage: 'Not for highlights' },
  YELLOW: { id: 'docViewer.notes.colour.yellow', defaultMessage: 'Yellow' },
  GREEN: { id: 'docViewer.notes.colour.green', defaultMessage: 'Green' },
  BLUE: { id: 'docViewer.notes.colour.blue', defaultMessage: 'Blue' },
  PINK: { id: 'docViewer.notes.colour.pink', defaultMessage: 'Pink' },
  RED: { id: 'docViewer.notes.colour.red', defaultMessage: 'Red' },
  BLACK: { id: 'docViewer.notes.colour.black', defaultMessage: 'Black' },
  private: { id: 'docViewer.notes.private', defaultMessage: 'Only you see your notes unless you share one.' },
  noAdmin: {
    id: 'docViewer.notes.noAdmin',
    defaultMessage: 'Administrators never see them, and an officer who looks at your book sees it without your notes.',
  },
  hintHighlight: {
    id: 'docViewer.notes.hint.highlight',
    defaultMessage: 'Select words on the page to highlight them. Escape goes back to Read.',
  },
  hintNote: {
    id: 'docViewer.notes.hint.note',
    defaultMessage: 'Click where the note goes, or add it from the keyboard.',
  },
  hintDraw: {
    id: 'docViewer.notes.hint.draw',
    defaultMessage: 'Draw with a pen, mouse or finger. Drawing needs a pointer: from the keyboard, add a note instead.',
  },
  hintHighlightPhone: { id: 'docViewer.notes.hint.highlightPhone', defaultMessage: 'Select words to highlight them.' },
  hintNotePhone: { id: 'docViewer.notes.hint.notePhone', defaultMessage: 'Tap where the note goes.' },
  hintDrawPhone: { id: 'docViewer.notes.hint.drawPhone', defaultMessage: 'Draw with your finger or a pen.' },
  addNoteHere: { id: 'docViewer.notes.addNoteHere', defaultMessage: 'Add a note to this page' },
  undoStroke: { id: 'docViewer.notes.undoStroke', defaultMessage: 'Undo last stroke' },
  done: { id: 'docViewer.notes.done', defaultMessage: 'Done' },
  selected: { id: 'docViewer.notes.selected', defaultMessage: 'Selected words' },
  highlightAndNote: { id: 'docViewer.notes.highlightAndNote', defaultMessage: 'Highlight and add a note' },
  highlightThis: { id: 'docViewer.notes.highlightThis', defaultMessage: 'Highlight this' },
  hitNotFound: { id: 'docViewer.notes.hitNotFound', defaultMessage: 'The words could not be found on the page.' },
  // A mark's card.
  movingTip: {
    id: 'docViewer.notes.moving.tip',
    defaultMessage: 'Arrow keys move the note. Enter writes it. Escape takes it away.',
  },
  movingTipPhone: {
    id: 'docViewer.notes.moving.tipPhone',
    defaultMessage: 'Drag the note where it goes, or use the arrow keys. Tap it to write.',
  },
  closeNote: { id: 'docViewer.notes.card.close', defaultMessage: 'Close the note' },
  onlyYou: { id: 'docViewer.notes.card.onlyYou', defaultMessage: 'Only you can see this note.' },
  edit: { id: 'docViewer.notes.edit', defaultMessage: 'Edit' },
  delete: { id: 'docViewer.notes.delete', defaultMessage: 'Delete' },
  save: { id: 'docViewer.notes.save', defaultMessage: 'Save' },
  cancel: { id: 'docViewer.notes.cancel', defaultMessage: 'Cancel' },
  yourNote: { id: 'docViewer.notes.yourNote', defaultMessage: 'Your note' },
  atMost: { id: 'docViewer.notes.atMost', defaultMessage: 'At most 4,000 characters.' },
  writeFirst: { id: 'docViewer.notes.writeFirst', defaultMessage: 'Write the note first.' },
  unsaved: { id: 'docViewer.notes.unsaved', defaultMessage: 'Not saved yet. We will keep trying.' },
  unsavedMore: {
    id: 'docViewer.notes.unsaved.more',
    defaultMessage: 'Your note is kept on this page until it is saved. If you close the book first, it is lost.',
  },
  refusedPage: {
    id: 'docViewer.notes.refused.page',
    defaultMessage: 'This note could not be saved: the page is no longer in your book.',
  },
  refused: { id: 'docViewer.notes.refused', defaultMessage: 'This note could not be saved.' },
  copyText: { id: 'docViewer.notes.copyText', defaultMessage: 'Copy the text' },
  copied: { id: 'docViewer.notes.copied', defaultMessage: 'The text is copied.' },
  discard: { id: 'docViewer.notes.discard', defaultMessage: 'Discard' },
  deleteNote: { id: 'docViewer.notes.deleteNote', defaultMessage: 'Delete this note?' },
  deleteHighlight: { id: 'docViewer.notes.deleteHighlight', defaultMessage: 'Delete this highlight?' },
  deleteDrawing: { id: 'docViewer.notes.deleteDrawing', defaultMessage: 'Delete this drawing?' },
  deleteWords: {
    id: 'docViewer.notes.deleteWords',
    defaultMessage: 'Its words are removed for good, also from your other devices. This cannot be undone.',
  },
  deleteMark: {
    id: 'docViewer.notes.deleteMark',
    defaultMessage: 'It is removed for good, also from your other devices. This cannot be undone.',
  },
  noteDeleted: { id: 'docViewer.notes.deleted.note', defaultMessage: 'Note deleted.' },
  highlightDeleted: { id: 'docViewer.notes.deleted.highlight', defaultMessage: 'Highlight deleted.' },
  drawingDeleted: { id: 'docViewer.notes.deleted.drawing', defaultMessage: 'Drawing deleted.' },
  noteSaved: { id: 'docViewer.notes.noteSaved', defaultMessage: 'Note saved.' },
  strokeUndone: { id: 'docViewer.notes.strokeUndone', defaultMessage: 'Last stroke undone.' },
  // The Notes panel (board A3).
  onThisVersion: { id: 'docViewer.notes.onThisVersion', defaultMessage: 'On this version' },
  yourNotes: { id: 'docViewer.notes.yourNotes', defaultMessage: 'Your notes' },
  noneYet: {
    id: 'docViewer.notes.noneYet',
    defaultMessage: 'No notes yet. Select text to highlight it, or choose Note or Draw.',
  },
  chooseHint: {
    id: 'docViewer.notes.chooseHint',
    defaultMessage:
      'Choose a note to go to its page. Marks follow their paper into newer versions while the paper is unchanged.',
  },
  kindHIGHLIGHT: { id: 'docViewer.notes.kind.highlight', defaultMessage: 'Highlight' },
  kindNOTE: { id: 'docViewer.notes.kind.note', defaultMessage: 'Note' },
  kindINK: { id: 'docViewer.notes.kind.drawing', defaultMessage: 'Drawing' },
  chipShared: { id: 'docViewer.notes.chip.shared', defaultMessage: 'Shared' },
  chipUnsaved: { id: 'docViewer.notes.chip.unsaved', defaultMessage: 'Not saved yet' },
  chipRefused: { id: 'docViewer.notes.chip.refused', defaultMessage: 'Not saved' },
  onEarlier: { id: 'docViewer.notes.onEarlier', defaultMessage: 'On an earlier version' },
  earlierExplain: {
    id: 'docViewer.notes.earlier.explain',
    defaultMessage:
      'These marks were made on a paper that has since been replaced, or on the cover or contents. They stay with the version they were made on.',
  },
  noneElsewhere: { id: 'docViewer.notes.noneElsewhere', defaultMessage: 'Every one of your marks is in this version.' },
  listFailed: { id: 'docViewer.notes.listFailed', defaultMessage: 'Your notes could not be loaded.' },
})

/** The messages with values. */
export const anv = defineMessages<{
  noteMarker: { page: number; text: string }
  noteMarkerEmpty: { page: number }
  newMarker: { page: number }
  movingSaid: { page: number }
  cardNote: { page: number }
  cardHighlight: { page: number }
  cardDrawing: { page: number }
  highlightAdded: { page: number }
  noteAdded: { page: number }
  mine: { count: number }
  earlier: { count: number }
  groupPage: { page: number }
  groupPageTitled: { page: number; title: string }
  earlierWhere: { revision: number }
  earlierWhereItem: { revision: number; number: string }
  openRevision: { revision: number }
  quoted: { quote: string }
  colourNamed: { colour: string }
}>({
  noteMarker: { id: 'docViewer.notes.marker', defaultMessage: 'Your note on page {page}: {text}' },
  noteMarkerEmpty: { id: 'docViewer.notes.marker.empty', defaultMessage: 'Your note on page {page}' },
  newMarker: {
    id: 'docViewer.notes.marker.new',
    defaultMessage: 'New note at the top right of page {page}. Arrow keys move it.',
  },
  movingSaid: {
    id: 'docViewer.notes.moving.said',
    defaultMessage:
      'New note at the top right of page {page}. Use the arrow keys to move it, then press Enter to write it.',
  },
  cardNote: { id: 'docViewer.notes.card.note', defaultMessage: 'Your note · page {page}' },
  cardHighlight: { id: 'docViewer.notes.card.highlight', defaultMessage: 'Your highlight · page {page}' },
  cardDrawing: { id: 'docViewer.notes.card.drawing', defaultMessage: 'Your drawing · page {page}' },
  highlightAdded: { id: 'docViewer.notes.highlightAdded', defaultMessage: 'Highlight added on page {page}.' },
  noteAdded: { id: 'docViewer.notes.noteAdded', defaultMessage: 'Note added on page {page}.' },
  mine: { id: 'docViewer.notes.tab.mine', defaultMessage: 'Mine ({count})' },
  earlier: { id: 'docViewer.notes.tab.earlier', defaultMessage: 'Earlier ({count})' },
  groupPage: { id: 'docViewer.notes.group.page', defaultMessage: 'Page {page}' },
  groupPageTitled: { id: 'docViewer.notes.group.pageTitled', defaultMessage: 'Page {page} · {title}' },
  earlierWhere: { id: 'docViewer.notes.earlier.where', defaultMessage: 'revision {revision}' },
  earlierWhereItem: { id: 'docViewer.notes.earlier.whereItem', defaultMessage: 'revision {revision} · item {number}' },
  openRevision: { id: 'docViewer.notes.openRevision', defaultMessage: 'Open revision {revision}' },
  quoted: { id: 'docViewer.notes.quoted', defaultMessage: '“{quote}”' },
  colourNamed: { id: 'docViewer.notes.colourNamed', defaultMessage: 'Colour: {colour}' },
})
