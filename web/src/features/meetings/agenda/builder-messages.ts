import { defineMessages, type MessageTag } from 'react-intl'

/**
 * Texts of the builder's own page (feature updates, item 30; boards `docs/design/web-ui/feature-updates/agenda.mjs`):
 * the steps at the top, adding an item inside a section, the rows, the item beside the agenda, and the waiting papers.
 * The `agendaBuilder` prefix keeps them in the builder's catalogue part.
 */
export const bm = defineMessages({
  // Header
  actions: { id: 'agendaBuilder.actions', defaultMessage: 'Agenda actions' },
  nextStep: { id: 'agendaBuilder.nextStep', defaultMessage: 'Next step' },
  moreActions: { id: 'agendaBuilder.moreActions', defaultMessage: 'More actions' },
  allSaved: { id: 'agendaBuilder.save.all', defaultMessage: 'All changes saved' },
  savedShort: { id: 'agendaBuilder.save.short', defaultMessage: 'Saved' },
  saving: { id: 'agendaBuilder.save.saving', defaultMessage: 'Saving…' },
  notSaved: { id: 'agendaBuilder.save.failed', defaultMessage: 'Last change not saved' },
  undo: { id: 'agendaBuilder.undo', defaultMessage: 'Undo' },
  previewAs: { id: 'agendaBuilder.previewAs', defaultMessage: 'Preview as a member' },
  // Steps
  steps: { id: 'agendaBuilder.steps', defaultMessage: 'Steps to publish the agenda' },
  build: { id: 'agendaBuilder.step.build', defaultMessage: 'Build the agenda' },
  agree: { id: 'agendaBuilder.step.agree', defaultMessage: 'Chair agrees' },
  publish: { id: 'agendaBuilder.step.publish', defaultMessage: 'Publish to members' },
  published: { id: 'agendaBuilder.step.published', defaultMessage: 'Published to members' },
  buildLower: { id: 'agendaBuilder.step.buildLower', defaultMessage: 'build the agenda' },
  agreeLower: { id: 'agendaBuilder.step.agreeLower', defaultMessage: 'the chair agrees' },
  publishLower: { id: 'agendaBuilder.step.publishLower', defaultMessage: 'publish to members' },
  publishedLower: { id: 'agendaBuilder.step.publishedLower', defaultMessage: 'published to members' },
  stateDone: { id: 'agendaBuilder.step.done', defaultMessage: 'Done:' },
  noItems: { id: 'agendaBuilder.step.noItems', defaultMessage: 'No items yet' },
  showIt: { id: 'agendaBuilder.step.showIt', defaultMessage: 'Show it' },
  showFirst: { id: 'agendaBuilder.step.showFirst', defaultMessage: 'Show the first' },
  secretaryBuilds: {
    id: 'agendaBuilder.step.secretaryBuilds',
    defaultMessage: 'The secretary is working on it',
  },
  askChair: { id: 'agendaBuilder.step.askChair', defaultMessage: 'Ask the chair' },
  alreadyAgreed: { id: 'agendaBuilder.step.alreadyAgreed', defaultMessage: 'The chair already agreed' },
  askAgain: { id: 'agendaBuilder.step.askAgain', defaultMessage: 'Ask the chair again' },
  chairAsked: {
    id: 'agendaBuilder.step.chairAsked',
    defaultMessage: 'The chair has been asked to agree the agenda.',
  },
  waitingForYou: { id: 'agendaBuilder.step.waitingForYou', defaultMessage: 'Waiting for you' },
  notAskedYet: { id: 'agendaBuilder.step.notAskedYet', defaultMessage: 'You have not been asked yet' },
  afterChair: { id: 'agendaBuilder.step.afterChair', defaultMessage: 'After the chair agrees' },
  secretaryNext: { id: 'agendaBuilder.step.secretaryNext', defaultMessage: 'The secretary does this next' },
  whenReady: { id: 'agendaBuilder.step.whenReady', defaultMessage: 'When the agenda is ready' },
  publishChanges: { id: 'agendaBuilder.step.publishChanges', defaultMessage: 'Publish the changes' },
  someChanges: {
    id: 'agendaBuilder.step.someChanges',
    defaultMessage: 'Members don’t see your latest changes yet',
  },
  changesReader: { id: 'agendaBuilder.step.changesReader', defaultMessage: 'The secretary is changing the agenda' },
  changesReaderLine: {
    id: 'agendaBuilder.step.changesReaderLine',
    defaultMessage: 'Members read the last published agenda until then',
  },
  readAll: { id: 'agendaBuilder.step.readAll', defaultMessage: 'Read the comments' },
  inProgressTitle: { id: 'agendaBuilder.banner.inProgress', defaultMessage: 'The meeting is in progress' },
  inProgressLine: {
    id: 'agendaBuilder.banner.inProgressLine',
    defaultMessage: 'You can still add items and papers. They are marked “Tabled at the meeting”.',
  },
  inProgressReader: {
    id: 'agendaBuilder.banner.inProgressReader',
    defaultMessage: 'The secretary can still add items and papers, marked “Tabled at the meeting”.',
  },
  closedTitle: { id: 'agendaBuilder.banner.closed', defaultMessage: 'The agenda can no longer change' },
  closedLine: { id: 'agendaBuilder.banner.closedLine', defaultMessage: 'The meeting has been held or cancelled.' },
  // Sections
  noItemsYet: { id: 'agendaBuilder.section.noItemsYet', defaultMessage: 'No items yet' },
  together: { id: 'agendaBuilder.section.together', defaultMessage: 'Approved together' },
  membersOnly: { id: 'agendaBuilder.section.membersOnlyBadge', defaultMessage: 'Members only' },
  papersLand: { id: 'agendaBuilder.section.papersLand', defaultMessage: 'Waiting papers are added here' },
  addSection: { id: 'agendaBuilder.addASection', defaultMessage: 'Add a section' },
  addBreak: { id: 'agendaBuilder.addABreak', defaultMessage: 'Add a break' },
  rename: { id: 'agendaBuilder.section.renameOnly', defaultMessage: 'Rename' },
  usualPurpose: { id: 'agendaBuilder.section.usualPurpose', defaultMessage: 'Usual purpose of new items' },
  usualPurposeHint: {
    id: 'agendaBuilder.section.usualPurposeHint',
    defaultMessage: 'Items already in the section keep theirs.',
  },
  togetherOn: {
    id: 'agendaBuilder.section.togetherOn',
    defaultMessage: 'Approve these together, without discussion',
  },
  togetherOff: { id: 'agendaBuilder.section.togetherOff', defaultMessage: 'Discuss these one by one' },
  membersOnlyOn: { id: 'agendaBuilder.section.hideGuests', defaultMessage: 'Show to members only, not guests' },
  membersOnlyOff: { id: 'agendaBuilder.section.showGuests', defaultMessage: 'Show to guests too' },
  papersHere: { id: 'agendaBuilder.section.papersHere', defaultMessage: 'Add waiting papers here' },
  // Adding an item
  addTitle: { id: 'agendaBuilder.addBox.title', defaultMessage: 'Title of the new item' },
  addFirst: { id: 'agendaBuilder.addBox.first', defaultMessage: 'Type the title of the first item' },
  add: { id: 'agendaBuilder.addBox.add', defaultMessage: 'Add' },
  done: { id: 'agendaBuilder.addBox.done', defaultMessage: 'Done' },
  closeBox: { id: 'agendaBuilder.addBox.close', defaultMessage: 'Close the box' },
  orPick: { id: 'agendaBuilder.addBox.orPick', defaultMessage: 'Or pick one' },
  waitingPaper: { id: 'agendaBuilder.addBox.waitingPaper', defaultMessage: 'Paper waiting for a meeting' },
  regularItem: { id: 'agendaBuilder.addBox.regular', defaultMessage: 'Regular item' },
  // Adding a break
  breakAfter: { id: 'agendaBuilder.break.after', defaultMessage: 'After which item' },
  breakMinutes: { id: 'agendaBuilder.break.minutes', defaultMessage: 'How long, in minutes' },
  searchItems: { id: 'agendaBuilder.break.search', defaultMessage: 'Search items' },
  noItemsFound: { id: 'agendaBuilder.break.none', defaultMessage: 'No items found.' },
  // Rows
  noPapers: { id: 'agendaBuilder.row.noPapers', defaultMessage: 'No papers yet' },
  noPapersShort: { id: 'agendaBuilder.row.noPapersShort', defaultMessage: 'no papers' },
  setTime: { id: 'agendaBuilder.row.setTime', defaultMessage: 'Set the time' },
  noTime: { id: 'agendaBuilder.row.noTime', defaultMessage: 'No time' },
  otherTime: { id: 'agendaBuilder.row.otherTime', defaultMessage: 'Another time' },
  otherTimeTitle: { id: 'agendaBuilder.row.otherTimeTitle', defaultMessage: 'Time in minutes' },
  setTimeSubmit: { id: 'agendaBuilder.row.setTimeSubmit', defaultMessage: 'Set' },
  // The item beside the agenda
  item: { id: 'agendaBuilder.panel.item', defaultMessage: 'Item' },
  break: { id: 'agendaBuilder.panel.break', defaultMessage: 'Break' },
  closeItem: { id: 'agendaBuilder.panel.close', defaultMessage: 'Close the item' },
  back: { id: 'agendaBuilder.panel.back', defaultMessage: 'Back to the agenda' },
  title: { id: 'agendaBuilder.panel.title', defaultMessage: 'Title' },
  time: { id: 'agendaBuilder.panel.time', defaultMessage: 'Time' },
  asked: { id: 'agendaBuilder.panel.asked', defaultMessage: 'What the committee is asked to decide' },
  presents: { id: 'agendaBuilder.panel.presents', defaultMessage: 'Who presents it' },
  searchOrType: { id: 'agendaBuilder.panel.searchOrType', defaultMessage: 'Search or type a name' },
  addPapers: { id: 'agendaBuilder.panel.addPapers', defaultMessage: 'Add papers' },
  more: { id: 'agendaBuilder.panel.more', defaultMessage: 'More: note, other attendees, sub-items' },
  moreSub: { id: 'agendaBuilder.panel.moreSub', defaultMessage: 'More: note, other attendees' },
  note: { id: 'agendaBuilder.panel.note', defaultMessage: 'Note for the members' },
  attendees: { id: 'agendaBuilder.panel.attendees', defaultMessage: 'Other people attending for this item' },
  attendeesHint: {
    id: 'agendaBuilder.panel.attendeesHint',
    defaultMessage: 'For this item only. They can read its papers.',
  },
  subItems: { id: 'agendaBuilder.panel.subItems', defaultMessage: 'Sub-items' },
  newSubItem: { id: 'agendaBuilder.panel.newSubItem', defaultMessage: 'Title of the new sub-item' },
  outdent: { id: 'agendaBuilder.panel.outdent', defaultMessage: 'Make it an item again' },
  everyone: { id: 'agendaBuilder.panel.everyone', defaultMessage: 'everyone at the meeting' },
  moveSection: { id: 'agendaBuilder.panel.moveSection', defaultMessage: 'Move to another section' },
  movePlace: { id: 'agendaBuilder.panel.movePlace', defaultMessage: 'Move to another place' },
  atPosition: { id: 'agendaBuilder.panel.atPosition', defaultMessage: 'At a place I choose' },
  remove: { id: 'agendaBuilder.panel.remove', defaultMessage: 'Remove' },
  openPaper: { id: 'agendaBuilder.panel.openPaper', defaultMessage: 'Open the paper’s page' },
  // Preview
  previewTitle: { id: 'agendaBuilder.preview.title', defaultMessage: 'Preview the agenda' },
  previewPerson: { id: 'agendaBuilder.preview.person', defaultMessage: 'As' },
  // Papers waiting for a meeting
  trayLead: { id: 'agendaBuilder.tray.lead', defaultMessage: 'Accepted papers waiting for a meeting.' },
  trayAdd: { id: 'agendaBuilder.tray.addShort', defaultMessage: 'Add' },
  lateCHAIR_APPROVAL: { id: 'agendaBuilder.tray.lateChair', defaultMessage: 'Late: the chair must agree' },
  lateALLOW: { id: 'agendaBuilder.tray.lateAllow', defaultMessage: 'Late' },
  lateBLOCK: { id: 'agendaBuilder.tray.lateBlock', defaultMessage: 'Late: not accepted any more' },
})

