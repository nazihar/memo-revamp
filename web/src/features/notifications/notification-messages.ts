import { defineMessages, type IntlShape, type MessageDescriptor } from 'react-intl'
import { deviceLabel } from '@/features/me/device-label'
import { formatIsoDay, isIsoDay } from '@/lib/day'

/** Strings of the notification centre, preferences and the email settings (design E06 §8). */
export const nm = defineMessages({
  title: { id: 'notifications.title', defaultMessage: 'Notifications' },
  lead: { id: 'notifications.lead', defaultMessage: 'What happened to your account and your work.' },
  markAll: { id: 'notifications.markAll', defaultMessage: 'Mark all as read' },
  empty: {
    id: 'notifications.empty',
    defaultMessage: 'Nothing new. Notifications about your account and work appear here.',
  },

  prefsTitle: { id: 'notifications.prefs.title', defaultMessage: 'Notification settings' },
  prefsLead: {
    id: 'notifications.prefs.lead',
    defaultMessage: 'Choose how you hear about each kind of event. Security notices always reach you.',
  },
  prefsCaption: { id: 'notifications.prefs.caption', defaultMessage: 'Channels per kind of notification' },
  colCategory: { id: 'notifications.prefs.colCategory', defaultMessage: 'Kind' },
  channelInApp: { id: 'notifications.prefs.inApp', defaultMessage: 'In memo' },
  channelEmail: { id: 'notifications.prefs.email', defaultMessage: 'Email' },
  channelPhone: { id: 'notifications.prefs.phone', defaultMessage: 'Phone' },
  mandatory: { id: 'notifications.prefs.mandatory', defaultMessage: 'Always on, to protect your account' },
  saved: { id: 'notifications.prefs.saved', defaultMessage: 'Notification settings saved.' },
  saveFailed: { id: 'notifications.prefs.saveFailed', defaultMessage: 'That was not saved. Try again.' },
  watchTitle: { id: 'notifications.watch.title', defaultMessage: 'Memos you follow' },
  watchLead: {
    id: 'notifications.watch.lead',
    defaultMessage:
      'Followed memos tell you when a step is decided, a note is added or the memo closes. Anything that needs you always reaches you at once.',
  },
  autoWatch: { id: 'notifications.watch.auto', defaultMessage: 'Follow memos I act on' },
  autoWatchHint: {
    id: 'notifications.watch.autoHint',
    defaultMessage: 'You always follow the memos you write. You can still follow or unfollow any other memo yourself.',
  },
  watchEmail: { id: 'notifications.watch.email', defaultMessage: 'Email me about followed memos' },
  watchEmailDIGEST: { id: 'notifications.watch.email.digest', defaultMessage: 'Daily digest (default)' },
  watchEmailIMMEDIATE: { id: 'notifications.watch.email.immediate', defaultMessage: 'At once' },
  watchEmailOFF: { id: 'notifications.watch.email.off', defaultMessage: 'Never' },
  categorySECURITY: { id: 'notifications.category.security', defaultMessage: 'Security' },
  categoryADMINISTRATION: { id: 'notifications.category.administration', defaultMessage: 'Access and administration' },
  categoryWORKFLOW: { id: 'notifications.category.workflow', defaultMessage: 'Memo approvals' },
  categoryWATCHING: { id: 'notifications.category.watching', defaultMessage: 'Memos you follow' },
  categoryCALENDAR: { id: 'notifications.category.calendar', defaultMessage: 'Meeting invitations' },

  mailTitle: { id: 'mail.title', defaultMessage: 'Email' },
  mailLead: {
    id: 'mail.lead',
    defaultMessage:
      "Send this organisation's email through its own mail server. Without one, the platform's server is used.",
  },
  mailPlatform: { id: 'mail.platform', defaultMessage: "Email goes through the platform's mail server." },
  mailHost: { id: 'mail.host', defaultMessage: 'Mail server' },
  mailPort: { id: 'mail.port', defaultMessage: 'Port' },
  mailTls: { id: 'mail.tls', defaultMessage: 'Encryption' },
  mailTlsStarttls: { id: 'mail.tls.starttls', defaultMessage: 'STARTTLS (usually port 587)' },
  mailTlsTls: { id: 'mail.tls.tls', defaultMessage: 'TLS (usually port 465)' },
  mailTlsNone: { id: 'mail.tls.none', defaultMessage: 'None (test installations only)' },
  mailUsername: { id: 'mail.username', defaultMessage: 'User name' },
  mailPassword: { id: 'mail.password', defaultMessage: 'Password' },
  mailPasswordKeep: { id: 'mail.passwordKeep', defaultMessage: 'A password is stored. Leave empty to keep it.' },
  mailFromAddress: { id: 'mail.fromAddress', defaultMessage: 'Sender address' },
  mailFromName: { id: 'mail.fromName', defaultMessage: 'Sender name' },
  save: { id: 'mail.save', defaultMessage: 'Save' },
  remove: { id: 'mail.remove', defaultMessage: "Use the platform's server" },
  test: { id: 'mail.test', defaultMessage: 'Send a test email to me' },
  testOk: { id: 'mail.testOk', defaultMessage: 'Test email sent. Check your inbox.' },
  mailSaved: { id: 'mail.saved', defaultMessage: 'Mail server saved.' },
  mailRemoved: { id: 'mail.removed', defaultMessage: "Email goes through the platform's server again." },
  logTitle: { id: 'mail.log.title', defaultMessage: 'Recent emails' },
  logCaption: { id: 'mail.log.caption', defaultMessage: 'Delivery of recent emails, newest first' },
  logEmpty: { id: 'mail.log.empty', defaultMessage: 'No emails yet.' },
  colTo: { id: 'mail.log.to', defaultMessage: 'To' },
  colTemplate: { id: 'mail.log.template', defaultMessage: 'Email' },
  colStatus: { id: 'mail.log.status', defaultMessage: 'Status' },
  colAttempts: { id: 'mail.log.attempts', defaultMessage: 'Attempts' },
  colWhen: { id: 'mail.log.when', defaultMessage: 'Queued' },
  statusSENT: { id: 'mail.log.sent', defaultMessage: 'Sent' },
  statusPENDING: { id: 'mail.log.pending', defaultMessage: 'Waiting' },
  statusFAILED: { id: 'mail.log.failed', defaultMessage: 'Failed' },
})

/** Messages with values (typed, so a missing value is a compile error). */
export const nmv = defineMessages<{
  unreadItem: { text: string }
  prefCell: { category: string; channel: string }
  testFailed: { detail: string }
  mailInvalid: { detail: string }
}>({
  unreadItem: { id: 'notifications.unreadItem', defaultMessage: 'Unread: {text}' },
  prefCell: { id: 'notifications.prefs.cell', defaultMessage: '{category}: {channel}' },
  testFailed: { id: 'mail.testFailed', defaultMessage: 'The mail server did not accept the test email ({detail}).' },
  mailInvalid: { id: 'mail.invalid', defaultMessage: 'Check the mail server settings: {detail}' },
})

/**
 * The Notifications page's own words (redesign E06 §4.2), in the `notificationKinds` catalogue part with the kinds'
 * texts; the bell and Home do not use them.
 */
export const np = defineMessages({
  settings: { id: 'notificationsPage.settings', defaultMessage: 'Settings' },
  show: { id: 'notificationsPage.show', defaultMessage: 'Show' },
  all: { id: 'notificationsPage.all', defaultMessage: 'All' },
  unread: { id: 'notificationsPage.unread', defaultMessage: 'Unread' },
  kind: { id: 'notificationsPage.kind', defaultMessage: 'Kind' },
  filtersLabel: { id: 'notificationsPage.filters', defaultMessage: 'Filter notifications' },
  showNotifications: { id: 'notificationsPage.showNotifications', defaultMessage: 'Show notifications' },
  today: { id: 'notificationsPage.group.today', defaultMessage: 'Today' },
  yesterday: { id: 'notificationsPage.group.yesterday', defaultMessage: 'Yesterday' },
  thisWeek: { id: 'notificationsPage.group.thisWeek', defaultMessage: 'Earlier this week' },
  older: { id: 'notificationsPage.group.older', defaultMessage: 'Older' },
  emptyAll: { id: 'notificationsPage.empty.all', defaultMessage: 'Nothing here yet.' },
  emptyUnread: { id: 'notificationsPage.empty.unread', defaultMessage: 'Nothing unread.' },
  emptyLead: {
    id: 'notificationsPage.empty.lead',
    defaultMessage: 'Notifications about your account and work appear here.',
  },
  checkDevices: { id: 'notificationsPage.context.checkDevices', defaultMessage: 'Check your devices' },
})

/** The page's words with values. */
export const npv = defineMessages<{
  markRead: { text: string }
  emptyCategory: { category: string }
  meta: { category: string; time: string }
  task: { subject: string; step: string }
  due: { when: string }
  mention: { author: string; excerpt: string }
  mentionAnonymous: { excerpt: string }
  meeting: { meeting: string; starts: string }
  meetingGuest: { meeting: string; starts: string }
  role: { unit: string }
  device: { browser: string; system: string }
  signIn: { device: string }
}>({
  markRead: { id: 'notificationsPage.markRead', defaultMessage: 'Mark as read: {text}' },
  emptyCategory: { id: 'notificationsPage.empty.category', defaultMessage: 'No {category} notifications.' },
  meta: { id: 'notificationsPage.meta', defaultMessage: '{category} · {time}' },
  task: { id: 'notificationsPage.context.task', defaultMessage: '{subject} · {step}' },
  due: { id: 'notificationsPage.context.due', defaultMessage: 'Due {when}' },
  mention: { id: 'notificationsPage.context.mention', defaultMessage: '{author}: “{excerpt}”' },
  mentionAnonymous: { id: 'notificationsPage.context.mentionAnonymous', defaultMessage: '“{excerpt}”' },
  meeting: { id: 'notificationsPage.context.meeting', defaultMessage: '{meeting} · {starts}' },
  meetingGuest: { id: 'notificationsPage.context.meetingGuest', defaultMessage: '{meeting} · {starts} · as a guest' },
  role: { id: 'notificationsPage.context.role', defaultMessage: 'For {unit}' },
  device: { id: 'notificationsPage.context.device', defaultMessage: '{browser} on {system}' },
  signIn: { id: 'notificationsPage.context.signIn', defaultMessage: '{device} · Check your devices' },
})

