import { defineMessages, type NoMessageValues } from 'react-intl'

/**
 * The places' own words (Phase 5 E08 T4, boards D2–D6), in the `director` catalogue part. Words the app already has are
 * reused from their own parts (home, meetings, meetingReplies, meetingPage, votesWaiting, actions, security, signIn).
 */
export const dm = defineMessages<{
  waitingTitle: NoMessageValues
  waitingError: NoMessageValues
  nothingWaiting: NoMessageValues
  meetingsTitle: NoMessageValues
  meetingsError: NoMessageValues
  noMeetings: NoMessageValues
  allMeetings: NoMessageValues
  kindVote: NoMessageValues
  kindMemo: NoMessageValues
  allMemos: NoMessageValues
  kindReview: NoMessageValues
  review: NoMessageValues
  kindSign: NoMessageValues
  kindReply: NoMessageValues
  kindMinutes: NoMessageValues
  kindActions: NoMessageValues
  vote: NoMessageValues
  sign: NoMessageValues
  readMinutes: NoMessageValues
  open: NoMessageValues
  myActions: NoMessageValues
  openBook: NoMessageValues
  openMeeting: NoMessageValues
  joinMeeting: NoMessageValues
  agendaNotYet: NoMessageValues
  booksTitle: NoMessageValues
  booksLead: NoMessageValues
  comingUp: NoMessageValues
  noBooksComingUp: NoMessageValues
  noBooksPast: NoMessageValues
  showEarlier: NoMessageValues
  versionsNote: NoMessageValues
  votesTitle: NoMessageValues
  votesLead: NoMessageValues
  votesError: NoMessageValues
  noVotes: NoMessageValues
  signaturesTitle: NoMessageValues
  signaturesError: NoMessageValues
  noSignatures: NoMessageValues
  noVotesOrSignatures: NoMessageValues
  actionsTitle: NoMessageValues
  actionsLead: NoMessageValues
  actionsError: NoMessageValues
  whichActions: NoMessageValues
  tabOpen: NoMessageValues
  tabDone: NoMessageValues
  noOpenActions: NoMessageValues
  noDoneActions: NoMessageValues
  doneNote: NoMessageValues
  accountTitle: NoMessageValues
  accountLead: NoMessageValues
  looksTitle: NoMessageValues
  looksOn: NoMessageValues
  looksOnHint: NoMessageValues
  looksOff: NoMessageValues
  looksOffHint: NoMessageValues
  looksAuto: NoMessageValues
  looksAutoHint: NoMessageValues
  savedOn: NoMessageValues
  savedOff: NoMessageValues
  savedAuto: NoMessageValues
  saveFailed: NoMessageValues
  saveLooks: NoMessageValues
  saveLanguageTheme: NoMessageValues
  detailsTitle: NoMessageValues
  name: NoMessageValues
  email: NoMessageValues
  detailsNote: NoMessageValues
  languageTheme: NoMessageValues
  notificationSettings: NoMessageValues
}>({
  waitingTitle: { id: 'director.home.waiting', defaultMessage: 'Waiting for you' },
  waitingError: { id: 'director.home.waitingError', defaultMessage: 'What is waiting for you could not be loaded.' },
  nothingWaiting: { id: 'director.home.nothing', defaultMessage: 'Nothing is waiting for you.' },
  meetingsTitle: { id: 'director.home.meetings', defaultMessage: 'Your next meetings' },
  meetingsError: { id: 'director.home.meetingsError', defaultMessage: 'Your meetings could not be loaded.' },
  noMeetings: { id: 'director.home.noMeetings', defaultMessage: 'No meetings are coming up.' },
  allMeetings: { id: 'director.home.allMeetings', defaultMessage: 'All my meetings' },
  kindVote: { id: 'director.wait.kindVote', defaultMessage: 'Vote' },
  kindMemo: { id: 'director.wait.kindMemo', defaultMessage: 'Memo' },
  allMemos: { id: 'director.wait.allMemos', defaultMessage: 'All memos' },
  kindReview: { id: 'director.wait.kindReview', defaultMessage: 'Review' },
  review: { id: 'director.wait.review', defaultMessage: 'Review' },
  kindSign: { id: 'director.wait.kindSign', defaultMessage: 'Signature' },
  kindReply: { id: 'director.wait.kindReply', defaultMessage: 'Invitation' },
  kindMinutes: { id: 'director.wait.kindMinutes', defaultMessage: 'Minutes' },
  kindActions: { id: 'director.wait.kindActions', defaultMessage: 'Actions' },
  vote: { id: 'director.wait.vote', defaultMessage: 'Vote' },
  sign: { id: 'director.wait.sign', defaultMessage: 'Sign' },
  readMinutes: { id: 'director.wait.readMinutes', defaultMessage: 'Read the minutes' },
  open: { id: 'director.wait.open', defaultMessage: 'Open' },
  myActions: { id: 'director.wait.myActions', defaultMessage: 'My actions' },
  openBook: { id: 'director.meeting.openBook', defaultMessage: 'Open the book' },
  openMeeting: { id: 'director.meeting.open', defaultMessage: 'Open the meeting' },
  joinMeeting: { id: 'director.meeting.join', defaultMessage: 'Join the meeting in memo' },
  agendaNotYet: { id: 'director.meeting.agendaNotYet', defaultMessage: 'Agenda not published yet' },
  booksTitle: { id: 'director.books.title', defaultMessage: 'Board books' },
  booksLead: {
    id: 'director.books.lead',
    defaultMessage: 'Your own copy of each meeting’s book, with your name on every page.',
  },
  comingUp: { id: 'director.books.comingUp', defaultMessage: 'Coming up' },
  noBooksComingUp: { id: 'director.books.noneComingUp', defaultMessage: 'No book is ready for a meeting coming up.' },
  noBooksPast: { id: 'director.books.nonePast', defaultMessage: 'No books in this period.' },
  showEarlier: { id: 'director.books.showEarlier', defaultMessage: 'Show earlier meetings' },
  versionsNote: {
    id: 'director.books.versionsNote',
    defaultMessage: 'Earlier versions of a book are in its versions menu, inside the book.',
  },
  votesTitle: { id: 'director.votes.title', defaultMessage: 'Votes and signatures' },
  votesLead: {
    id: 'director.votes.lead',
    defaultMessage:
      'What waits for your vote or your signature, most pressing first. Results stay on the meeting and the decision.',
  },
  votesError: { id: 'director.votes.error', defaultMessage: 'Your votes could not be loaded.' },
  noVotes: { id: 'director.votes.none', defaultMessage: 'No votes are waiting for you.' },
  signaturesTitle: { id: 'director.votes.signatures', defaultMessage: 'Signatures waiting' },
  signaturesError: { id: 'director.votes.signaturesError', defaultMessage: 'Your signatures could not be loaded.' },
  noSignatures: { id: 'director.votes.noSignatures', defaultMessage: 'No signatures are waiting for you.' },
  noVotesOrSignatures: {
    id: 'director.votes.nothing',
    defaultMessage: 'No votes or signatures are waiting for you.',
  },
  actionsTitle: { id: 'director.actions.title', defaultMessage: 'My actions' },
  actionsLead: {
    id: 'director.actions.lead',
    defaultMessage: 'What the committees asked you to do. Open one to post an update or mark it as done.',
  },
  actionsError: { id: 'director.actions.error', defaultMessage: 'Your actions could not be loaded.' },
  whichActions: { id: 'director.actions.which', defaultMessage: 'Which actions' },
  tabOpen: { id: 'director.actions.open', defaultMessage: 'Open' },
  tabDone: { id: 'director.actions.done', defaultMessage: 'Done' },
  noOpenActions: { id: 'director.actions.noneOpen', defaultMessage: 'You have no open actions.' },
  noDoneActions: { id: 'director.actions.noneDone', defaultMessage: 'No action of yours is waiting to be verified.' },
  doneNote: {
    id: 'director.actions.doneNote',
    defaultMessage:
      'Actions you marked as done, until they are verified. Closed actions are on their committee’s page.',
  },
  accountTitle: { id: 'director.account.title', defaultMessage: 'My account' },
  accountLead: {
    id: 'director.account.lead',
    defaultMessage: 'Your name, how you sign in, and how memo looks for you.',
  },
  looksTitle: { id: 'director.account.looks', defaultMessage: 'How memo looks for you' },
  looksOn: { id: 'director.account.on', defaultMessage: 'Simple view (larger, fewer pages)' },
  looksOnHint: {
    id: 'director.account.onHint',
    defaultMessage: 'Five places, larger text and buttons. The pages you need for your committees.',
  },
  looksOff: { id: 'director.account.off', defaultMessage: 'Full view' },
  looksOffHint: { id: 'director.account.offHint', defaultMessage: 'Every page of memo, at the usual size.' },
  looksAuto: {
    id: 'director.account.auto',
    defaultMessage: 'Let memo choose (Simple view, because you sit only on committees)',
  },
  looksAutoHint: {
    id: 'director.account.autoHint',
    defaultMessage: 'Simple view while you only sit on committees; Full view if your work changes.',
  },
  savedOn: { id: 'director.account.savedOn', defaultMessage: 'Saved. memo now shows Simple view.' },
  savedOff: { id: 'director.account.savedOff', defaultMessage: 'Saved. memo now shows Full view.' },
  savedAuto: { id: 'director.account.savedAuto', defaultMessage: 'Saved. memo chooses for you.' },
  saveFailed: { id: 'director.account.saveFailed', defaultMessage: 'Your choice could not be saved. Try again.' },
  saveLooks: { id: 'director.account.saveLooks', defaultMessage: 'Save my choice' },
  saveLanguageTheme: { id: 'director.account.saveLanguageTheme', defaultMessage: 'Save language and theme' },
  detailsTitle: { id: 'director.account.details', defaultMessage: 'Your details' },
  name: { id: 'director.account.name', defaultMessage: 'Name' },
  email: { id: 'director.account.email', defaultMessage: 'Email' },
  detailsNote: {
    id: 'director.account.detailsNote',
    defaultMessage: 'Your administrator changes your name and email.',
  },
  languageTheme: { id: 'director.account.languageTheme', defaultMessage: 'Language and theme' },
  notificationSettings: { id: 'director.account.notifications', defaultMessage: 'Notification settings' },
})