/** Texts with values. */
export const bmv = defineMessages<{
  undone: { what: string }
  undoAdded: { title: string }
  undoMoved: { title: string }
  undoChanged: { title: string }
  undoTime: { title: string }
  undoPurpose: { title: string }
  itemsAndTime: { count: number; time: string }
  itemsOnly: { count: number }
  missingTime: { count: number }
  stepOf: { step: number; count: number; name: string }
  askedOn: { chair: string; when: string }
  agreedOn: { chair: string; when: string }
  agreedRecorded: { chair: string; when: string; secretary: string }
  comment: { chair: string; text: string }
  publishedOn: { when: string }
  unseen: { count: number }
  addTo: { section: string }
  titleIn: { section: string }
  tooLong: { max: number }
  waitingPaper: { reference: string }
  sectionPurpose: { section: string; purpose: string }
  paperCount: { count: number }
  onlySee: { count: number }
  onlySeeHidden: { count: number }
  purposeOf: { purpose: string; title: string }
  timeOf: { time: string; title: string }
  setTimeOf: { title: string }
  endsAt: { ends: string }
  endsBefore: { ends: string; time: string }
  endsAfter: { ends: string; time: string }
  itemNumber: { number: string }
  onlyThese: { count: number }
  indent: { title: string }
  subItemAdd: { title: string }
  trayLead: { section: string }
  trayLeadDrag: { section: string }
  trayDue: { date: string }
}>({
  undone: { id: 'agendaBuilder.v.undone', defaultMessage: 'Undone: {what}' },
  undoAdded: { id: 'agendaBuilder.v.undoAdded', defaultMessage: '“{title}” added' },
  undoMoved: { id: 'agendaBuilder.v.undoMoved', defaultMessage: '“{title}” moved' },
  undoChanged: { id: 'agendaBuilder.v.undoChanged', defaultMessage: '“{title}” changed' },
  undoTime: { id: 'agendaBuilder.v.undoTime', defaultMessage: 'the time of “{title}” changed' },
  undoPurpose: { id: 'agendaBuilder.v.undoPurpose', defaultMessage: 'the purpose of “{title}” changed' },
  itemsAndTime: {
    id: 'agendaBuilder.v.itemsAndTime',
    defaultMessage: '{count, plural, one {# item} other {# items}}, {time}',
  },
  itemsOnly: { id: 'agendaBuilder.v.itemsOnly', defaultMessage: '{count, plural, one {# item} other {# items}}' },
  missingTime: {
    id: 'agendaBuilder.v.missingTime',
    defaultMessage: '{count, plural, one {# item has} other {# items have}} no time.',
  },
  stepOf: {
    id: 'agendaBuilder.v.stepOf',
    defaultMessage: 'Step {step, number} of {count, number}: {name}',
  },
  askedOn: { id: 'agendaBuilder.v.askedOn', defaultMessage: '{chair} was asked on {when}' },
  agreedOn: { id: 'agendaBuilder.v.agreedOn', defaultMessage: '{chair} agreed on {when}' },
  agreedRecorded: {
    id: 'agendaBuilder.v.agreedRecorded',
    defaultMessage: '{chair} agreed, recorded by {secretary} on {when}',
  },
  comment: { id: 'agendaBuilder.v.comment', defaultMessage: '{chair}: “{text}”' },
  publishedOn: {
    id: 'agendaBuilder.v.publishedOn',
    defaultMessage: 'On {when}. Members see the agenda as it is here.',
  },
  unseen: {
    id: 'agendaBuilder.v.unseen',
    defaultMessage: 'Members don’t see {count, plural, one {# change} other {# changes}} yet',
  },
  addTo: { id: 'agendaBuilder.v.addTo', defaultMessage: 'Add item to {section}' },
  titleIn: { id: 'agendaBuilder.v.titleIn', defaultMessage: 'Title of the new item in {section}' },
  tooLong: { id: 'agendaBuilder.v.tooLong', defaultMessage: 'At most {max, number} characters.' },
  waitingPaper: { id: 'agendaBuilder.v.waitingPaper', defaultMessage: 'Paper waiting for a meeting · {reference}' },
  sectionPurpose: {
    id: 'agendaBuilder.v.sectionPurpose',
    defaultMessage: 'New items in {section} are now “{purpose}”.',
  },
  paperCount: { id: 'agendaBuilder.v.paperCount', defaultMessage: '{count, plural, one {# paper} other {# papers}}' },
  onlySee: {
    id: 'agendaBuilder.v.onlySee',
    defaultMessage: 'Only {count, plural, one {# person} other {# people}} can see this',
  },
  onlySeeHidden: {
    id: 'agendaBuilder.v.onlySeeHidden',
    defaultMessage: 'Only {count, plural, one {# person} other {# people}} can see this, title hidden from the others',
  },
  purposeOf: { id: 'agendaBuilder.v.purposeOf', defaultMessage: '{purpose}: purpose of {title}' },
  timeOf: { id: 'agendaBuilder.v.timeOf', defaultMessage: '{time}: time for {title}' },
  setTimeOf: { id: 'agendaBuilder.v.setTimeOf', defaultMessage: 'Set the time of {title}' },
  endsAt: { id: 'agendaBuilder.v.endsAt', defaultMessage: 'Ends {ends}, the planned end' },
  endsBefore: { id: 'agendaBuilder.v.endsBefore', defaultMessage: 'Ends {ends}, {time} before the planned end' },
  endsAfter: { id: 'agendaBuilder.v.endsAfter', defaultMessage: 'Ends {ends}, {time} after the planned end' },
  itemNumber: { id: 'agendaBuilder.v.itemNumber', defaultMessage: 'Item {number}' },
  onlyThese: {
    id: 'agendaBuilder.v.onlyThese',
    defaultMessage: 'only {count, plural, one {# person} other {# people}}',
  },
  indent: { id: 'agendaBuilder.v.indent', defaultMessage: 'Make it a sub-item of “{title}”' },
  subItemAdd: { id: 'agendaBuilder.v.subItemAdd', defaultMessage: 'Add a sub-item to {title}' },
  trayLead: {
    id: 'agendaBuilder.v.trayLeadAdd',
    defaultMessage: 'Add puts a paper at the end of “{section}”.',
  },
  trayLeadDrag: {
    id: 'agendaBuilder.v.trayLeadDrag',
    defaultMessage: 'Add puts a paper at the end of “{section}”. You can also drag it.',
  },
  trayDue: { id: 'agendaBuilder.v.trayDue', defaultMessage: 'Papers were due on {date}.' },
})

/** Texts with words in bold: `<b>` takes a function that draws them. */
export const bmr = defineMessages<{
  addAsNew: { title: string; b: MessageTag }
  purposeIs: { purpose: string; b: MessageTag }
  whoCanSeeIs: { who: string; b: MessageTag }
  addName: { name: string; b: MessageTag }
}>({
  addAsNew: { id: 'agendaBuilder.v.addAsNew', defaultMessage: 'Add “<b>{title}</b>” as a new item' },
  whoCanSeeIs: { id: 'agendaBuilder.v.whoCanSeeIs', defaultMessage: 'Who can see this: <b>{who}</b>' },
  purposeIs: { id: 'agendaBuilder.v.purposeIs', defaultMessage: 'Usual purpose of new items: <b>{purpose}</b>' },
  addName: { id: 'agendaBuilder.v.addName', defaultMessage: 'Add the name “<b>{name}</b>”' },
})
