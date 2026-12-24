import { createIntl } from 'react-intl'
import { describe, expect, it } from 'vitest'

import ar from '../../i18n/messages/ar.json'
import type { NotificationView } from '@/api/generated/types.gen'
import { contextLine, isUrgent } from './context-line'
import { notificationText, templateLabel } from './notification-messages'

const english = createIntl({ locale: 'en', messages: {}, onError: () => undefined })
const arabic = createIntl({ locale: 'ar', messages: ar })

const meeting = { committee: 'Board Risk Committee', date: '2026-12-28', item: '5' }

describe('declaration notifications (ADR-0062)', () => {
  it('name the meeting and the item number, and say whether it was made or withdrawn', () => {
    expect(notificationText(english, 'MEETING_DECLARATION_MADE', { ...meeting, change: 'DECLARED' })).toBe(
      'An interest was declared in item 5 of Board Risk Committee on 28 Dec 2026',
    )
    expect(notificationText(english, 'MEETING_DECLARATION_MADE', { ...meeting, change: 'WITHDRAWN' })).toBe(
      'A declaration of interest in item 5 of Board Risk Committee on 28 Dec 2026 was withdrawn',
    )
    expect(notificationText(english, 'MEETING_DECLARATION_RECORDED', { ...meeting, change: 'RECORDED' })).toBe(
      'A declaration of interest in item 5 of Board Risk Committee on 28 Dec 2026 was recorded for you',
    )
    expect(notificationText(english, 'MEETING_RULING_NEEDED', meeting)).toBe(
      'A declaration of interest in item 5 of Board Risk Committee on 28 Dec 2026 needs your ruling',
    )
    expect(notificationText(english, 'MEETING_DECLARATION_RULED', { ...meeting, outcome: 'TAKE_PART' })).toBe(
      'The chair ruled that you may take part in item 5 of Board Risk Committee on 28 Dec 2026',
    )
    expect(notificationText(english, 'MEETING_DECLARATIONS_DUE', meeting)).toBe(
      'Please declare any interests in the agenda for Board Risk Committee on 28 Dec 2026',
    )
    expect(templateLabel(english, 'MEETING_RULING_NEEDED')).toBe('Ruling on a declaration needed')
  })

  it('read in Arabic', () => {
    expect(notificationText(arabic, 'MEETING_DECLARATION_RULED', { ...meeting, outcome: 'LEAVE' })).toContain(
      'تغادر القاعة',
    )
    expect(notificationText(arabic, 'MEETING_RULING_NEEDED', meeting)).toContain('ينتظر قرارك')
  })
})

describe('meeting reminders (design E05 §9)', () => {
  it('ask for the answer and name the items to review only when they apply', () => {
    expect(notificationText(english, 'MEETING_REMINDER', { ...meeting, unanswered: 'false', toReview: '0' })).toBe(
      'Board Risk Committee meets on 28 Dec 2026',
    )
    expect(notificationText(english, 'MEETING_REMINDER', { ...meeting, unanswered: 'true', toReview: '2' })).toBe(
      'Board Risk Committee meets on 28 Dec 2026. Please tell us whether you will attend. You still have 2 items to review for declarations',
    )
    expect(notificationText(english, 'MEETING_REMINDER', { ...meeting, toReview: '1' })).toBe(
      'Board Risk Committee meets on 28 Dec 2026. You still have 1 item to review for declarations',
    )
    expect(notificationText(english, 'MEETING_REPLY_REMINDER', meeting)).toBe(
      'Replies for Board Risk Committee on 28 Dec 2026 are due today: please tell us whether you will attend',
    )
    expect(notificationText(english, 'MEETING_QUORUM_AT_RISK', meeting)).toBe(
      'From the replies so far, the meeting of Board Risk Committee on 28 Dec 2026 or some of its items may not be quorate',
    )
    expect(templateLabel(english, 'MEETING_REMINDER')).toBe('Meeting reminder')
  })

  it('read in Arabic', () => {
    expect(notificationText(arabic, 'MEETING_REMINDER', { ...meeting, unanswered: 'true', toReview: '2' })).toContain(
      'بندان',
    )
    expect(notificationText(arabic, 'MEETING_QUORUM_AT_RISK', meeting)).toContain('قد لا يكتمل نصاب')
  })
})