/** The places' words with values. */
export const dmv = defineMessages<{
  voteCirculation: { form: string; label: string; committee: string; when: string }
  voteMeeting: { title: string; meeting: string }
  voteAria: { title: string }
  memoApprove: { subject: string }
  memoRecommend: { subject: string }
  memoOpinion: { subject: string }
  memoAnswer: { subject: string }
  memoAria: { subject: string }
  moreMemos: { count: number }
  reviewBy: { label: string; committee: string; when: string }
  reviewAria: { name: string }
  signMinutes: { label: string }
  signExtract: { label: string }
  signAria: { label: string }
  signSub: { date: string }
  replyAsk: { name: string }
  minutesRead: { name: string }
  minutesComment: { name: string }
  minutesReview: { name: string }
  minutesConfirm: { name: string }
  minutesAria: { name: string }
  actionsOverdue: { count: number }
  actionsDue: { count: number }
  actionsBoth: { overdue: number; due: number }
  liveNow: { item: string }
  liveNowNone: NoMessageValues
  openBookAria: { name: string }
  openMeetingAria: { name: string }
  pastTitle: { days: number }
  pastLine: { date: string }
  bookAria: { name: string }
  dueIn: { date: string; days: number }
  dueToday: { date: string }
  overdueBy: { days: number }
  openActionAria: { title: string }
  actionRef: { reference: string; committee: string }
}>({
  voteCirculation: {
    id: 'director.wait.voteCirculation',
    defaultMessage:
      'Vote on the {form, select, APPROVAL {approval} WRITTEN_CONSENT {written consent} other {circular resolution}} {label} of {committee} by {when}',
  },
  voteMeeting: { id: 'director.wait.voteMeeting', defaultMessage: 'Vote now on {title} in {meeting}' },
  voteAria: { id: 'director.wait.voteAria', defaultMessage: 'Vote on {title}' },
  memoApprove: { id: 'director.wait.memoApprove', defaultMessage: 'Approve the memo: {subject}' },
  memoRecommend: { id: 'director.wait.memoRecommend', defaultMessage: 'Recommend on the memo: {subject}' },
  memoOpinion: { id: 'director.wait.memoOpinion', defaultMessage: 'Give your opinion on the memo: {subject}' },
  memoAnswer: { id: 'director.wait.memoAnswer', defaultMessage: 'Answer a question on the memo: {subject}' },
  memoAria: { id: 'director.wait.memoAria', defaultMessage: 'Open the memo {subject}' },
  moreMemos: {
    id: 'director.wait.moreMemos',
    defaultMessage: '{count, plural, one {# more memo is waiting for you} other {# more memos are waiting for you}}',
  },
  reviewBy: { id: 'director.wait.reviewBy', defaultMessage: 'Review by {when}: {label} of {committee}' },
  reviewAria: { id: 'director.wait.reviewAria', defaultMessage: 'Review {name}' },
  signMinutes: { id: 'director.wait.signMinutes', defaultMessage: 'Sign the minutes: {label}' },
  signExtract: { id: 'director.wait.signExtract', defaultMessage: 'Sign the resolution extract: {label}' },
  signAria: { id: 'director.wait.signAria', defaultMessage: 'Sign {label}' },
  signSub: { id: 'director.wait.signSub', defaultMessage: 'Waiting since {date}' },
  replyAsk: { id: 'director.wait.reply', defaultMessage: 'Will you attend {name}?' },
  minutesRead: { id: 'director.wait.minutesRead', defaultMessage: 'Read the minutes of {name}.' },
  minutesComment: {
    id: 'director.wait.minutesComment',
    defaultMessage: 'Read the draft minutes of {name}. Your comments are asked.',
  },
  minutesReview: { id: 'director.wait.minutesReview', defaultMessage: 'Review the draft minutes of {name}.' },
  minutesConfirm: { id: 'director.wait.minutesConfirm', defaultMessage: 'Approve the minutes of {name}.' },
  minutesAria: { id: 'director.wait.minutesAria', defaultMessage: 'The minutes of {name}' },
  actionsOverdue: {
    id: 'director.wait.actionsOverdue',
    defaultMessage: '{count, plural, one {# of your actions is overdue} other {# of your actions are overdue}}',
  },
  actionsDue: {
    id: 'director.wait.actionsDue',
    defaultMessage:
      '{count, plural, one {# of your actions is due this week} other {# of your actions are due this week}}',
  },
  actionsBoth: {
    id: 'director.wait.actionsBoth',
    defaultMessage:
      '{overdue, plural, one {# of your actions is overdue} other {# of your actions are overdue}}, and {due, plural, one {# is due this week} other {# are due this week}}',
  },
  liveNow: { id: 'director.home.liveNow', defaultMessage: 'In progress now · Now: item {item}' },
  liveNowNone: { id: 'director.home.liveNowNone', defaultMessage: 'In progress now' },
  openBookAria: { id: 'director.meeting.openBookAria', defaultMessage: 'Open the book of {name}' },
  openMeetingAria: { id: 'director.meeting.openAria', defaultMessage: 'Open the meeting {name}' },
  pastTitle: { id: 'director.books.past', defaultMessage: 'Past {days} days' },
  pastLine: { id: 'director.books.pastLine', defaultMessage: 'Showing meetings since {date}.' },
  bookAria: { id: 'director.books.openAria', defaultMessage: 'Open the book of {name}' },
  dueIn: {
    id: 'director.actions.dueIn',
    defaultMessage: 'Due {date} ({days, plural, one {in # day} other {in # days}})',
  },
  dueToday: { id: 'director.actions.dueToday', defaultMessage: 'Due {date} (today)' },
  overdueBy: {
    id: 'director.actions.overdueBy',
    defaultMessage: 'Overdue by {days, plural, one {# day} other {# days}}',
  },
  openActionAria: { id: 'director.actions.openAria', defaultMessage: 'Open {title}' },
  actionRef: { id: 'director.actions.reference', defaultMessage: '{reference} · {committee}' },
})