/** Notification settings' own words (redesign E06 §4.2), in the `notificationSettings` catalogue part. */
export const ns = defineMessages({
  byKind: { id: 'notificationSettings.byKind', defaultMessage: 'By kind' },
  phoneNote: {
    id: 'notificationSettings.phoneNote',
    defaultMessage: 'Your phone only says how many new items you have. What is off in memo is off there too.',
  },
  savesAsYouGo: { id: 'notificationSettings.savesAsYouGo', defaultMessage: 'Changes save as you make them.' },
  descWORKFLOW: {
    id: 'notificationSettings.desc.workflow',
    defaultMessage:
      'Tasks for you, reminders and overdue tasks, your memos being decided, returned or rejected, mentions, and committee papers, agendas, minutes and actions',
  },
  descWATCHING: {
    id: 'notificationSettings.desc.watching',
    defaultMessage: 'Steps decided, notes added and memos closed on memos you follow',
  },
  descCALENDAR: {
    id: 'notificationSettings.desc.calendar',
    defaultMessage: 'Invitations to committee meetings and changes to them; the email carries a calendar entry',
  },
  descADMINISTRATION: {
    id: 'notificationSettings.desc.administration',
    defaultMessage: 'Roles given to you, and your committee seats and terms of office',
  },
  descSECURITY: {
    id: 'notificationSettings.desc.security',
    defaultMessage: 'New sign-ins, and changes to your password and two-step sign-in',
  },
  digestHint: { id: 'notificationSettings.watch.digestHint', defaultMessage: 'One email a day' },
  immediateHint: { id: 'notificationSettings.watch.immediateHint', defaultMessage: 'An email for each update' },
  offHint: { id: 'notificationSettings.watch.offHint', defaultMessage: 'Only in memo' },
  watchShort: {
    id: 'notificationSettings.watch.short',
    defaultMessage: 'Anything that needs you always reaches you at once.',
  },
})

/** The email choices for followed memos, by the watch setting's value. */
export const EMAIL_LABEL = { DIGEST: nm.watchEmailDIGEST, IMMEDIATE: nm.watchEmailIMMEDIATE, OFF: nm.watchEmailOFF }

/** The box around those choices on Notification settings: Memos you follow's Email cell moves the focus there. */
export const WATCH_EMAIL_ID = 'watch-email'

/** Notification settings' words with values. */
export const nsv = defineMessages<{
  emailsGoTo: { email: string }
  watchEmailCell: { choice: string }
}>({
  emailsGoTo: {
    id: 'notificationSettings.emailsGoTo',
    defaultMessage: 'Emails go to {email}. Changes save as you make them.',
  },
  watchEmailCell: { id: 'notificationSettings.watchEmailCell', defaultMessage: '{choice}, set below' },
})