describe('minutes notifications (design E06 §2)', () => {
  const minutes = { committee: 'Board Risk Committee', date: '2026-12-12' }

  it('name the committee, the date and the deadline, never the minutes', () => {
    expect(notificationText(english, 'MINUTES_REVIEW_REQUESTED', minutes)).toBe(
      'The draft minutes of Board Risk Committee on 12 Dec 2026 are ready for your review',
    )
    expect(notificationText(english, 'MINUTES_CIRCULATED', { ...minutes, until: '2026-12-19' })).toBe(
      'The draft minutes of Board Risk Committee on 12 Dec 2026 are circulated: please send any comments by 19 Dec 2026',
    )
    expect(notificationText(english, 'MINUTES_COMMENT_ADDED', { ...minutes, kind: 'NO_COMMENTS' })).toBe(
      'A reader has no comments on the draft minutes of Board Risk Committee on 12 Dec 2026',
    )
    expect(notificationText(english, 'MINUTES_COMMENT_ADDED', { ...minutes, kind: 'SUGGESTION' })).toBe(
      'A correction to the draft minutes of Board Risk Committee on 12 Dec 2026 was suggested',
    )
    expect(notificationText(english, 'MINUTES_RECORD_FAILED', minutes)).toBe(
      'The record of the approved minutes of Board Risk Committee on 12 Dec 2026 could not be made: open the minutes to make it again',
    )
    expect(notificationText(english, 'DECISIONS_RELEASE_FAILED', { ...minutes, count: '2' })).toBe(
      '2 decisions of Board Risk Committee on 12 Dec 2026 were not sent to their memos: open the meeting to try again',
    )
    expect(notificationText(english, 'MINUTES_CONFIRMATION_REQUESTED', minutes)).toBe(
      'The minutes of Board Risk Committee on 12 Dec 2026 are ready for your approval',
    )
    expect(templateLabel(english, 'MINUTES_APPROVED')).toBe('Minutes approved')
    expect(notificationText(english, 'MINUTES_CORRECTION_PROPOSED', minutes)).toBe(
      'A correction to the approved minutes of Board Risk Committee on 12 Dec 2026 awaits your approval',
    )
    expect(templateLabel(english, 'MINUTES_CORRECTION_PROPOSED')).toBe('Correction to minutes to approve')
  })

  it('read in Arabic', () => {
    expect(notificationText(arabic, 'MINUTES_APPROVED', minutes)).toContain('اعتُمد محضر')
    expect(notificationText(arabic, 'MINUTES_CORRECTION_PROPOSED', minutes)).toContain('بانتظار اعتمادك')
    expect(notificationText(arabic, 'MINUTES_CIRCULATED', { ...minutes, until: '2026-12-19' })).toContain(
      '19 ديسمبر 2026',
    )
    expect(notificationText(arabic, 'MINUTES_RECORD_FAILED', minutes)).toContain('تعذّر إعداد سجل المحضر المعتمد')
  })
})

describe('action items (design E07 §2.3)', () => {
  const action = { committee: 'Board Risk Committee', reference: 'BRC A14/2026', date: '2027-03-12' }

  it('name the committee, the reference and the date, never the action', () => {
    expect(notificationText(english, 'ACTION_ASSIGNED', action)).toBe(
      'Board Risk Committee has given you an action, due 12 Mar 2027 (BRC A14/2026)',
    )
    expect(notificationText(english, 'ACTION_SOURCE_CORRECTED', action)).toBe(
      'The decision that action BRC A14/2026 of Board Risk Committee came from was corrected',
    )
    expect(templateLabel(english, 'ACTION_ASSIGNED')).toBe('Committee action assigned')
    expect(notificationText(arabic, 'ACTION_ASSIGNED', action)).toContain('BRC A14/2026')
  })

  it('tell the holder how a follow-up memo was decided, without the memo (design E07 §1.11)', () => {
    expect(notificationText(english, 'ACTION_MEMO_DECIDED', { ...action, outcome: 'APPROVED' })).toBe(
      'The follow-up memo of action BRC A14/2026 (Board Risk Committee) was approved. You can now mark the action as done.',
    )
    expect(notificationText(english, 'ACTION_MEMO_DECIDED', { ...action, outcome: 'REJECTED' })).toBe(
      'The follow-up memo of action BRC A14/2026 (Board Risk Committee) was rejected',
    )
    expect(notificationText(arabic, 'ACTION_MEMO_DECIDED', { ...action, outcome: 'APPROVED' })).toContain(
      'BRC A14/2026',
    )
  })
})

