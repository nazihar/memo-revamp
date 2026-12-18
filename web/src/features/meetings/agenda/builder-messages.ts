import { defineMessages } from 'react-intl'

/**
 * Texts of the builder's header, banner and tray (the `Agenda` board, 2026-12-16): the agenda's state beside the title,
 * where it stands and what happens next, the three facts under it, and what Add does. The `agendaBuilder` prefix keeps
 * them in the builder's catalogue part.
 */
export const bm = defineMessages({
  notStarted: { id: 'agendaBuilder.state.notStarted', defaultMessage: 'Not started' },
  notPublished: { id: 'agendaBuilder.state.notPublished', defaultMessage: 'Not published yet' },
  changes: { id: 'agendaBuilder.state.changes', defaultMessage: 'Changes not published' },
  inProgress: { id: 'agendaBuilder.state.inProgress', defaultMessage: 'Meeting in progress' },
  closed: { id: 'agendaBuilder.state.closed', defaultMessage: 'Closed to changes' },
  actions: { id: 'agendaBuilder.actions', defaultMessage: 'Agenda actions' },
  whereItStands: { id: 'agendaBuilder.banner', defaultMessage: 'Where the agenda stands' },
  facts: { id: 'agendaBuilder.facts', defaultMessage: 'About this agenda' },
  factDue: { id: 'agendaBuilder.facts.due', defaultMessage: 'Papers due' },
  factAgreement: { id: 'agendaBuilder.facts.agreement', defaultMessage: 'Chair’s agreement' },
  factMembers: { id: 'agendaBuilder.facts.members', defaultMessage: 'Members read' },
  notYet: { id: 'agendaBuilder.facts.notYet', defaultMessage: 'not yet' },
  nothingYet: {
    id: 'agendaBuilder.facts.nothingYet',
    defaultMessage: 'nothing yet: the agenda has not been published',
  },
  waitingChair: { id: 'agendaBuilder.banner.waitingChair', defaultMessage: 'Waiting for the chair’s agreement' },
  waitingChairLine: {
    id: 'agendaBuilder.banner.waitingChairLine',
    defaultMessage: 'The chair agrees the agenda before it is first published. Members see nothing until then.',
  },
  waitingYou: { id: 'agendaBuilder.banner.waitingYou', defaultMessage: 'Waiting for your agreement' },
  waitingYouLine: {
    id: 'agendaBuilder.banner.waitingYouLine',
    defaultMessage: 'Read the draft below, then agree it or send the secretary your comments.',
  },
  unpublishedLine: {
    id: 'agendaBuilder.banner.unpublishedLine',
    defaultMessage: 'Members see nothing until you publish revision 1.',
  },
  unpublishedReader: {
    id: 'agendaBuilder.banner.unpublishedReader',
    defaultMessage: 'Members see nothing until the secretary publishes it.',
  },
  changesTitle: { id: 'agendaBuilder.banner.changes', defaultMessage: 'Changes the members do not see yet' },
  changesReader: { id: 'agendaBuilder.banner.changesReader', defaultMessage: 'The secretary is changing the agenda' },
  cleanLine: { id: 'agendaBuilder.banner.cleanLine', defaultMessage: 'Members see the agenda as it is here.' },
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
  previewTitle: { id: 'agendaBuilder.preview.title', defaultMessage: 'Preview the agenda' },
  previewPerson: { id: 'agendaBuilder.preview.person', defaultMessage: 'As' },
  trayLead: { id: 'agendaBuilder.tray.lead', defaultMessage: 'Accepted papers waiting for an agenda.' },
  late: { id: 'agendaBuilder.tray.late', defaultMessage: 'Late' },
})

/** Texts with values. */
export const bmv = defineMessages<{
  published: { revision: number }
  changesLine: { revision: number; next: number }
  changesReaderLine: { revision: number }
  dueOnTime: { date: string }
  dueCHAIR_APPROVAL: { date: string }
  dueALLOW: { date: string }
  dueBLOCK: { date: string }
  agreement: { chair: string; when: string }
  agreementOnBehalf: { chair: string; when: string; secretary: string }
  revision: { revision: number; date: string }
  trayLead: { section: string }
  accepted: { date: string }
}>({
  published: { id: 'agendaBuilder.v.publishedState', defaultMessage: 'Published · revision {revision, number}' },
  changesLine: {
    id: 'agendaBuilder.v.changesLine',
    defaultMessage:
      'Members still read revision {revision, number}. Publish revision {next, number} to show them what changed.',
  },
  changesReaderLine: {
    id: 'agendaBuilder.v.changesReaderLine',
    defaultMessage: 'Members still read revision {revision, number} until the secretary publishes the changes.',
  },
  dueOnTime: { id: 'agendaBuilder.v.dueOnTime', defaultMessage: '{date}, published on time' },
  dueCHAIR_APPROVAL: {
    id: 'agendaBuilder.v.dueChair',
    defaultMessage: '{date}, passed: late papers go to the chair first',
  },
  dueALLOW: { id: 'agendaBuilder.v.dueAllow', defaultMessage: '{date}, passed: late papers are marked “Late paper”' },
  dueBLOCK: { id: 'agendaBuilder.v.dueBlock', defaultMessage: '{date}, passed: late papers are not accepted' },
  agreement: { id: 'agendaBuilder.v.agreement', defaultMessage: '{chair}, {when}' },
  agreementOnBehalf: {
    id: 'agendaBuilder.v.agreementOnBehalf',
    defaultMessage: '{chair}, {when} (recorded by {secretary})',
  },
  revision: { id: 'agendaBuilder.v.revision', defaultMessage: 'revision {revision, number}, published {date}' },
  trayLead: {
    id: 'agendaBuilder.v.trayLead',
    defaultMessage: 'Accepted papers. Add puts one at the end of {section}.',
  },
  accepted: { id: 'agendaBuilder.v.trayAccepted', defaultMessage: 'accepted {date}' },
})