const kindsWithValues = defineMessages<{
  signInAlert: { device: string }
  roleGranted: { role: string }
  taskAssigned: { reference: string }
  memoReturned: { reference: string }
  memoRejected: { reference: string }
  memoApproved: { reference: string }
  taskReassigned: { reference: string }
  taskBlocked: { reference: string }
  memoWithdrawn: { reference: string }
  memoUpdate: { reference: string }
  memoCopied: { reference: string }
  memoMentioned: { reference: string }
  taskReminder: { reference: string }
  taskOverdue: { reference: string }
  editNotSaved: { name: string }
  memoWatched: { reference: string; count: number; reason: string }
  forumMembershipChanged: { committee: string }
  forumTermEnding: { committee: string; member: string }
  forumSubmissionReceived: { committee: string }
  forumSubmissionTriaged: { committee: string }
  forumSubmissionWaiting: { committee: string }
  meetingCancelled: { committee: string; date: string }
  meetingLatePaper: { committee: string; date: string }
  meetingAgreementAsked: { committee: string; date: string }
  meetingAgendaPublished: { committee: string; date: string }
  meetingAgendaChanged: { committee: string; date: string }
  meetingItemWithdrawn: { committee: string; date: string }
  meetingChairCommented: { committee: string; date: string }
  meetingDiscussionRequested: { committee: string; date: string }
  meetingAgendaDue: { committee: string; date: string }
  meetingNotHeld: { committee: string; date: string }
  meetingDeclarationRecorded: { committee: string; date: string; item: string; change: string }
  meetingDeclarationMade: { committee: string; date: string; item: string; change: string }
  meetingRulingNeeded: { committee: string; date: string; item: string }
  meetingDeclarationRuled: { committee: string; date: string; item: string; outcome: string }
  meetingDeclarationsDue: { committee: string; date: string }
  meetingInvitation: { committee: string; date: string }
  meetingUpdated: { committee: string; date: string }
  meetingUninvited: { committee: string; date: string }
  meetingOpenAgendaChanged: { committee: string; date: string }
  meetingAgreedShared: { committee: string; date: string }
  meetingHandedOver: { date: string }
  meetingCommitteeAsked: { member: string; committee: string }
  meetingCommitteeAccepted: { committee: string; date: string }
  meetingCommitteeDeclined: { committee: string; date: string }
  memoMeetingAsked: { person: string; reference: string; date: string }
  meetingMemoAnswered: { date: string }
  meetingMemoChanged: { date: string }
  meetingMemoWithdrawn: { date: string }
  meetingOpenReply: { date: string; member: string; answer: string }
  meetingRsvpRecorded: { committee: string; date: string; answer: string; how: string }
  meetingRsvpChanged: { committee: string; date: string; member: string; answer: string }
  meetingAlternateAsked: { committee: string; date: string; member: string }
  meetingAlternateReleased: { committee: string; date: string; member: string }
  meetingQuorumLost: { committee: string; date: string; present: string; needed: string }
  meetingQuorumRestored: { committee: string; date: string; present: string; needed: string }
  meetingQuorumOverridden: { committee: string; date: string; present: string; needed: string }
  meetingReplyReminder: { committee: string; date: string }
  meetingReminder: { committee: string; date: string; unanswered: string; toReview: number }
  meetingQuorumAtRisk: { committee: string; date: string }
  minutesReviewRequested: { committee: string; date: string }
  minutesReturned: { committee: string; date: string }
  minutesAgreed: { committee: string; date: string }
  minutesCirculated: { committee: string; date: string; until: string }
  minutesCommentsRequested: { committee: string; date: string; until: string }
  minutesCommentsClosing: { committee: string; date: string; until: string }
  minutesConfirmationRequested: { committee: string; date: string }
  minutesApproved: { committee: string; date: string }
  minutesCorrectionProposed: { committee: string; date: string }
  minutesCommentAdded: { committee: string; date: string; kind: string }
  minutesDraftOverdue: { committee: string; date: string }
  minutesDraftReady: { committee: string; date: string }
  minutesRecordFailed: { committee: string; date: string }
  decisionsReleaseFailed: { committee: string; date: string; count: number }
  actionAssigned: { committee: string; reference: string; date: string }
  actionSourceCorrected: { committee: string; reference: string }
  actionMemoDecided: { committee: string; reference: string; outcome: string }
  actionOwnerChanged: { committee: string; reference: string }
  actionRiskAccepted: { committee: string; reference: string }
  actionCancelled: { committee: string; reference: string }
  actionReopened: { committee: string; reference: string; date: string }
  actionDueRequested: { committee: string; reference: string; date: string }
  actionDueDecided: { committee: string; reference: string; date: string; decision: string }
  actionDueChanged: { committee: string; reference: string; date: string }
  actionDueSoon: { committee: string; reference: string; date: string }
  actionOverdue: { committee: string; reference: string; date: string; stage: string }
  actionToVerify: { committee: string; reference: string }
  actionClosed: { committee: string; reference: string }
  actionNotRunning: { committee: string; reference: string }
  actionEscalated: { committee: string; reference: string; date: string; holder: string }
  actionSentBack: { committee: string; reference: string; date: string }
  actionUpdateRequested: { committee: string; reference: string; deadline: string; when: string }
  meetingBookReady: { committee: string; date: string; revision: string }
  meetingBookNotesShared: { author: string; committee: string; date: string }
  voteCancelledByRecusal: { committee: string; date: string }
  voteResult: { committee: string; date: string }
  ballotRecordedForYou: { committee: string; date: string }
  voteToCast: { committee: string; circulation: string; deadline: string }
  voteReminder: { committee: string; circulation: string; deadline: string }
  circulationWithdrawn: { committee: string; circulation: string }
  roomOpened: { committee: string; room: string; closes: string }
  roomExtended: { room: string; closes: string }
  roomReminder: { room: string; closes: string }
  roomWithdrawn: { room: string }
  roomSignedOff: { person: string; item: string; room: string; choice: string }
  roomClosed: { room: string; approve: string; comment: string; decline: string; pending: string }
  roomPapersChanged: { committee: string; room: string; closes: string }
  signatureRequested: { committee: string; date: string; document: string; role: string }
  signatureCompleted: { committee: string; date: string; document: string }
}>({
  signInAlert: { id: 'notificationKinds.signInAlert', defaultMessage: 'New sign-in to your account from {device}' },
  roleGranted: { id: 'notificationKinds.roleGranted', defaultMessage: 'You were given the role {role}' },
  taskAssigned: {
    id: 'notificationKinds.taskAssigned',
    defaultMessage: 'Memo {reference} is waiting for your approval',
  },
  memoReturned: { id: 'notificationKinds.memoReturned', defaultMessage: 'Memo {reference} was returned to you' },
  memoRejected: { id: 'notificationKinds.memoRejected', defaultMessage: 'Memo {reference} was rejected' },
  memoApproved: { id: 'notificationKinds.memoApproved', defaultMessage: 'Memo {reference} was approved' },
  taskReassigned: {
    id: 'notificationKinds.taskReassigned',
    defaultMessage: 'The approval of memo {reference} was reassigned',
  },
  taskBlocked: { id: 'notificationKinds.taskBlocked', defaultMessage: 'Memo {reference} is waiting for reassignment' },
  memoWithdrawn: { id: 'notificationKinds.memoWithdrawn', defaultMessage: 'Memo {reference} was withdrawn' },
  memoUpdate: { id: 'notificationKinds.memoUpdate', defaultMessage: 'There is news about memo {reference}' },
  memoCopied: {
    id: 'notificationKinds.memoCopied',
    defaultMessage: 'Memo {reference} was copied to you for information',
  },
  memoMentioned: {
    id: 'notificationKinds.memoMentioned',
    defaultMessage: 'You were mentioned in a note on memo {reference}',
  },
  taskReminder: {
    id: 'notificationKinds.taskReminder',
    defaultMessage: 'Reminder: memo {reference} is waiting for your decision',
  },
  taskOverdue: { id: 'notificationKinds.taskOverdue', defaultMessage: 'Memo {reference} is overdue' },
  editNotSaved: {
    id: 'notificationKinds.editNotSaved',
    defaultMessage: 'Your changes to {name} in the browser editor could not be saved',
  },
  memoWatched: {
    id: 'notificationKinds.memoWatched',
    defaultMessage:
      '{count, plural, one {News} other {# updates}} on memo {reference}: {reason, select, INITIATED {you started it} COAUTHORED {you co-author it} ACTED {you acted on it} MENTIONED {you were mentioned on it} other {you follow it}}',
  },
  forumMembershipChanged: {
    id: 'notificationKinds.forumMembershipChanged',
    defaultMessage: 'The membership of {committee} changed',
  },
  forumTermEnding: {
    id: 'notificationKinds.forumTermEnding',
    defaultMessage: 'The term of {member} on {committee} ends soon',
  },
  forumSubmissionReceived: {
    id: 'notificationKinds.forumSubmissionReceived',
    defaultMessage: 'A paper is waiting for {committee}',
  },
  forumSubmissionTriaged: {
    id: 'notificationKinds.forumSubmissionTriaged',
    defaultMessage: 'News from {committee} on your paper',
  },
  forumSubmissionWaiting: {
    id: 'notificationKinds.forumSubmissionWaiting',
    defaultMessage: 'A paper for {committee} is still waiting for triage',
  },
  meetingCancelled: {
    id: 'notificationKinds.meetingCancelled',
    defaultMessage: 'The meeting of {committee} on {date} was cancelled',
  },
  meetingLatePaper: {
    id: 'notificationKinds.meetingLatePaper',
    defaultMessage: 'A late paper for {committee} on {date} needs your agreement',
  },
  meetingAgreementAsked: {
    id: 'notificationKinds.meetingAgreementAsked',
    defaultMessage: 'The agenda of {committee} on {date} is waiting for you to agree it',
  },
  meetingAgendaPublished: {
    id: 'notificationKinds.meetingAgendaPublished',
    defaultMessage: 'The agenda for {committee} on {date} was published',
  },
  meetingAgendaChanged: {
    id: 'notificationKinds.meetingAgendaChanged',
    defaultMessage: 'The agenda for {committee} on {date} has changed',
  },
  meetingItemWithdrawn: {
    id: 'notificationKinds.meetingItemWithdrawn',
    defaultMessage: 'A paper left the published agenda for {committee} on {date}: publish a new revision',
  },
  meetingChairCommented: {
    id: 'notificationKinds.meetingChairCommented',
    defaultMessage: 'The chair commented on the agenda for {committee} on {date}',
  },
  meetingDiscussionRequested: {
    id: 'notificationKinds.meetingDiscussionRequested',
    defaultMessage: 'A member asked to discuss a consent item of {committee} on {date}',
  },
  meetingAgendaDue: {
    id: 'notificationKinds.meetingAgendaDue',
    defaultMessage: 'Papers for {committee} on {date} were due and the agenda is not published',
  },
  meetingNotHeld: {
    id: 'notificationKinds.meetingNotHeld',
    defaultMessage: 'The meeting of {committee} on {date} is not marked as held',
  },
  meetingDeclarationRecorded: {
    id: 'notificationKinds.meetingDeclarationRecorded',
    defaultMessage:
      '{change, select, WITHDRAWN {Your declaration of interest in item {item} of {committee} on {date} was withdrawn} other {A declaration of interest in item {item} of {committee} on {date} was recorded for you}}',
  },
  meetingDeclarationMade: {
    id: 'notificationKinds.meetingDeclarationMade',
    defaultMessage:
      '{change, select, WITHDRAWN {A declaration of interest in item {item} of {committee} on {date} was withdrawn} other {An interest was declared in item {item} of {committee} on {date}}}',
  },
  meetingRulingNeeded: {
    id: 'notificationKinds.meetingRulingNeeded',
    defaultMessage: 'A declaration of interest in item {item} of {committee} on {date} needs your ruling',
  },
  meetingDeclarationRuled: {
    id: 'notificationKinds.meetingDeclarationRuled',
    defaultMessage:
      '{outcome, select, TAKE_PART {The chair ruled that you may take part in item {item} of {committee} on {date}} STAY_NO_VOTE {The chair ruled that you may stay for item {item} of {committee} on {date} but not vote} other {The chair ruled that you leave the room for item {item} of {committee} on {date}}}',
  },
  meetingDeclarationsDue: {
    id: 'notificationKinds.meetingDeclarationsDue',
    defaultMessage: 'Please declare any interests in the agenda for {committee} on {date}',
  },
  meetingInvitation: {
    id: 'notificationKinds.meetingInvitation',
    defaultMessage: 'You are invited to the meeting of {committee} on {date}: tell us whether you will attend',
  },
  meetingUpdated: {
    id: 'notificationKinds.meetingUpdated',
    defaultMessage: 'The meeting of {committee} on {date} has changed',
  },
  meetingUninvited: {
    id: 'notificationKinds.meetingUninvited',
    defaultMessage: 'You are no longer invited to the meeting of {committee} on {date}',
  },
  meetingOpenAgendaChanged: {
    id: 'notificationKinds.meetingOpenAgendaChanged',
    defaultMessage: 'The agenda for the meeting of {committee} on {date} has changed',
  },
  meetingAgreedShared: {
    id: 'notificationKinds.meetingAgreedShared',
    defaultMessage: '{committee} shared what was agreed at the meeting on {date}',
  },
  meetingHandedOver: {
    id: 'notificationKinds.meetingHandedOver',
    defaultMessage: 'You now organise the meeting on {date}: it was handed over to you',
  },
  meetingCommitteeAsked: {
    id: 'notificationKinds.meetingCommitteeAsked',
    defaultMessage: '{member} asks {committee} to hold a meeting: accept or decline it on Meetings',
  },
  meetingCommitteeAccepted: {
    id: 'notificationKinds.meetingCommitteeAccepted',
    defaultMessage: '{committee} holds your meeting of {date}: you see it when its agenda goes out',
  },
  meetingCommitteeDeclined: {
    id: 'notificationKinds.meetingCommitteeDeclined',
    defaultMessage: '{committee} declined to hold your meeting of {date}: it stays as it was',
  },
  memoMeetingAsked: {
    id: 'notificationKinds.memoMeetingAsked',
    defaultMessage: '{person} wants to discuss memo {reference} at a meeting on {date}. Shall the people there see it?',
  },
  meetingMemoAnswered: {
    id: 'notificationKinds.meetingMemoAnswered',
    defaultMessage: 'Someone answered whether people at your meeting on {date} may read a memo',
  },
  meetingMemoChanged: {
    id: 'notificationKinds.meetingMemoChanged',
    defaultMessage: 'A memo on the agenda for the meeting on {date} has changed',
  },
  meetingMemoWithdrawn: {
    id: 'notificationKinds.meetingMemoWithdrawn',
    defaultMessage: 'A memo on the agenda for your meeting on {date} was withdrawn',
  },
  meetingOpenReply: {
    id: 'notificationKinds.meetingOpenReply',
    defaultMessage:
      '{member} answered your invitation for {date}: {answer, select, IN_PERSON {Yes, in person} REMOTE {Yes, online} other {No, cannot attend}}',
  },
  meetingRsvpRecorded: {
    id: 'notificationKinds.meetingRsvpRecorded',
    defaultMessage:
      'The secretary recorded your answer for {committee} on {date}: {answer, select, IN_PERSON {Yes, in person} REMOTE {Yes, online} other {No, apologies}} ({how, select, EMAIL {by email} PHONE {by phone} IN_PERSON {in person} other {otherwise}})',
  },
  meetingRsvpChanged: {
    id: 'notificationKinds.meetingRsvpChanged',
    defaultMessage:
      '{member} answered for {committee} on {date}: {answer, select, IN_PERSON {Yes, in person} REMOTE {Yes, online} other {No, apologies}}',
  },
  meetingAlternateAsked: {
    id: 'notificationKinds.meetingAlternateAsked',
    defaultMessage: '{member} asked you to attend {committee} on {date} in their place',
  },
  meetingAlternateReleased: {
    id: 'notificationKinds.meetingAlternateReleased',
    defaultMessage: '{member} no longer needs you to attend {committee} on {date} in their place',
  },
  meetingQuorumLost: {
    id: 'notificationKinds.meetingQuorumLost',
    defaultMessage: 'The meeting of {committee} on {date} lost its quorum: {present} of {needed} present',
  },
  meetingQuorumRestored: {
    id: 'notificationKinds.meetingQuorumRestored',
    defaultMessage: 'The meeting of {committee} on {date} is quorate again: {present} of {needed} present',
  },
  meetingQuorumOverridden: {
    id: 'notificationKinds.meetingQuorumOverridden',
    defaultMessage:
      'A decision at the meeting of {committee} on {date} was recorded without a quorum ({present} of {needed} present), to be ratified at a quorate meeting',
  },
  meetingReplyReminder: {
    id: 'notificationKinds.meetingReplyReminder',
    defaultMessage: 'Replies for {committee} on {date} are due today: please tell us whether you will attend',
  },
  meetingReminder: {
    id: 'notificationKinds.meetingReminder',
    defaultMessage:
      '{committee} meets on {date}{unanswered, select, true {. Please tell us whether you will attend} other {}}{toReview, plural, =0 {} one {. You still have # item to review for declarations} other {. You still have # items to review for declarations}}',
  },
  meetingQuorumAtRisk: {
    id: 'notificationKinds.meetingQuorumAtRisk',
    defaultMessage:
      'From the replies so far, the meeting of {committee} on {date} or some of its items may not be quorate',
  },
  minutesReviewRequested: {
    id: 'notificationKinds.minutesReviewRequested',
    defaultMessage: 'The draft minutes of {committee} on {date} are ready for your review',
  },
  minutesReturned: {
    id: 'notificationKinds.minutesReturned',
    defaultMessage: 'The draft minutes of {committee} on {date} were sent back with comments',
  },
  minutesAgreed: {
    id: 'notificationKinds.minutesAgreed',
    defaultMessage:
      'The chair agreed the draft minutes of {committee} on {date}: accept their suggested changes, then circulate them',
  },
  minutesCirculated: {
    id: 'notificationKinds.minutesCirculated',
    defaultMessage: 'The draft minutes of {committee} on {date} are circulated: please send any comments by {until}',
  },
  minutesCommentsRequested: {
    id: 'notificationKinds.minutesCommentsRequested',
    defaultMessage: 'Your comments on the draft minutes of {committee} on {date} are asked for, by {until}',
  },
  minutesCommentsClosing: {
    id: 'notificationKinds.minutesCommentsClosing',
    defaultMessage: 'Comments on the draft minutes of {committee} on {date} close today, {until}',
  },
  minutesConfirmationRequested: {
    id: 'notificationKinds.minutesConfirmationRequested',
    defaultMessage: 'The minutes of {committee} on {date} are ready for your approval',
  },
  minutesApproved: {
    id: 'notificationKinds.minutesApproved',
    defaultMessage: 'The minutes of {committee} on {date} have been approved',
  },
  minutesCorrectionProposed: {
    id: 'notificationKinds.minutesCorrectionProposed',
    defaultMessage: 'A correction to the approved minutes of {committee} on {date} awaits your approval',
  },
  minutesCommentAdded: {
    id: 'notificationKinds.minutesCommentAdded',
    defaultMessage:
      '{kind, select, NO_COMMENTS {A reader has no comments on the draft minutes of {committee} on {date}} other {A correction to the draft minutes of {committee} on {date} was suggested}}',
  },
  minutesDraftOverdue: {
    id: 'notificationKinds.minutesDraftOverdue',
    defaultMessage: 'The minutes of {committee} on {date} are not circulated yet',
  },
  minutesDraftReady: {
    id: 'notificationKinds.minutesDraftReady',
    defaultMessage: 'The draft minutes of {committee} on {date} are ready',
  },
  minutesRecordFailed: {
    id: 'notificationKinds.minutesRecordFailed',
    defaultMessage:
      'The record of the approved minutes of {committee} on {date} could not be made: open the minutes to make it again',
  },
  decisionsReleaseFailed: {
    id: 'notificationKinds.decisionsReleaseFailed',
    defaultMessage:
      '{count, plural, one {A decision of {committee} on {date} was not sent to its memo} other {# decisions of {committee} on {date} were not sent to their memos}}: open the meeting to try again',
  },
  actionAssigned: {
    id: 'notificationKinds.actionAssigned',
    defaultMessage: '{committee} has given you an action, due {date} ({reference})',
  },
  actionSourceCorrected: {
    id: 'notificationKinds.actionSourceCorrected',
    defaultMessage: 'The decision that action {reference} of {committee} came from was corrected',
  },
  actionMemoDecided: {
    id: 'notificationKinds.actionMemoDecided',
    defaultMessage:
      '{outcome, select, APPROVED {The follow-up memo of action {reference} ({committee}) was approved. You can now mark the action as done.} REJECTED {The follow-up memo of action {reference} ({committee}) was rejected} WITHDRAWN {The follow-up memo of action {reference} ({committee}) was withdrawn} other {The follow-up memo of action {reference} ({committee}) was stopped}}',
  },
  actionOwnerChanged: {
    id: 'notificationKinds.actionOwnerChanged',
    defaultMessage: 'The owner of action {reference} of {committee} changed',
  },
  actionRiskAccepted: {
    id: 'notificationKinds.actionRiskAccepted',
    defaultMessage: 'Action {reference} of {committee} was cancelled with the risk accepted on your behalf',
  },
  actionCancelled: {
    id: 'notificationKinds.actionCancelled',
    defaultMessage: 'Action {reference} of {committee} was cancelled',
  },
  actionReopened: {
    id: 'notificationKinds.actionReopened',
    defaultMessage: 'Action {reference} of {committee} was reopened, due {date}',
  },
  actionDueRequested: {
    id: 'notificationKinds.actionDueRequested',
    defaultMessage: 'The owner of action {reference} of {committee} asks for a new date: {date}',
  },
  actionDueDecided: {
    id: 'notificationKinds.actionDueDecided',
    defaultMessage:
      'Your request to move action {reference} of {committee} to {date} was {decision, select, AGREED {agreed} other {declined}}',
  },
  actionDueChanged: {
    id: 'notificationKinds.actionDueChanged',
    defaultMessage: 'Action {reference} of {committee} is now due {date}',
  },
  actionDueSoon: {
    id: 'notificationKinds.actionDueSoon',
    defaultMessage: 'Action {reference} of {committee} is due soon, on {date}',
  },
  actionOverdue: {
    id: 'notificationKinds.actionOverdue',
    defaultMessage:
      'Action {reference} of {committee}, due {date}, {stage, select, ESCALATED {is overdue and was escalated} REMINDER {is still overdue} other {is overdue}}',
  },
  actionToVerify: {
    id: 'notificationKinds.actionToVerify',
    defaultMessage: 'Action {reference} of {committee} was marked as done: please verify it',
  },
  actionClosed: {
    id: 'notificationKinds.actionClosed',
    defaultMessage: 'Action {reference} of {committee} was verified and closed',
  },
  actionNotRunning: {
    id: 'notificationKinds.actionNotRunning',
    defaultMessage: 'Action {reference} of {committee} has no running workflow: check it',
  },
  actionEscalated: {
    id: 'notificationKinds.actionEscalated',
    defaultMessage: 'Action {reference} of {committee}, held by {holder}, is overdue since {date}',
  },
  actionUpdateRequested: {
    id: 'notificationKinds.actionUpdateRequested',
    defaultMessage:
      "Please post an update on action {reference} of {committee} {when, select, DEADLINE {before {deadline}, when the committee's papers are published} other {before the committee's next papers}}",
  },
  actionSentBack: {
    id: 'notificationKinds.actionSentBack',
    defaultMessage: 'Action {reference} of {committee}, due {date}, was sent back to you',
  },
  meetingBookReady: {
    id: 'notificationKinds.meetingBookReady',
    defaultMessage: 'Your board book for {committee} on {date} is ready, revision {revision}, marked with your name',
  },
  meetingBookNotesShared: {
    id: 'notificationKinds.meetingBookNotesShared',
    defaultMessage: '{author} shared notes with you on the board book for {committee} on {date}',
  },
  voteCancelledByRecusal: {
    id: 'notificationKinds.voteCancelledByRecusal',
    defaultMessage:
      'A vote at the meeting of {committee} on {date} was cancelled: someone who had voted declared an interest. Open the vote again',
  },
  voteResult: {
    id: 'notificationKinds.voteResult',
    defaultMessage: 'A vote at the meeting of {committee} on {date} has closed. See the result',
  },
  ballotRecordedForYou: {
    id: 'notificationKinds.ballotRecordedForYou',
    defaultMessage:
      'The secretary recorded your vote at the meeting of {committee} on {date}. If you did not give it, tell the secretary at once',
  },
  voteToCast: {
    id: 'notificationKinds.voteToCast',
    defaultMessage: '{committee} asks for your vote on circulation {circulation} by {deadline}',
  },
  voteReminder: {
    id: 'notificationKinds.voteReminder',
    defaultMessage: 'Reminder: your vote on circulation {circulation} of {committee} closes at {deadline}',
  },
  circulationWithdrawn: {
    id: 'notificationKinds.circulationWithdrawn',
    defaultMessage: 'Circulation {circulation} of {committee} was withdrawn: no vote on it is needed',
  },
  roomOpened: {
    id: 'notificationKinds.roomOpened',
    defaultMessage: '{committee} opened review room {room}. It closes {closes}.',
  },
  roomExtended: { id: 'notificationKinds.roomExtended', defaultMessage: '{room} now closes {closes}.' },
  roomReminder: {
    id: 'notificationKinds.roomReminder',
    defaultMessage: 'Reminder: you have a matter to sign off on in {room}, which closes {closes}.',
  },
  roomWithdrawn: {
    id: 'notificationKinds.roomWithdrawn',
    defaultMessage: 'The secretary withdrew review room {room}.',
  },
  roomSignedOff: {
    id: 'notificationKinds.roomSignedOff',
    defaultMessage:
      '{person} signed off on matter {item} of {room}: {choice, select, APPROVE {Approved} COMMENT {Commented} DECLINE {Declined} other {Signed off}}.',
  },
  roomClosed: {
    id: 'notificationKinds.roomClosed',
    defaultMessage: '{room} closed: {approve} approved, {comment} commented, {decline} declined, {pending} pending.',
  },
  roomPapersChanged: {
    id: 'notificationKinds.roomPapersChanged',
    defaultMessage:
      'The papers of review room {room} of {committee} changed, and your copy now has them. The room closes {closes}.',
  },
  signatureRequested: {
    id: 'notificationKinds.signatureRequested',
    defaultMessage:
      '{document, select, RESOLUTION_EXTRACT {A certified extract} other {The minutes record}} of {committee} on {date} is ready for your signature{role, select, CHAIR { as chair} SECRETARY { as secretary} ISSUER { as its issuer} other {}}',
  },
  signatureCompleted: {
    id: 'notificationKinds.signatureCompleted',
    defaultMessage:
      '{document, select, RESOLUTION_EXTRACT {A certified extract} other {The minutes record}} of {committee} on {date} is signed by everyone',
  },
})