describe('action progress, dates and endings (design E07 §2.3)', () => {
  const action = { committee: 'Board Risk Committee', reference: 'BRC A14/2026', date: '2027-01-20' }

  it('name the committee, the reference and the date, never the action', () => {
    expect(notificationText(english, 'ACTION_DUE_DECIDED', { ...action, decision: 'AGREED' })).toBe(
      'Your request to move action BRC A14/2026 of Board Risk Committee to 20 Jan 2027 was agreed',
    )
    expect(notificationText(english, 'ACTION_DUE_DECIDED', { ...action, decision: 'DECLINED' })).toContain(
      'was declined',
    )
    expect(notificationText(english, 'ACTION_DUE_CHANGED', action)).toBe(
      'Action BRC A14/2026 of Board Risk Committee is now due 20 Jan 2027',
    )
    expect(notificationText(english, 'ACTION_CANCELLED', action)).toBe(
      'Action BRC A14/2026 of Board Risk Committee was cancelled',
    )
    expect(templateLabel(english, 'ACTION_RISK_ACCEPTED')).toBe('Committee action risk accepted')
    expect(notificationText(arabic, 'ACTION_OWNER_CHANGED', action)).toContain('BRC A14/2026')
  })
})

describe('action reminders, escalation and closure (design E07 §1.8, §1.9)', () => {
  const action = { committee: 'Board Risk Committee', reference: 'BRC A9/2026', date: '2026-11-28' }

  it('name the committee, the reference and the date, never the action', () => {
    expect(notificationText(english, 'ACTION_DUE_SOON', action)).toBe(
      'Action BRC A9/2026 of Board Risk Committee is due soon, on 28 Nov 2026',
    )
    expect(notificationText(english, 'ACTION_OVERDUE', { ...action, stage: 'DUE' })).toBe(
      'Action BRC A9/2026 of Board Risk Committee, due 28 Nov 2026, is overdue',
    )
    expect(notificationText(english, 'ACTION_OVERDUE', { ...action, stage: 'ESCALATED' })).toContain(
      'is overdue and was escalated',
    )
    expect(notificationText(english, 'ACTION_OVERDUE', { ...action, stage: 'REMINDER' })).toContain('is still overdue')
    expect(notificationText(english, 'ACTION_ESCALATED', { ...action, holder: 'A. Karim (Head of Treasury)' })).toBe(
      'Action BRC A9/2026 of Board Risk Committee, held by A. Karim (Head of Treasury), is overdue since 28 Nov 2026',
    )
    expect(notificationText(english, 'ACTION_TO_VERIFY', action)).toBe(
      'Action BRC A9/2026 of Board Risk Committee was marked as done: please verify it',
    )
    expect(notificationText(english, 'ACTION_SENT_BACK', action)).toContain('was sent back to you')
    expect(notificationText(english, 'ACTION_CLOSED', action)).toContain('was verified and closed')
    expect(notificationText(english, 'ACTION_NOT_RUNNING', action)).toContain('has no running workflow')
    expect(templateLabel(english, 'ACTIONS_DIGEST')).toBe('Daily digest of committee actions')
    expect(templateLabel(english, 'ACTION_ESCALATED')).toBe('Committee action escalated')
    expect(notificationText(arabic, 'ACTION_OVERDUE', { ...action, stage: 'ESCALATED' })).toContain('صُعّد')
    expect(notificationText(arabic, 'ACTION_TO_VERIFY', action)).toContain('BRC A9/2026')
  })

  it('ask for an update before the papers, with the deadline when there is one (design E07 §1.12)', () => {
    expect(
      notificationText(english, 'ACTION_UPDATE_REQUESTED', { ...action, when: 'DEADLINE', deadline: '2026-12-05' }),
    ).toBe(
      "Please post an update on action BRC A9/2026 of Board Risk Committee before 5 Dec 2026, when the committee's papers are published",
    )
    expect(notificationText(english, 'ACTION_UPDATE_REQUESTED', { ...action, when: 'NEXT' })).toBe(
      "Please post an update on action BRC A9/2026 of Board Risk Committee before the committee's next papers",
    )
    expect(templateLabel(english, 'ACTION_UPDATE_REQUESTED')).toBe('Committee action update asked for')
    expect(
      notificationText(arabic, 'ACTION_UPDATE_REQUESTED', { ...action, when: 'DEADLINE', deadline: '2026-12-05' }),
    ).toContain('5 ديسمبر 2026')
  })
})

