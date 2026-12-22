import { defineMessages, type MessageDescriptor } from 'react-intl'

function plain<T extends Record<string, MessageDescriptor>>(
  messages: T,
): { readonly [K in keyof T]: MessageDescriptor } {
  return messages
}

/**
 * The committee type's Board book section on the Meetings tab (Phase 5 E03 T6, board B6, design E03 §1.1). It loads with
 * the `forumBook` catalogue part on the committee type pages only.
 */
export const fbk = plain(
  defineMessages({
    title: { id: 'forumBook.title', defaultMessage: 'Board book' },
    lead: {
      id: 'forumBook.lead',
      defaultMessage: 'Each member reads their own copy of the book, with their name on every page.',
    },
    members: { id: 'forumBook.members', defaultMessage: 'What members may do with their copy' },
    readOnly: { id: 'forumBook.members.readOnly', defaultMessage: 'Read only' },
    readOnlyHint: {
      id: 'forumBook.members.readOnly.hint',
      defaultMessage:
        'They read their copy in memo. There is no Print or Download, and the browser’s own print shows a notice instead of the pages.',
    },
    print: { id: 'forumBook.members.print', defaultMessage: 'Print' },
    usual: { id: 'forumBook.members.usual', defaultMessage: '(the usual)' },
    printHint: {
      id: 'forumBook.members.print.hint',
      defaultMessage: 'They may also print pages of their current copy, at most 300 at a time. Each print is recorded.',
    },
    printAndDownload: { id: 'forumBook.members.printAndDownload', defaultMessage: 'Print and download' },
    printAndDownloadHint: {
      id: 'forumBook.members.printAndDownload.hint',
      defaultMessage:
        'They may also download their current copy as a PDF. Each download is recorded; once the file is on their device, memo cannot see or limit what happens to it.',
    },
    idle: { id: 'forumBook.idle', defaultMessage: 'Close the book after' },
    idleUnit: { id: 'forumBook.idle.unit', defaultMessage: 'minutes without use' },
    idleHint: {
      id: 'forumBook.idle.hint',
      defaultMessage:
        'From 5 to 60. The organisation’s “Sign out after inactivity” still applies: whichever is shorter closes the book first.',
    },
    inWords: { id: 'forumBook.inWords', defaultMessage: 'In words' },
    example: { id: 'forumBook.example', defaultMessage: 'Example' },
    whatTitle: { id: 'forumBook.what.title', defaultMessage: 'What these settings do, and do not do' },
    whatMark: {
      id: 'forumBook.what.mark',
      defaultMessage:
        'Every page of every copy carries the reader’s name and a copy code, on screen and on paper, so a leaked page leads back to its copy.',
    },
    whatRecord: {
      id: 'forumBook.what.record',
      defaultMessage: 'Opening, printing and downloading are recorded with the reader’s name.',
    },
    whatReadOnly: {
      id: 'forumBook.what.readOnly',
      defaultMessage:
        'Read only removes Print and Download and blanks the browser’s print. It cannot stop screenshots, photos of the screen or copying by hand.',
    },
    whatEarlier: {
      id: 'forumBook.what.earlier',
      defaultMessage: 'Earlier versions, and an officer’s look at someone else’s book, are always read only.',
    },
    pinned: {
      id: 'forumBook.pinned',
      defaultMessage:
        'A meeting keeps the version of the type that was published when it was created: a change applies from the next meeting created.',
    },
  }),
)

/** The section's words that take values. */
export const fbkv = defineMessages<{
  words: { members: string; minutes: number }
  example: { opened: string; left: string; closes: string }
}>({
  words: {
    id: 'forumBook.words',
    defaultMessage:
      '{members, select, READ_ONLY {Members may read their copy in memo only.} PRINT_AND_DOWNLOAD {Members may read their copy, print pages of it and download it; each print and download is recorded.} other {Members may read their copy and print pages of it; each print is recorded.}} The book closes after {minutes, plural, one {# minute} other {# minutes}} without use.',
  },
  example: {
    id: 'forumBook.example.value',
    defaultMessage: 'A member opens the book at {opened} and leaves the desk at {left}: the book closes at {closes}.',
  },
})
