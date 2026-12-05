import { defineMessages } from 'react-intl'

/**
 * The names of the sections of Administration (`adminSections` in app/navigation.ts), for the section links and the
 * overview's groups (redesign E07 T1). Apart from the kit's other words: the section links mount with every page of
 * the shell, so this file is in the first route's code and stays small. The `adminKit` catalogue part holds the text.
 */
export const sectionMessages = defineMessages({
  sectionOverview: { id: 'adminKit.section.overview', defaultMessage: 'Overview' },
  sectionPeople: { id: 'adminKit.section.people', defaultMessage: 'People and access' },
  sectionMemos: { id: 'adminKit.section.memos', defaultMessage: 'Memos' },
  sectionCommitteeTypes: { id: 'adminKit.section.committeeTypes', defaultMessage: '{Forum} types' },
  sectionWorkflows: { id: 'adminKit.section.workflows', defaultMessage: 'Workflows' },
  sectionOpenTasks: { id: 'adminKit.section.openTasks', defaultMessage: 'Open tasks' },
  sectionSettings: { id: 'adminKit.section.settings', defaultMessage: 'Organisation-wide settings' },
  sectionRecords: { id: 'adminKit.section.records', defaultMessage: 'Records' },
})
