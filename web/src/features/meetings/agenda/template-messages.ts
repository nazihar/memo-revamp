import { defineMessages } from 'react-intl'

/** Texts of the committee type's Agenda tab (Phase 4 E03 T7, flow R), in the `agendaBuilder` catalogue part. */
export const tm = defineMessages({
  tab: { id: 'agendaBuilder.template.tab', defaultMessage: 'Agenda' },
  chairAgreement: {
    id: 'agendaBuilder.template.chairAgreement',
    defaultMessage: 'The chair agrees the agenda before it is first published',
  },
  chairAgreementHint: {
    id: 'agendaBuilder.template.chairAgreementHint',
    defaultMessage: 'The secretary can record an agreement the chair gave by email or in person.',
  },
  standard: { id: 'agendaBuilder.template.standard', defaultMessage: 'Standard agenda' },
  standardHint: {
    id: 'agendaBuilder.template.standardHint',
    defaultMessage: 'New meetings start from this; meetings already started keep theirs.',
  },
  noSections: { id: 'agendaBuilder.template.noSections', defaultMessage: 'The standard agenda has no sections.' },
  sectionTitle: { id: 'agendaBuilder.template.sectionTitle', defaultMessage: 'Section title' },
  consent: { id: 'agendaBuilder.template.consent', defaultMessage: 'Approved together, without discussion' },
  membersOnly: { id: 'agendaBuilder.template.membersOnly', defaultMessage: 'Members only' },
  landsHere: { id: 'agendaBuilder.template.landsHere', defaultMessage: 'Waiting papers are added here' },
  usualPurpose: { id: 'agendaBuilder.template.usualPurpose', defaultMessage: 'Usual purpose of new items' },
  usualPurposeHint: {
    id: 'agendaBuilder.template.usualPurposeHint',
    defaultMessage: 'An item added to the section starts with it. It can be changed on the agenda.',
  },
  moveSectionUp: { id: 'agendaBuilder.template.moveSectionUp', defaultMessage: 'Move section up' },
  moveSectionDown: { id: 'agendaBuilder.template.moveSectionDown', defaultMessage: 'Move section down' },
  removeSection: { id: 'agendaBuilder.template.removeSection', defaultMessage: 'Remove section' },
  addSection: { id: 'agendaBuilder.template.addSection', defaultMessage: 'Add section' },
  itemTitle: { id: 'agendaBuilder.template.itemTitle', defaultMessage: 'Regular item' },
  standingKind: { id: 'agendaBuilder.template.standingKind', defaultMessage: 'Kind' },
  noKind: { id: 'agendaBuilder.template.noKind', defaultMessage: 'Other' },
  purpose: { id: 'agendaBuilder.template.purpose', defaultMessage: 'Purpose' },
  minutes: { id: 'agendaBuilder.template.minutes', defaultMessage: 'Minutes' },
  moveUp: { id: 'agendaBuilder.template.moveUp', defaultMessage: 'Move up' },
  moveDown: { id: 'agendaBuilder.template.moveDown', defaultMessage: 'Move down' },
  removeItem: { id: 'agendaBuilder.template.removeItem', defaultMessage: 'Remove regular item' },
  addItem: { id: 'agendaBuilder.template.addItem', defaultMessage: 'Add regular item' },
  newItem: { id: 'agendaBuilder.template.newItem', defaultMessage: 'New regular item' },
})

export const tmv = defineMessages<{
  sectionNumber: { number: number }
  sectionActions: { title: string }
  itemActions: { title: string }
  itemsOf: { title: string }
  addItemTo: { title: string }
}>({
  sectionNumber: { id: 'agendaBuilder.template.sectionNumber', defaultMessage: 'Section {number}' },
  sectionActions: { id: 'agendaBuilder.template.sectionActions', defaultMessage: 'Actions for the section {title}' },
  itemActions: { id: 'agendaBuilder.template.itemActions', defaultMessage: 'Actions for {title}' },
  itemsOf: { id: 'agendaBuilder.template.itemsOf', defaultMessage: 'Regular items of {title}' },
  addItemTo: { id: 'agendaBuilder.template.addItemTo', defaultMessage: 'Add regular item to {title}' },
})