describe('signature notices (Phase 5 E06, design E06 §2): the document kind, the committee, the date and the role', () => {
  const signing = { committee: 'Board Risk Committee', date: '2026-12-12', document: 'MINUTES_RECORD', request: 'r1' }

  it('names the role and never a title', () => {
    expect(notificationText(english, 'SIGNATURE_REQUESTED', { ...signing, role: 'CHAIR' })).toBe(
      'The minutes record of Board Risk Committee on 12 Dec 2026 is ready for your signature as chair',
    )
    expect(
      notificationText(english, 'SIGNATURE_REQUESTED', { ...signing, document: 'RESOLUTION_EXTRACT', role: 'ISSUER' }),
    ).toBe('A certified extract of Board Risk Committee on 12 Dec 2026 is ready for your signature as its issuer')
    expect(notificationText(english, 'SIGNATURE_COMPLETED', signing)).toBe(
      'The minutes record of Board Risk Committee on 12 Dec 2026 is signed by everyone',
    )
    expect(templateLabel(english, 'SIGNATURE_REQUESTED')).toBe('Document to sign')
  })

  it('read in Arabic', () => {
    expect(notificationText(arabic, 'SIGNATURE_REQUESTED', { ...signing, role: 'SECRETARY' })).toContain(
      '12 ديسمبر 2026',
    )
    expect(notificationText(arabic, 'SIGNATURE_COMPLETED', signing)).toContain('Board Risk Committee')
  })
})

describe('the second line (redesign E06 §4.2, ADR-0074)', () => {
  const base: NotificationView = {
    id: 'n1',
    kind: 'TASK_ASSIGNED',
    category: 'WORKFLOW',
    params: { reference: 'CR/2026/0142' },
    createdAt: '2026-11-17T03:00:00Z',
    read: false,
  }

  it('is the subject and step of a task, and nothing without context', () => {
    expect(contextLine(english, { ...base, context: { subject: 'Credit line renewal', step: 'Risk review' } })).toBe(
      'Credit line renewal · Risk review',
    )
    expect(contextLine(english, base)).toBeUndefined()
    expect(contextLine(english, { ...base, context: {} })).toBeUndefined()
    expect(contextLine(english, { ...base, kind: 'MEMO_COPIED', context: { subject: 'Audit plan 2027' } })).toBe(
      'Audit plan 2027',
    )
  })

  it('says when an overdue task or a reminder was due', () => {
    const line = contextLine(english, {
      ...base,
      kind: 'TASK_OVERDUE',
      context: { subject: 'Credit line renewal', step: 'Risk review', dueAt: '2026-11-16T11:00:00Z' },
    })
    expect(line).toMatch(/^Due .*16/)
  })

  it('quotes a mention with its author, or alone', () => {
    const mention = { ...base, kind: 'MEMO_MENTIONED', context: { subject: 'S', excerpt: 'Can Credit confirm?' } }
    expect(contextLine(english, { ...mention, context: { ...mention.context, excerptBy: 'Rafiq Chowdhury' } })).toBe(
      'Rafiq Chowdhury: “Can Credit confirm?”',
    )
    expect(contextLine(english, mention)).toBe('“Can Credit confirm?”')
  })

  it('names the meeting and when it starts in its own zone, and a guest', () => {
    const invitation = {
      ...base,
      kind: 'MEETING_INVITATION',
      category: 'CALENDAR',
      context: { meeting: 'BRC 6/2026', startsAt: '2026-12-03T09:00:00Z', timeZone: 'Asia/Dhaka', guest: true },
    }
    expect(contextLine(english, invitation)).toMatch(/^BRC 6\/2026 · .*3.*(15:00|03:00 PM).* · as a guest$/)
    expect(contextLine(english, { ...invitation, context: { meeting: 'BRC 6/2026' } })).toBe('BRC 6/2026')
    expect(contextLine(english, { ...base, kind: 'MINUTES_APPROVED', context: { meeting: 'MCC 11/2026' } })).toBe(
      'MCC 11/2026',
    )
  })

  it('gives an action its title and a role its unit', () => {
    expect(
      contextLine(english, { ...base, kind: 'ACTION_ASSIGNED', context: { actionTitle: 'Re-run the test' } }),
    ).toBe('Re-run the test')
    expect(contextLine(english, { ...base, kind: 'ROLE_GRANTED', context: { unit: 'Credit Risk' } })).toBe(
      'For Credit Risk',
    )
  })

  it('names a sign-in by browser and system only', () => {
    const signIn = { ...base, kind: 'SIGN_IN_ALERT', category: 'SECURITY' }
    const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
    expect(contextLine(english, { ...signIn, params: { device: chrome } })).toBe(
      'Chrome on Windows · Check your devices',
    )
    expect(contextLine(english, { ...signIn, params: { device: 'an unknown device' } })).toBe('Check your devices')
    expect(contextLine(arabic, { ...signIn, params: { device: chrome } })).toBe('Chrome على Windows · راجع أجهزتك')
  })

  it('names a sign-in’s device in its first line too, never the whole user agent (E10 T2)', () => {
    const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
    expect(notificationText(english, 'SIGN_IN_ALERT', { device: chrome })).toBe(
      'New sign-in to your account from Chrome on Windows',
    )
    expect(notificationText(english, 'SIGN_IN_ALERT', { device: 'an unknown device' })).toBe(
      'New sign-in to your account',
    )
    expect(notificationText(english, 'SIGN_IN_ALERT', {})).toBe('New sign-in to your account')
    expect(notificationText(arabic, 'SIGN_IN_ALERT', { device: chrome })).toBe(
      'تسجيل دخول جديد إلى حسابك من Chrome على Windows',
    )
  })

  it('marks overdue tasks and lost edits urgent', () => {
    expect(isUrgent('TASK_OVERDUE')).toBe(true)
    expect(isUrgent('ACTION_OVERDUE')).toBe(true)
    expect(isUrgent('EDIT_NOT_SAVED')).toBe(true)
    expect(isUrgent('TASK_ASSIGNED')).toBe(false)
  })
})

