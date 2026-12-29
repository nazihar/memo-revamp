import { defineMessages } from 'react-intl'

/** The saved signature (ADR-0084; owner's updates 11 and 12): adding it, and what an approval places. */
export const ag = defineMessages({
  title: { id: 'autograph.title', defaultMessage: 'Your signature' },
  none: { id: 'autograph.none', defaultMessage: 'Not added yet. Some memo types need one before you can approve.' },
  add: { id: 'autograph.add', defaultMessage: 'Add your signature' },
  change: { id: 'autograph.change', defaultMessage: 'Change' },
  remove: { id: 'autograph.remove', defaultMessage: 'Remove' },
  removeTitle: { id: 'autograph.remove.title', defaultMessage: 'Remove your signature?' },
  removeText: {
    id: 'autograph.remove.text',
    defaultMessage: 'Documents already signed keep it. Until you add another, your printed name is used.',
  },
  removed: { id: 'autograph.removed', defaultMessage: 'Your signature was removed.' },
  saved: { id: 'autograph.saved', defaultMessage: 'Your signature was saved.' },
  failed: { id: 'autograph.failed', defaultMessage: 'That did not work. Try again.' },
  save: { id: 'autograph.save', defaultMessage: 'Save' },
  back: { id: 'autograph.back', defaultMessage: 'Back' },
  how: { id: 'autograph.how', defaultMessage: 'How to add it' },
  draw: { id: 'autograph.draw', defaultMessage: 'Draw' },
  upload: { id: 'autograph.upload', defaultMessage: 'Upload a picture' },
  space: {
    id: 'autograph.space',
    defaultMessage: 'Space to sign in. To add a signature without drawing, upload a picture.',
  },
  onLine: { id: 'autograph.onLine', defaultMessage: 'Sign on the line' },
  clear: { id: 'autograph.clear', defaultMessage: 'Clear' },
  choose: { id: 'autograph.choose', defaultMessage: 'Choose a picture' },
  chooseHint: {
    id: 'autograph.choose.hint',
    defaultMessage: 'A photo or scan of your signature in dark ink on white paper. The paper is taken away.',
  },
  frame: { id: 'autograph.frame', defaultMessage: 'What is kept of the picture' },
  frameHint: {
    id: 'autograph.frame.hint',
    defaultMessage: 'Only what is inside the frame is saved. Drag its sides or corners to change it.',
  },
  frameLeft: { id: 'autograph.frame.left', defaultMessage: 'Left side' },
  frameRight: { id: 'autograph.frame.right', defaultMessage: 'Right side' },
  frameTop: { id: 'autograph.frame.top', defaultMessage: 'Top side' },
  frameBottom: { id: 'autograph.frame.bottom', defaultMessage: 'Bottom side' },
  reset: { id: 'autograph.reset', defaultMessage: 'Reset' },
  emptyFrame: {
    id: 'autograph.emptyFrame',
    defaultMessage: 'There is no signature inside the frame. Drag it around your signature, or press Reset.',
  },
  chosen: { id: 'autograph.chosen', defaultMessage: 'The signature found in your picture' },
  onlyYou: {
    id: 'autograph.onlyYou',
    defaultMessage: 'Only you can add or use it. It is placed only when you approve or sign something yourself.',
  },
  missing: { id: 'autograph.missing', defaultMessage: 'Draw your signature, or upload a picture of it.' },
  unreadable: {
    id: 'autograph.unreadable',
    defaultMessage: 'This file is not a picture that can be read. Choose a PNG or JPEG.',
  },
  tooLarge: { id: 'autograph.tooLarge', defaultMessage: 'This picture is too large. Choose one under 15 MB.' },
  noInk: {
    id: 'autograph.noInk',
    defaultMessage: 'No signature could be seen in this picture. Use dark ink on plain white paper, in good light.',
  },
  addToApprove: { id: 'autograph.addToApprove', defaultMessage: 'Add your signature to approve' },
  needed: { id: 'autograph.needed', defaultMessage: 'This memo type needs one. It is saved for next time.' },
  timeAdded: { id: 'autograph.timeAdded', defaultMessage: 'The date and time are added when you approve' },
  timeAddedIssue: { id: 'autograph.timeAdded.issue', defaultMessage: 'The date and time are added when you issue it' },
  timeAddedAnswer: { id: 'autograph.timeAdded.answer', defaultMessage: 'The date and time are added when you answer' },
  printed: {
    id: 'autograph.printed',
    defaultMessage: 'You have no saved signature, so your printed name is used. You can add one under My security.',
  },
  notRead: {
    id: 'autograph.notRead',
    defaultMessage: 'Your saved signature could not be read, so it cannot be shown to you first. Try again.',
  },
  tryAgain: { id: 'autograph.tryAgain', defaultMessage: 'Try again' },
  changed: {
    id: 'autograph.changed',
    defaultMessage: 'Your saved signature changed since you opened this. Check it, then try again.',
  },
})

export const agv = defineMessages<{
  added: { date: string }
  actingFor: { whom: string }
  pictureOf: { name: string }
}>({
  added: {
    id: 'autograph.addedOn',
    defaultMessage: 'Added on {date}. Documents already signed keep the signature they were signed with.',
  },
  actingFor: { id: 'autograph.actingFor', defaultMessage: 'Acting for {whom}' },
  pictureOf: { id: 'autograph.pictureOf', defaultMessage: 'Signature of {name}' },
})