const kinds = defineMessages({
  signInAlertUnknown: { id: 'notificationKinds.signInAlertUnknown', defaultMessage: 'New sign-in to your account' },
  passwordChanged: { id: 'notificationKinds.passwordChanged', defaultMessage: 'Your password was changed' },
  mfaReset: { id: 'notificationKinds.mfaReset', defaultMessage: 'An administrator reset your two-step sign-in' },
  unknown: { id: 'notificationKinds.unknown', defaultMessage: 'Something changed in your account' },
})

/** The values of the meeting kinds: the committee and the meeting's date (never an item's title, ADR-0030). */
function meetingValues(params: Record<string, string>): { committee: string; date: string } {
  return { committee: params.committee ?? '', date: params.date ?? '' }
}

/** The values of the circulation kinds: the committee, the circulation's number and its deadline (never an item, ADR-0076). */
function circulationValues(params: Record<string, string>): {
  committee: string
  circulation: string
  deadline: string
} {
  return { committee: params.committee ?? '', circulation: params.circulation ?? '', deadline: params.deadline ?? '' }
}

/**
 * The values of a review room's kinds (Phase 5 E09, board R5): the committee, the room's number and when it closes,
 * "Thu 26 Nov, 17:00 GMT+6" on the room's clock (`closes` ends with its zone) and saying so (review S14: the same
 * deadline never reads two ways); never its title, a choice's comment or a reason.
 */