describe('the board book (Phase 5 E02, design E02 §4.3)', () => {
  it('tells a reader their copy is ready, with the revision and never a title', () => {
    expect(notificationText(english, 'MEETING_BOOK_READY', { ...meeting, revision: '2' })).toBe(
      'Your board book for Board Risk Committee on 28 Dec 2026 is ready, revision 2, marked with your name',
    )
    expect(templateLabel(english, 'BOOK_READY')).toBe('Board book ready')
    expect(notificationText(arabic, 'MEETING_BOOK_READY', { ...meeting, revision: '2' })).toContain(
      'Board Risk Committee',
    )
  })
})

describe('shared notes on a board book (Phase 5 E04, design E04 §6 A6)', () => {
  it('names who shared, the committee and the date, never the notes', () => {
    expect(notificationText(english, 'MEETING_BOOK_NOTES_SHARED', { ...meeting, author: 'Ana Silva' })).toBe(
      'Ana Silva shared notes with you on the board book for Board Risk Committee on 28 Dec 2026',
    )
    expect(templateLabel(english, 'BOOK_NOTES_SHARED')).toBe('Notes shared on a board book')
    expect(notificationText(arabic, 'MEETING_BOOK_NOTES_SHARED', { ...meeting, author: 'Ana Silva' })).toContain(
      'Ana Silva',
    )
  })
})

describe('circulation notifications (Phase 5 E05 T7)', () => {
  const circulation = {
    committee: 'Board Risk Committee',
    circulation: 'BRC C1/2026',
    deadline: '2026-12-28 17:00 Asia/Dhaka',
  }

  it('name the committee, the circulation and its deadline, never an item', () => {
    expect(notificationText(english, 'VOTE_TO_CAST', circulation)).toBe(
      'Board Risk Committee asks for your vote on circulation BRC C1/2026 by 28 Dec 2026, 17:00 Asia/Dhaka',
    )
    expect(notificationText(english, 'VOTE_REMINDER', circulation)).toBe(
      'Reminder: your vote on circulation BRC C1/2026 of Board Risk Committee closes at 28 Dec 2026, 17:00 Asia/Dhaka',
    )
    expect(notificationText(english, 'CIRCULATION_WITHDRAWN', circulation)).toBe(
      'Circulation BRC C1/2026 of Board Risk Committee was withdrawn: no vote on it is needed',
    )
  })

  it('read in Arabic', () => {
    expect(notificationText(arabic, 'VOTE_TO_CAST', circulation)).toContain('BRC C1/2026')
    expect(notificationText(arabic, 'CIRCULATION_WITHDRAWN', circulation)).toContain('سُحب التعميم')
  })
})

describe('the mail log names every mail (Phase 5 E05 and E09)', () => {
  it('names the votes and the review rooms, never the raw key', () => {
    const names = {
      BALLOT_RECORDED_FOR_YOU: 'Vote recorded for you',
      VOTE_TO_CAST: 'Vote to cast on a circulation',
      VOTE_REMINDER: 'Vote reminder',
      CIRCULATION_WITHDRAWN: 'Circulation withdrawn',
      ROOM_OPENED: 'Review room opened',
      ROOM_EXTENDED: 'Review room extended',
      ROOM_WITHDRAWN: 'Review room withdrawn',
      ROOM_REMINDER: 'Review room reminder',
      ROOM_SIGNED_OFF: 'Sign-off in a review room',
      ROOM_CLOSED: 'Review room closed',
      ROOM_PAPERS_CHANGED: 'Review room papers changed',
    }
    for (const [template, name] of Object.entries(names)) {
      expect(templateLabel(english, template)).toBe(name)
      expect(templateLabel(arabic, template)).not.toBe(template)
    }
  })
})
