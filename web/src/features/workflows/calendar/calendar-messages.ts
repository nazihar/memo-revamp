import { defineMessages } from 'react-intl'

/** The business calendar's words (redesign E07 T9; board `BusinessCalendar`), in the admin catalogue part. */
export const calendarMessages = defineMessages({
  title: { id: 'workflows.calendar.title', defaultMessage: 'Business calendar' },
  lead: {
    id: 'workflows.calendar.lead',
    defaultMessage:
      'Deadlines in working time count only these hours. Changes apply to tasks that start afterwards; tasks already waiting keep their due times.',
  },
  week: { id: 'workflows.calendar.week', defaultMessage: 'Working hours' },
  defaulted: {
    id: 'workflows.calendar.defaulted',
    defaultMessage: 'Not set yet: Sunday to Thursday, 9:00 to 17:00. Save to keep or change it.',
  },
  notWorked: { id: 'workflows.calendar.notWorked', defaultMessage: 'Not worked' },
  addPeriod: { id: 'workflows.calendar.addPeriod', defaultMessage: 'Add hours' },
  from: { id: 'workflows.calendar.from', defaultMessage: 'From' },
  until: { id: 'workflows.calendar.until', defaultMessage: 'Until' },
  saveWeek: { id: 'workflows.calendar.saveWeek', defaultMessage: 'Save working hours' },
  days: { id: 'workflows.calendar.days', defaultMessage: 'Holidays and special days' },
  noDays: { id: 'workflows.calendar.noDays', defaultMessage: 'No special days this month.' },
  noDaysLead: {
    id: 'workflows.calendar.noDays.lead',
    defaultMessage: 'Holidays and days with other hours in this month appear here.',
  },
  colDay: { id: 'workflows.calendar.col.day', defaultMessage: 'Day' },
  colHours: { id: 'workflows.calendar.col.hours', defaultMessage: 'Hours' },
  colActions: { id: 'workflows.calendar.col.actions', defaultMessage: 'Actions' },
  closed: { id: 'workflows.calendar.closed', defaultMessage: 'Closed' },
  otherHours: { id: 'workflows.calendar.otherHours', defaultMessage: 'Other hours' },
  notWorkingDays: { id: 'workflows.calendar.legend.notWorking', defaultMessage: 'Grey dates are not working days' },
  legend: { id: 'workflows.calendar.legend', defaultMessage: 'What the colours mean' },
  previousMonth: { id: 'workflows.calendar.previousMonth', defaultMessage: 'Previous month' },
  nextMonth: { id: 'workflows.calendar.nextMonth', defaultMessage: 'Next month' },
  addDays: { id: 'workflows.calendar.addDays', defaultMessage: 'Add a day or a range' },
  addDaysLead: {
    id: 'workflows.calendar.addDays.lead',
    defaultMessage: 'A holiday, or a day with other hours. Tasks already waiting keep their due times.',
  },
  firstDay: { id: 'workflows.calendar.firstDay', defaultMessage: 'First day' },
  lastDay: { id: 'workflows.calendar.lastDay', defaultMessage: 'Last day of a range' },
  dayKind: { id: 'workflows.calendar.dayKind', defaultMessage: 'The day is' },
  kindClosed: { id: 'workflows.calendar.kind.closed', defaultMessage: 'Closed (a holiday)' },
  kindHours: { id: 'workflows.calendar.kind.hours', defaultMessage: 'Worked, with these hours' },
  note: { id: 'workflows.calendar.note', defaultMessage: 'Note' },
  add: { id: 'workflows.calendar.add', defaultMessage: 'Add' },
  cancel: { id: 'workflows.calendar.cancel', defaultMessage: 'Cancel' },
  preview: { id: 'workflows.calendar.preview', defaultMessage: 'When is it due?' },
  previewLead: {
    id: 'workflows.calendar.preview.lead',
    defaultMessage: 'A deadline such as P2D (two working days) or PT4H (four working hours), counted from now.',
  },
  duration: { id: 'workflows.calendar.duration', defaultMessage: 'Deadline' },
  workingTime: { id: 'workflows.calendar.workingTime', defaultMessage: 'Count working time only' },
  calculate: { id: 'workflows.calendar.calculate', defaultMessage: 'Calculate' },
  noWorkingTime: { id: 'workflows.calendar.noWorkingTime', defaultMessage: 'No working time ahead.' },
  saved: { id: 'workflows.calendar.saved', defaultMessage: 'Saved.' },
  failed: { id: 'workflows.calendar.failed', defaultMessage: 'That did not work. Try again.' },
  conflict: {
    id: 'workflows.calendar.conflict',
    defaultMessage: 'Someone changed the hours meanwhile. They have been reloaded.',
  },
  notDone: { id: 'workflows.calendar.notDone', defaultMessage: 'Not done' },
  removeDayText: {
    id: 'workflows.calendar.removeDay.text',
    defaultMessage:
      'The day goes back to the usual working hours, for every due date counted from now. Its hours and note are not kept.',
  },
  removeDayConfirm: { id: 'workflows.calendar.removeDay.confirm', defaultMessage: 'Remove' },
})

export const calendarValues = defineMessages<{
  timeZone: { zone: string }
  removePeriod: { day: string }
  removeDay: { day: string }
  removeDayTitle: { day: string }
  due: { time: string }
  example: { time: string }
  periodFrom: { day: string }
  periodUntil: { day: string }
  addOn: { day: string }
  cellClosed: { day: string }
  cellHours: { day: string; hours: string }
  cellOff: { day: string }
}>({
  periodFrom: { id: 'workflows.calendar.periodFrom', defaultMessage: '{day}, from' },
  removeDayTitle: { id: 'workflows.calendar.removeDay.title', defaultMessage: 'Remove {day} from the calendar?' },
  periodUntil: { id: 'workflows.calendar.periodUntil', defaultMessage: '{day}, until' },
  timeZone: { id: 'workflows.calendar.timeZone', defaultMessage: 'Time zone: {zone}' },
  removePeriod: { id: 'workflows.calendar.removePeriod', defaultMessage: 'Remove these hours on {day}' },
  removeDay: { id: 'workflows.calendar.removeDay', defaultMessage: 'Remove {day}' },
  addOn: { id: 'workflows.calendar.addOn', defaultMessage: 'Add hours on {day}' },
  due: { id: 'workflows.calendar.due', defaultMessage: 'Due {time}' },
  example: {
    id: 'workflows.calendar.example',
    defaultMessage: 'For example, a task due in 3 working days from now is due {time}.',
  },
  cellClosed: { id: 'workflows.calendar.cell.closed', defaultMessage: '{day}, closed' },
  cellHours: { id: 'workflows.calendar.cell.hours', defaultMessage: '{day}, other hours: {hours}' },
  cellOff: { id: 'workflows.calendar.cell.off', defaultMessage: '{day}, not a working day' },
})