function roomValues(
  intl: IntlShape,
  params: Record<string, string>,
): { committee: string; room: string; closes: string } {
  const zone = (params.closes ?? '').split(' ').at(-1) ?? ''
  let closes = ''
  if (params.closesAt) {
    const options = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } as const
    try {
      closes = intl.formatDate(params.closesAt, zone ? { ...options, timeZone: zone, timeZoneName: 'short' } : options)
    } catch {
      closes = intl.formatDate(params.closesAt, options)
    }
  }
  return { committee: params.committee ?? '', room: params.room ?? '', closes }
}

/** The values of the action kinds: the committee and the reference (never the action's title or text, design E07 §2.3). */
function actionValues(params: Record<string, string>): { committee: string; reference: string } {
  return { committee: params.committee ?? '', reference: params.reference ?? '' }
}

/** The values of the declaration kinds: the meeting and the item's number (never its title or the nature, ADR-0062). */
function declarationValues(params: Record<string, string>): {
  committee: string
  date: string
  item: string
  change: string
  outcome: string
} {
  return {
    ...meetingValues(params),
    item: params.item ?? '',
    change: params.change ?? '',
    outcome: params.outcome ?? '',
  }
}

/**
 * A device as people say it, "Chrome on Windows" (or only the browser or the system), from the user agent the server
 * stored with a sign-in; undefined when neither is known.
 */
export function deviceName(intl: IntlShape, userAgent: string | undefined): string | undefined {
  const { browser, os } = deviceLabel(userAgent)
  return browser && os ? intl.formatMessage(npv.device, { browser, system: os }) : (browser ?? os)
}

/**
 * The server's days as every page writes them, "28 Dec 2026" (feature updates, item 22): "2026-12-28", and a deadline's
 * "2026-12-28 14:00 Asia/Dhaka", whose clock time stays the committee's own.
 */
function withDays(intl: IntlShape, params: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => {
      const [day = '', ...rest] = value.split(' ')
      if (!isIsoDay(day)) return [key, value]
      return [key, [formatIsoDay(intl.locale, day), ...(rest.length ? [rest.join(' ')] : [])].join(', ')]
    }),
  )
}

