import { defineMessages } from 'react-intl'

/**
 * Distribution lists (redesign E07 T6) and the member editor they share with Queues (T9). The ids start with
 * `admin.`, so they load with the admin pages' catalogue part, not with core.
 */
export const listMessages = defineMessages({
  title: { id: 'admin.lists.title', defaultMessage: 'Distribution lists' },
  lead: {
    id: 'admin.lists.lead',
    defaultMessage:
      'Named groups of people and positions to copy memos to. A list is expanded when the copy is sent: whoever holds a position then gets it.',
  },
  caption: { id: 'admin.lists.caption', defaultMessage: 'Distribution lists' },
  colName: { id: 'admin.lists.col.name', defaultMessage: 'Name' },
  colMembers: { id: 'admin.lists.col.members', defaultMessage: 'Members' },
  colActions: { id: 'admin.lists.col.actions', defaultMessage: 'Actions' },
  add: { id: 'admin.lists.add', defaultMessage: 'Add list' },
  edit: { id: 'admin.lists.edit', defaultMessage: 'Edit' },
  emptyTitle: { id: 'admin.lists.empty.title', defaultMessage: 'No distribution lists yet.' },
  emptyLead: {
    id: 'admin.lists.empty.lead',
    defaultMessage:
      'Make a list for a group you often copy memos to, such as a committee. Add positions rather than people, and the list stays right when people move.',
  },
  noMatch: { id: 'admin.lists.noMatch', defaultMessage: 'No lists match.' },
  dialogLead: {
    id: 'admin.lists.dialog.lead',
    defaultMessage: 'People named here get a copy. Positions are expanded when the copy is sent.',
  },
  name: { id: 'admin.lists.name', defaultMessage: 'Name' },
  memberHint: {
    id: 'admin.lists.member.hint',
    defaultMessage: 'A position reaches whoever holds it when a copy is sent.',
  },
  NAME_TAKEN: { id: 'admin.lists.refused.nameTaken', defaultMessage: 'Another list in use has this name.' },
  conflict: { id: 'admin.lists.conflict', defaultMessage: 'Someone changed this list meanwhile. Open it again.' },
  failed: { id: 'admin.lists.failed', defaultMessage: 'That did not work. Try again.' },
  cancel: { id: 'admin.lists.cancel', defaultMessage: 'Cancel' },
  save: { id: 'admin.lists.save', defaultMessage: 'Save' },
  saved: { id: 'admin.lists.saved', defaultMessage: 'Saved.' },
  switchOff: { id: 'admin.lists.switchOff', defaultMessage: 'Switch off' },
  switchOffHint: { id: 'admin.lists.switchOff.hint', defaultMessage: 'No longer offered in Copy to' },
  switchOffLead: {
    id: 'admin.lists.switchOff.lead',
    defaultMessage:
      'It will no longer be offered in Copy to. Memos that were copied to it keep it, and nothing already sent changes.',
  },
  switchedOff: {
    id: 'admin.lists.switchedOff',
    defaultMessage: 'The list is switched off. Memos that used it keep it.',
  },
})

export const listValues = defineMessages<{
  editName: { name: string }
  switchOffTitle: { name: string }
  footer: { count: number }
  positions: { count: number }
  people: { count: number }
}>({
  editName: { id: 'admin.lists.editName', defaultMessage: 'Edit {name}' },
  switchOffTitle: { id: 'admin.lists.switchOff.title', defaultMessage: 'Switch off {name}?' },
  footer: {
    id: 'admin.lists.footer',
    defaultMessage:
      '{count, plural, one {# list} other {# lists}}. Switched-off lists are not offered in Copy to; memos that used them keep them.',
  },
  positions: { id: 'admin.lists.positions', defaultMessage: '{count, plural, one {# position} other {# positions}}' },
  people: { id: 'admin.lists.people', defaultMessage: '{count, plural, one {# person} other {# people}}' },
})

/** The member editor and the member chips, shared by Distribution lists and Queues. */
export const memberMessages = defineMessages({
  members: { id: 'admin.members.legend', defaultMessage: 'Members' },
  none: { id: 'admin.members.none', defaultMessage: 'No members yet.' },
  required: { id: 'admin.members.required', defaultMessage: 'Add at least one member.' },
  kind: { id: 'admin.members.kind', defaultMessage: 'Add a' },
  person: { id: 'admin.members.person', defaultMessage: 'Person' },
  position: { id: 'admin.members.position', defaultMessage: 'Position' },
  member: { id: 'admin.members.member', defaultMessage: 'Member' },
  add: { id: 'admin.members.add', defaultMessage: 'Add member' },
  vacant: { id: 'admin.members.vacant', defaultMessage: 'Vacant' },
})

export const memberValues = defineMessages<{
  count: { count: number }
  more: { count: number }
  remove: { name: string }
  position: { holder: string }
  person: { title: string }
}>({
  count: { id: 'admin.members.count', defaultMessage: '{count, plural, one {# member} other {# members}}' },
  more: { id: 'admin.members.more', defaultMessage: '+{count} more' },
  remove: { id: 'admin.members.remove', defaultMessage: 'Remove {name}' },
  position: { id: 'admin.members.position.held', defaultMessage: 'Position · {holder} holds it now' },
  person: { id: 'admin.members.person.title', defaultMessage: 'Person · {title}' },
})