/** The text of a notification of [kind] (ADR-0030); unknown kinds (a newer server) fall back to a generic text. */
export function notificationText(intl: IntlShape, kind: string, given: Record<string, string>): string {
  const params = withDays(intl, given)
  const reference = { reference: params.reference ?? '' }
  switch (kind) {
    case 'SIGN_IN_ALERT': {
      // The server keeps the whole user agent; the reader sees "Chrome on Windows", as on the second line (E10 T2).
      const device = deviceName(intl, params.device)
      return device
        ? intl.formatMessage(kindsWithValues.signInAlert, { device })
        : intl.formatMessage(kinds.signInAlertUnknown)
    }
    case 'ROLE_GRANTED':
      return intl.formatMessage(kindsWithValues.roleGranted, { role: params.role ?? '' })
    case 'TASK_ASSIGNED':
      return intl.formatMessage(kindsWithValues.taskAssigned, reference)
    case 'MEMO_RETURNED':
      return intl.formatMessage(kindsWithValues.memoReturned, reference)
    case 'MEMO_REJECTED':
      return intl.formatMessage(kindsWithValues.memoRejected, reference)
    case 'MEMO_APPROVED':
      return intl.formatMessage(kindsWithValues.memoApproved, reference)
    case 'TASK_REASSIGNED':
      return intl.formatMessage(kindsWithValues.taskReassigned, reference)
    case 'TASK_BLOCKED':
      return intl.formatMessage(kindsWithValues.taskBlocked, reference)
    case 'MEMO_WITHDRAWN':
      return intl.formatMessage(kindsWithValues.memoWithdrawn, reference)
    case 'MEMO_UPDATE':
      return intl.formatMessage(kindsWithValues.memoUpdate, reference)
    case 'MEMO_COPIED':
      return intl.formatMessage(kindsWithValues.memoCopied, reference)
    case 'MEMO_MENTIONED':
      return intl.formatMessage(kindsWithValues.memoMentioned, reference)
    case 'TASK_REMINDER':
      return intl.formatMessage(kindsWithValues.taskReminder, reference)
    case 'TASK_OVERDUE':
      return intl.formatMessage(kindsWithValues.taskOverdue, reference)
    case 'EDIT_NOT_SAVED':
      return intl.formatMessage(kindsWithValues.editNotSaved, { name: params.name ?? '' })
    case 'MEMO_WATCHED':
      return intl.formatMessage(kindsWithValues.memoWatched, {
        reference: params.reference ?? '',
        count: Number(params.count ?? '1'),
        reason: params.reason ?? 'MANUAL',
      })
    case 'FORUM_MEMBERSHIP_CHANGED':
      return intl.formatMessage(kindsWithValues.forumMembershipChanged, { committee: params.committee ?? '' })
    case 'FORUM_TERM_ENDING':
      return intl.formatMessage(kindsWithValues.forumTermEnding, {
        committee: params.committee ?? '',
        member: params.member ?? '',
      })
    case 'FORUM_SUBMISSION_RECEIVED':
      return intl.formatMessage(kindsWithValues.forumSubmissionReceived, { committee: params.committee ?? '' })
    case 'FORUM_SUBMISSION_TRIAGED':
      return intl.formatMessage(kindsWithValues.forumSubmissionTriaged, { committee: params.committee ?? '' })
    case 'FORUM_SUBMISSION_WAITING':
      return intl.formatMessage(kindsWithValues.forumSubmissionWaiting, { committee: params.committee ?? '' })
    case 'MEETING_CANCELLED':
      return intl.formatMessage(kindsWithValues.meetingCancelled, {
        committee: params.committee ?? '',
        date: params.date ?? '',
      })
    case 'MEETING_LATE_PAPER':
      return intl.formatMessage(kindsWithValues.meetingLatePaper, meetingValues(params))
    case 'MEETING_AGREEMENT_ASKED':
      return intl.formatMessage(kindsWithValues.meetingAgreementAsked, meetingValues(params))
    case 'MEETING_AGENDA_PUBLISHED':
      return intl.formatMessage(kindsWithValues.meetingAgendaPublished, meetingValues(params))
    case 'MEETING_AGENDA_CHANGED':
      return intl.formatMessage(kindsWithValues.meetingAgendaChanged, meetingValues(params))
    case 'MEETING_ITEM_WITHDRAWN':
      return intl.formatMessage(kindsWithValues.meetingItemWithdrawn, meetingValues(params))
    case 'MEETING_CHAIR_COMMENTED':
      return intl.formatMessage(kindsWithValues.meetingChairCommented, meetingValues(params))
    case 'MEETING_DISCUSSION_REQUESTED':
      return intl.formatMessage(kindsWithValues.meetingDiscussionRequested, meetingValues(params))
    case 'MEETING_AGENDA_DUE':
      return intl.formatMessage(kindsWithValues.meetingAgendaDue, meetingValues(params))
    case 'MEETING_NOT_HELD':
      return intl.formatMessage(kindsWithValues.meetingNotHeld, meetingValues(params))
    case 'MEETING_DECLARATION_RECORDED':
      return intl.formatMessage(kindsWithValues.meetingDeclarationRecorded, declarationValues(params))
    case 'MEETING_DECLARATION_MADE':
      return intl.formatMessage(kindsWithValues.meetingDeclarationMade, declarationValues(params))
    case 'MEETING_RULING_NEEDED':
      return intl.formatMessage(kindsWithValues.meetingRulingNeeded, declarationValues(params))
    case 'MEETING_DECLARATION_RULED':
      return intl.formatMessage(kindsWithValues.meetingDeclarationRuled, declarationValues(params))
    case 'MEETING_DECLARATIONS_DUE':
      return intl.formatMessage(kindsWithValues.meetingDeclarationsDue, meetingValues(params))
    case 'MEETING_INVITATION':
      return intl.formatMessage(kindsWithValues.meetingInvitation, meetingValues(params))
    case 'MEETING_UPDATED':
      return intl.formatMessage(kindsWithValues.meetingUpdated, meetingValues(params))
    case 'MEETING_UNINVITED':
      return intl.formatMessage(kindsWithValues.meetingUninvited, meetingValues(params))
    case 'MEETING_OPEN_AGENDA_CHANGED':
      return intl.formatMessage(kindsWithValues.meetingOpenAgendaChanged, meetingValues(params))
    case 'MEETING_AGREED_SHARED':
      return intl.formatMessage(kindsWithValues.meetingAgreedShared, meetingValues(params))
    case 'MEETING_HANDED_OVER':
      return intl.formatMessage(kindsWithValues.meetingHandedOver, { date: params.date ?? '' })
    case 'MEETING_COMMITTEE_ASKED':
      return intl.formatMessage(kindsWithValues.meetingCommitteeAsked, {
        member: params.member ?? '',
        committee: params.committee ?? '',
      })
    case 'MEETING_COMMITTEE_ACCEPTED':
      return intl.formatMessage(kindsWithValues.meetingCommitteeAccepted, meetingValues(params))
    case 'MEETING_COMMITTEE_DECLINED':
      return intl.formatMessage(kindsWithValues.meetingCommitteeDeclined, meetingValues(params))
    case 'MEMO_MEETING_ASKED':
      return intl.formatMessage(kindsWithValues.memoMeetingAsked, {
        person: params.committee ?? '',
        reference: params.reference ?? '',
        date: params.date ?? '',
      })
    case 'MEETING_MEMO_ANSWERED':
      return intl.formatMessage(kindsWithValues.meetingMemoAnswered, { date: params.date ?? '' })
    case 'MEETING_MEMO_CHANGED':
      return intl.formatMessage(kindsWithValues.meetingMemoChanged, { date: params.date ?? '' })
    case 'MEETING_MEMO_WITHDRAWN':
      return intl.formatMessage(kindsWithValues.meetingMemoWithdrawn, { date: params.date ?? '' })
    case 'MEETING_OPEN_REPLY':
      return intl.formatMessage(kindsWithValues.meetingOpenReply, {
        date: params.date ?? '',
        member: params.member ?? '',
        answer: params.answer ?? '',
      })
    case 'MEETING_RSVP_RECORDED':
      return intl.formatMessage(kindsWithValues.meetingRsvpRecorded, {
        ...meetingValues(params),
        answer: params.answer ?? '',
        how: params.how ?? '',
      })
    case 'MEETING_RSVP_CHANGED':
      return intl.formatMessage(kindsWithValues.meetingRsvpChanged, {
        ...meetingValues(params),
        member: params.member ?? '',
        answer: params.answer ?? '',
      })
    case 'MEETING_ALTERNATE_ASKED':
      return intl.formatMessage(kindsWithValues.meetingAlternateAsked, {
        ...meetingValues(params),
        member: params.member ?? '',
      })
    case 'MEETING_ALTERNATE_RELEASED':
      return intl.formatMessage(kindsWithValues.meetingAlternateReleased, {
        ...meetingValues(params),
        member: params.member ?? '',
      })
    case 'MEETING_QUORUM_LOST':
    case 'MEETING_QUORUM_RESTORED':
      return intl.formatMessage(
        kind === 'MEETING_QUORUM_LOST' ? kindsWithValues.meetingQuorumLost : kindsWithValues.meetingQuorumRestored,
        { ...meetingValues(params), present: params.present ?? '', needed: params.needed ?? '' },
      )
    case 'MEETING_QUORUM_OVERRIDDEN':
      return intl.formatMessage(kindsWithValues.meetingQuorumOverridden, {
        ...meetingValues(params),
        present: params.present ?? '',
        needed: params.needed ?? '',
      })
    case 'MEETING_REPLY_REMINDER':
      return intl.formatMessage(kindsWithValues.meetingReplyReminder, meetingValues(params))
    case 'MEETING_REMINDER':
      return intl.formatMessage(kindsWithValues.meetingReminder, {
        ...meetingValues(params),
        unanswered: params.unanswered === 'true' ? 'true' : 'false',
        toReview: Number(params.toReview ?? '0') || 0,
      })
    case 'MEETING_QUORUM_AT_RISK':
      return intl.formatMessage(kindsWithValues.meetingQuorumAtRisk, meetingValues(params))
    case 'MINUTES_REVIEW_REQUESTED':
      return intl.formatMessage(kindsWithValues.minutesReviewRequested, meetingValues(params))
    case 'MINUTES_RETURNED':
      return intl.formatMessage(kindsWithValues.minutesReturned, meetingValues(params))
    case 'MINUTES_AGREED':
      return intl.formatMessage(kindsWithValues.minutesAgreed, meetingValues(params))
    case 'MINUTES_CIRCULATED':
      return intl.formatMessage(kindsWithValues.minutesCirculated, {
        ...meetingValues(params),
        until: params.until ?? '',
      })
    case 'MINUTES_COMMENTS_REQUESTED':
      return intl.formatMessage(kindsWithValues.minutesCommentsRequested, {
        ...meetingValues(params),
        until: params.until ?? '',
      })
    case 'MINUTES_COMMENTS_CLOSING':
      return intl.formatMessage(kindsWithValues.minutesCommentsClosing, {
        ...meetingValues(params),
        until: params.until ?? '',
      })
    case 'MINUTES_CONFIRMATION_REQUESTED':
      return intl.formatMessage(kindsWithValues.minutesConfirmationRequested, meetingValues(params))
    case 'MINUTES_APPROVED':
      return intl.formatMessage(kindsWithValues.minutesApproved, meetingValues(params))
    case 'MINUTES_CORRECTION_PROPOSED':
      return intl.formatMessage(kindsWithValues.minutesCorrectionProposed, meetingValues(params))
    case 'MINUTES_COMMENT_ADDED':
      return intl.formatMessage(kindsWithValues.minutesCommentAdded, {
        ...meetingValues(params),
        kind: params.kind ?? '',
      })
    case 'MINUTES_DRAFT_OVERDUE':
      return intl.formatMessage(kindsWithValues.minutesDraftOverdue, meetingValues(params))
    case 'MINUTES_DRAFT_READY':
      return intl.formatMessage(kindsWithValues.minutesDraftReady, meetingValues(params))
    case 'MINUTES_RECORD_FAILED':
      return intl.formatMessage(kindsWithValues.minutesRecordFailed, meetingValues(params))
    case 'DECISIONS_RELEASE_FAILED':
      return intl.formatMessage(kindsWithValues.decisionsReleaseFailed, {
        ...meetingValues(params),
        count: Number(params.count ?? '1') || 1,
      })
    case 'ACTION_ASSIGNED':
      return intl.formatMessage(kindsWithValues.actionAssigned, {
        committee: params.committee ?? '',
        reference: params.reference ?? '',
        date: params.date ?? '',
      })
    case 'ACTION_SOURCE_CORRECTED':
      return intl.formatMessage(kindsWithValues.actionSourceCorrected, {
        committee: params.committee ?? '',
        reference: params.reference ?? '',
      })
    case 'ACTION_MEMO_DECIDED':
      return intl.formatMessage(kindsWithValues.actionMemoDecided, {
        committee: params.committee ?? '',
        reference: params.reference ?? '',
        outcome: params.outcome ?? 'other',
      })
    case 'ACTION_OWNER_CHANGED':
      return intl.formatMessage(kindsWithValues.actionOwnerChanged, actionValues(params))
    case 'ACTION_RISK_ACCEPTED':
      return intl.formatMessage(kindsWithValues.actionRiskAccepted, actionValues(params))
    case 'ACTION_CANCELLED':
      return intl.formatMessage(kindsWithValues.actionCancelled, actionValues(params))
    case 'ACTION_REOPENED':
      return intl.formatMessage(kindsWithValues.actionReopened, { ...actionValues(params), date: params.date ?? '' })
    case 'ACTION_DUE_REQUESTED':
      return intl.formatMessage(kindsWithValues.actionDueRequested, {
        ...actionValues(params),
        date: params.date ?? '',
      })
    case 'ACTION_DUE_DECIDED':
      return intl.formatMessage(kindsWithValues.actionDueDecided, {
        ...actionValues(params),
        date: params.date ?? '',
        decision: params.decision ?? '',
      })
    case 'ACTION_DUE_CHANGED':
      return intl.formatMessage(kindsWithValues.actionDueChanged, { ...actionValues(params), date: params.date ?? '' })
    case 'ACTION_DUE_SOON':
      return intl.formatMessage(kindsWithValues.actionDueSoon, { ...actionValues(params), date: params.date ?? '' })
    case 'ACTION_OVERDUE':
      return intl.formatMessage(kindsWithValues.actionOverdue, {
        ...actionValues(params),
        date: params.date ?? '',
        stage: params.stage ?? '',
      })
    case 'ACTION_TO_VERIFY':
      return intl.formatMessage(kindsWithValues.actionToVerify, actionValues(params))
    case 'ACTION_CLOSED':
      return intl.formatMessage(kindsWithValues.actionClosed, actionValues(params))
    case 'ACTION_NOT_RUNNING':
      return intl.formatMessage(kindsWithValues.actionNotRunning, actionValues(params))
    case 'ACTION_ESCALATED':
      return intl.formatMessage(kindsWithValues.actionEscalated, {
        ...actionValues(params),
        date: params.date ?? '',
        holder: params.holder ?? '',
      })
    case 'ACTION_SENT_BACK':
      return intl.formatMessage(kindsWithValues.actionSentBack, { ...actionValues(params), date: params.date ?? '' })
    case 'ACTION_UPDATE_REQUESTED':
      return intl.formatMessage(kindsWithValues.actionUpdateRequested, {
        ...actionValues(params),
        deadline: params.deadline ?? '',
        when: params.when ?? '',
      })
    case 'MEETING_BOOK_NOTES_SHARED':
      return intl.formatMessage(kindsWithValues.meetingBookNotesShared, {
        ...meetingValues(params),
        author: params.author ?? '',
      })
    case 'MEETING_BOOK_READY':
      return intl.formatMessage(kindsWithValues.meetingBookReady, {
        ...meetingValues(params),
        revision: params.revision ?? '',
      })
    case 'VOTE_CANCELLED_BY_RECUSAL':
      return intl.formatMessage(kindsWithValues.voteCancelledByRecusal, meetingValues(params))
    case 'VOTE_RESULT':
      return intl.formatMessage(kindsWithValues.voteResult, meetingValues(params))
    case 'BALLOT_RECORDED_FOR_YOU':
      return intl.formatMessage(kindsWithValues.ballotRecordedForYou, meetingValues(params))
    case 'VOTE_TO_CAST':
      return intl.formatMessage(kindsWithValues.voteToCast, circulationValues(params))
    case 'VOTE_REMINDER':
      return intl.formatMessage(kindsWithValues.voteReminder, circulationValues(params))
    case 'CIRCULATION_WITHDRAWN':
      return intl.formatMessage(kindsWithValues.circulationWithdrawn, circulationValues(params))
    case 'MEETING_ROOM_OPENED':
      return intl.formatMessage(kindsWithValues.roomOpened, roomValues(intl, params))
    case 'MEETING_ROOM_EXTENDED':
      return intl.formatMessage(kindsWithValues.roomExtended, roomValues(intl, params))
    case 'MEETING_ROOM_REMINDER':
      return intl.formatMessage(kindsWithValues.roomReminder, roomValues(intl, params))
    case 'MEETING_ROOM_WITHDRAWN':
      return intl.formatMessage(kindsWithValues.roomWithdrawn, roomValues(intl, params))
    case 'MEETING_ROOM_SIGNED_OFF':
      return intl.formatMessage(kindsWithValues.roomSignedOff, {
        ...roomValues(intl, params),
        person: params.person ?? '',
        item: params.item ?? '',
        choice: params.choice ?? '',
      })
    case 'MEETING_ROOM_CLOSED':
      return intl.formatMessage(kindsWithValues.roomClosed, {
        ...roomValues(intl, params),
        approve: params.approve ?? '0',
        comment: params.comment ?? '0',
        decline: params.decline ?? '0',
        pending: params.pending ?? '0',
      })
    case 'MEETING_ROOM_PAPERS_CHANGED':
      return intl.formatMessage(kindsWithValues.roomPapersChanged, roomValues(intl, params))
    case 'SIGNATURE_REQUESTED':
      return intl.formatMessage(kindsWithValues.signatureRequested, {
        ...meetingValues(params),
        document: params.document ?? '',
        role: params.role ?? '',
      })
    case 'SIGNATURE_COMPLETED':
      return intl.formatMessage(kindsWithValues.signatureCompleted, {
        ...meetingValues(params),
        document: params.document ?? '',
      })
    case 'PASSWORD_CHANGED':
      return intl.formatMessage(kinds.passwordChanged)
    case 'MFA_RESET':
      return intl.formatMessage(kinds.mfaReset)
    default:
      return intl.formatMessage(kinds.unknown)
  }
}

const categoryMessages: Record<string, MessageDescriptor | undefined> = {
  SECURITY: nm.categorySECURITY,
  ADMINISTRATION: nm.categoryADMINISTRATION,
  WORKFLOW: nm.categoryWORKFLOW,
  WATCHING: nm.categoryWATCHING,
  CALENDAR: nm.categoryCALENDAR,
}

export function categoryLabel(intl: IntlShape, category: string): string {
  const message = categoryMessages[category]
  return message ? intl.formatMessage(message) : category
}

const mailTemplates = defineMessages({
  INVITATION: { id: 'mail.template.invitation', defaultMessage: 'Invitation' },
  PASSWORD_RESET: { id: 'mail.template.passwordReset', defaultMessage: 'Password reset' },
  PASSWORD_CHANGED: { id: 'mail.template.passwordChanged', defaultMessage: 'Password changed' },
  EMAIL_CHANGE_CONFIRM: { id: 'mail.template.emailChangeConfirm', defaultMessage: 'Confirm a new email address' },
  EMAIL_CHANGE_REQUESTED: { id: 'mail.template.emailChangeRequested', defaultMessage: 'Email address about to change' },
  EMAIL_CHANGED: { id: 'mail.template.emailChanged', defaultMessage: 'Email address changed' },
  MFA_RESET: { id: 'mail.template.mfaReset', defaultMessage: 'Two-step sign-in reset' },
  SIGN_IN_ALERT: { id: 'mail.template.signInAlert', defaultMessage: 'New sign-in' },
  ROLE_GRANTED: { id: 'mail.template.roleGranted', defaultMessage: 'Role granted' },
  TEST: { id: 'mail.template.test', defaultMessage: 'Test email' },
  TASK_ASSIGNED: { id: 'mail.template.taskAssigned', defaultMessage: 'Memo waiting for approval' },
  MEMO_RETURNED: { id: 'mail.template.memoReturned', defaultMessage: 'Memo returned' },
  MEMO_REJECTED: { id: 'mail.template.memoRejected', defaultMessage: 'Memo rejected' },
  MEMO_APPROVED: { id: 'mail.template.memoApproved', defaultMessage: 'Memo approved' },
  TASK_REASSIGNED: { id: 'mail.template.taskReassigned', defaultMessage: 'Memo task reassigned' },
  TASK_BLOCKED: { id: 'mail.template.taskBlocked', defaultMessage: 'Memo waiting for reassignment' },
  MEMO_WITHDRAWN: { id: 'mail.template.memoWithdrawn', defaultMessage: 'Memo withdrawn' },
  MEMO_UPDATE: { id: 'mail.template.memoUpdate', defaultMessage: 'News about a memo' },
  MEMO_COPIED: { id: 'mail.template.memoCopied', defaultMessage: 'A memo copied to you' },
  MEMO_MENTIONED: { id: 'mail.template.memoMentioned', defaultMessage: 'You were mentioned on a memo' },
  TASK_REMINDER: { id: 'mail.template.taskReminder', defaultMessage: 'Reminder about a memo' },
  TASK_OVERDUE: { id: 'mail.template.taskOverdue', defaultMessage: 'Memo overdue' },
  WATCH_UPDATE: { id: 'mail.template.watchUpdate', defaultMessage: 'News on a memo you follow' },
  WATCH_DIGEST: { id: 'mail.template.watchDigest', defaultMessage: 'Daily summary of followed memos' },
  FORUM_MEMBERSHIP_CHANGED: {
    id: 'mail.template.forumMembershipChanged',
    defaultMessage: 'Committee membership changed',
  },
  FORUM_TERM_ENDING: { id: 'mail.template.forumTermEnding', defaultMessage: 'Term of office ending' },
  FORUM_SUBMISSION_RECEIVED: {
    id: 'mail.template.forumSubmissionReceived',
    defaultMessage: 'Paper sent to a committee',
  },
  FORUM_SUBMISSION_TRIAGED: { id: 'mail.template.forumSubmissionTriaged', defaultMessage: 'Committee news on a paper' },
  FORUM_SUBMISSION_WAITING: { id: 'mail.template.forumSubmissionWaiting', defaultMessage: 'Paper waiting for triage' },
  MEETING_CANCELLED: { id: 'mail.template.meetingCancelled', defaultMessage: 'Meeting cancelled' },
  MEETING_LATE_PAPER: { id: 'mail.template.meetingLatePaper', defaultMessage: 'Late paper for the chair' },
  MEETING_AGREEMENT_ASKED: {
    id: 'mail.template.meetingAgreementAsked',
    defaultMessage: 'Agenda for the chair to agree',
  },
  MEETING_AGENDA_PUBLISHED: { id: 'mail.template.meetingAgendaPublished', defaultMessage: 'Meeting agenda published' },
  MEETING_AGENDA_CHANGED: { id: 'mail.template.meetingAgendaChanged', defaultMessage: 'Meeting agenda changed' },
  MEETING_ITEM_WITHDRAWN: { id: 'mail.template.meetingItemWithdrawn', defaultMessage: 'Item left a published agenda' },
  MEETING_DISCUSSION_REQUESTED: {
    id: 'mail.template.meetingDiscussionRequested',
    defaultMessage: 'Consent item to discuss',
  },
  MEETING_AGENDA_DUE: { id: 'mail.template.meetingAgendaDue', defaultMessage: 'Agenda not published by the deadline' },
  MEETING_NOT_HELD: { id: 'mail.template.meetingNotHeld', defaultMessage: 'Meeting not marked as held' },
  MEETING_DECLARATION_RECORDED: {
    id: 'mail.template.meetingDeclarationRecorded',
    defaultMessage: 'Declaration of interest recorded for you',
  },
  MEETING_DECLARATION_MADE: {
    id: 'mail.template.meetingDeclarationMade',
    defaultMessage: 'Declaration of interest made',
  },
  MEETING_RULING_NEEDED: { id: 'mail.template.meetingRulingNeeded', defaultMessage: 'Ruling on a declaration needed' },
  MEETING_DECLARATION_RULED: {
    id: 'mail.template.meetingDeclarationRuled',
    defaultMessage: 'Ruling on your declaration',
  },
  MEETING_DECLARATIONS_DUE: {
    id: 'mail.template.meetingDeclarationsDue',
    defaultMessage: 'Declarations of interest due',
  },
  MEETING_INVITATION: { id: 'mail.template.meetingInvitation', defaultMessage: 'Meeting invitation' },
  MEETING_UPDATED: { id: 'mail.template.meetingUpdated', defaultMessage: 'Meeting update' },
  MEETING_UNINVITED: { id: 'mail.template.meetingUninvited', defaultMessage: 'Meeting invitation withdrawn' },
  MEETING_OPEN_AGENDA_CHANGED: {
    id: 'mail.template.meetingOpenAgendaChanged',
    defaultMessage: 'Agenda of a meeting without a committee changed',
  },
  MEETING_AGREED_SHARED: { id: 'mail.template.meetingAgreedShared', defaultMessage: 'What was agreed was shared' },
  MEETING_HANDED_OVER: { id: 'mail.template.meetingHandedOver', defaultMessage: 'Meeting handed over' },
  MEETING_COMMITTEE_ASKED: { id: 'mail.template.meetingCommitteeAsked', defaultMessage: 'Asked to hold a meeting' },
  MEETING_COMMITTEE_ACCEPTED: { id: 'mail.template.meetingCommitteeAccepted', defaultMessage: 'Meeting accepted' },
  MEETING_COMMITTEE_DECLINED: { id: 'mail.template.meetingCommitteeDeclined', defaultMessage: 'Meeting declined' },
  MEMO_MEETING_ASKED: {
    id: 'mail.template.memoMeetingAsked',
    defaultMessage: 'Asked whether a meeting may see a memo',
  },
  MEETING_MEMO_ANSWERED: {
    id: 'mail.template.meetingMemoAnswered',
    defaultMessage: 'Answer about a memo at a meeting',
  },
  MEETING_MEMO_CHANGED: { id: 'mail.template.meetingMemoChanged', defaultMessage: 'Memo on an agenda changed' },
  MEETING_MEMO_WITHDRAWN: { id: 'mail.template.meetingMemoWithdrawn', defaultMessage: 'Memo on an agenda withdrawn' },
  MEETING_RSVP_RECORDED: { id: 'mail.template.meetingRsvpRecorded', defaultMessage: 'Answer recorded for you' },
  MEETING_ALTERNATE_ASKED: {
    id: 'mail.template.meetingAlternateAsked',
    defaultMessage: "Asked to attend in a member's place",
  },
  MEETING_ALTERNATE_RELEASED: {
    id: 'mail.template.meetingAlternateReleased',
    defaultMessage: "No longer needed in a member's place",
  },
  MEETING_REPLY_REMINDER: { id: 'mail.template.meetingReplyReminder', defaultMessage: 'Meeting reply reminder' },
  MEETING_REMINDER: { id: 'mail.template.meetingReminder', defaultMessage: 'Meeting reminder' },
  MEETING_QUORUM_AT_RISK: { id: 'mail.template.meetingQuorumAtRisk', defaultMessage: 'Meeting quorum at risk' },
  MINUTES_REVIEW_REQUESTED: { id: 'mail.template.minutesReviewRequested', defaultMessage: 'Draft minutes to review' },
  MINUTES_RETURNED: { id: 'mail.template.minutesReturned', defaultMessage: 'Draft minutes sent back' },
  MINUTES_CIRCULATED: { id: 'mail.template.minutesCirculated', defaultMessage: 'Draft minutes for comments' },
  MINUTES_COMMENTS_REQUESTED: {
    id: 'mail.template.minutesCommentsRequested',
    defaultMessage: 'Comments on draft minutes asked for',
  },
  MINUTES_COMMENTS_CLOSING: {
    id: 'mail.template.minutesCommentsClosing',
    defaultMessage: 'Comments on draft minutes close today',
  },
  MINUTES_CONFIRMATION_REQUESTED: {
    id: 'mail.template.minutesConfirmationRequested',
    defaultMessage: 'Minutes to approve',
  },
  MINUTES_APPROVED: { id: 'mail.template.minutesApproved', defaultMessage: 'Minutes approved' },
  MINUTES_CORRECTION_PROPOSED: {
    id: 'mail.template.minutesCorrectionProposed',
    defaultMessage: 'Correction to minutes to approve',
  },
  ACTION_ASSIGNED: { id: 'mail.template.actionAssigned', defaultMessage: 'Committee action assigned' },
  ACTION_OWNER_CHANGED: { id: 'mail.template.actionOwnerChanged', defaultMessage: 'Committee action owner changed' },
  ACTION_RISK_ACCEPTED: { id: 'mail.template.actionRiskAccepted', defaultMessage: 'Committee action risk accepted' },
  ACTION_ESCALATED: { id: 'mail.template.actionEscalated', defaultMessage: 'Committee action escalated' },
  ACTION_SENT_BACK: { id: 'mail.template.actionSentBack', defaultMessage: 'Committee action sent back' },
  ACTIONS_DIGEST: { id: 'mail.template.actionsDigest', defaultMessage: 'Daily digest of committee actions' },
  ACTION_UPDATE_REQUESTED: {
    id: 'mail.template.actionUpdateRequested',
    defaultMessage: 'Committee action update asked for',
  },
  BOOK_READY: { id: 'mail.template.bookReady', defaultMessage: 'Board book ready' },
  BOOK_NOTES_SHARED: { id: 'mail.template.bookNotesShared', defaultMessage: 'Notes shared on a board book' },
  BALLOT_RECORDED_FOR_YOU: { id: 'mail.template.ballotRecordedForYou', defaultMessage: 'Vote recorded for you' },
  VOTE_TO_CAST: { id: 'mail.template.voteToCast', defaultMessage: 'Vote to cast on a circulation' },
  VOTE_REMINDER: { id: 'mail.template.voteReminder', defaultMessage: 'Vote reminder' },
  CIRCULATION_WITHDRAWN: { id: 'mail.template.circulationWithdrawn', defaultMessage: 'Circulation withdrawn' },
  SIGNATURE_REQUESTED: { id: 'mail.template.signatureRequested', defaultMessage: 'Document to sign' },
  ROOM_OPENED: { id: 'mail.template.roomOpened', defaultMessage: 'Review room opened' },
  ROOM_EXTENDED: { id: 'mail.template.roomExtended', defaultMessage: 'Review room extended' },
  ROOM_WITHDRAWN: { id: 'mail.template.roomWithdrawn', defaultMessage: 'Review room withdrawn' },
  ROOM_REMINDER: { id: 'mail.template.roomReminder', defaultMessage: 'Review room reminder' },
  ROOM_SIGNED_OFF: { id: 'mail.template.roomSignedOff', defaultMessage: 'Sign-off in a review room' },
  ROOM_CLOSED: { id: 'mail.template.roomClosed', defaultMessage: 'Review room closed' },
  ROOM_PAPERS_CHANGED: { id: 'mail.template.roomPapersChanged', defaultMessage: 'Review room papers changed' },
})

const templateMessages: Record<string, MessageDescriptor | undefined> = mailTemplates

export function templateLabel(intl: IntlShape, template: string): string {
  const message = templateMessages[template]
  return message ? intl.formatMessage(message) : template
}

const statusMessages: Record<string, MessageDescriptor | undefined> = {
  SENT: nm.statusSENT,
  PENDING: nm.statusPENDING,
  FAILED: nm.statusFAILED,
}

export function statusLabel(intl: IntlShape, status: string): string {
  const message = statusMessages[status]
  return message ? intl.formatMessage(message) : status
}
