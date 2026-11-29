"""My meetings and a meeting's page (Committees canvas page). Desktop and phone.

Copy, rules and vocabularies from web/src/features/meetings (MyMeetings, MeetingPage, MeetingDialogs, MeetingFields, page/*,
replies/*, declarations/*), meetings/attendance/* and features/decisions/* (master, 2026-11-29). The sample meeting is
MCC 12/2026 (tools/mt_data.py).

Tweaks on the meeting page: `viewer` (member: Farhana Rahman; secretary: Nasrin Akter), `state` (draft, scheduled,
inProgress, held, cancelled), `tab` for the secretary's tabs, `reply` (answered, ask, stale) for Farhana's answer, `quorum`
(met, lost) while the meeting runs, `dialog` and `error`. My meetings: `reply` (ask, answered) on the guest meeting, `empty`.
Run after cm_kit and mt_data changes; rewrites the boards it owns; safe to rerun.
"""
import json
from cm_kit import *
from mt_data import *

BIG = lambda phone: 'font-size: 16px' if phone else 'font-size: 17px'
def h2(t, extra=''): return f'<h2 style="margin: 0; font-size: 16px; font-weight: 600{extra}">{t}</h2>'
def box(html, phone, tone=None, gap=10):
    look = {None: CARD, 'warn': 'border: 1px solid var(--warn-border); border-radius: 10px; background: var(--card)', 'danger': 'border: 1px solid var(--danger-border, var(--border)); border-radius: 10px; background: var(--danger-bg, var(--card))'}[tone]
    return f'<section style="{look}; padding: {"14px" if phone else "16px 18px"}; display: flex; flex-direction: column; gap: {gap}px">{html}</section>'
def row(*parts, wrap=True, between=True, gap=8):
    return f'<div style="display: flex; {"flex-wrap: wrap; " if wrap else ""}align-items: center; {"justify-content: space-between; " if between else ""}gap: {gap}px">' + ''.join(parts) + '</div>'
def dl(rows, phone):
    r = lambda k, v, first: f'<div style="display: {"flex; flex-direction: column; gap: 2px" if phone else "grid; grid-template-columns: 180px 1fr; gap: 12px"}; padding: 8px 0; {"" if first else "border-top: 1px solid var(--hover)"}"><dt style="font-size: 14px; color: var(--muted-fg)">{k}</dt><dd style="margin: 0; {BIG(phone)}">{v}</dd></div>'
    return '<dl style="margin: 0">' + ''.join(r(k, v, i == 0) for i, (k, v) in enumerate(rows)) + '</dl>'
def ok_line(t, icon='check', tone='ok'): return f'<span style="display: flex; align-items: flex-start; gap: 8px">{svg(I[icon], 16, f" style=\"flex-shrink: 0; margin-top: 3px; color: var(--{tone}-fg)\"")}<span>{t}</span></span>'
def bullets(items, size=14): return f'<ul style="margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: {size}px">' + ''.join(f'<li>{x}</li>' for x in items) + '</ul>'
def big_btn(label, click, kind='outline', icon=None, pressed=None):
    b = btn(label, click, True, kind, icon)
    return b.replace('<button type="button"', f'<button type="button" aria-pressed="{pressed}"', 1) if pressed is not None else b
MONO13 = MONO + '; font-size: 13px'

# ================================================================ dialogs (meeting page)
def times(phone, d='2026-11-18', f='09:00', t='10:30'):
    tz = F('Time zone', f'<span role="combobox" aria-expanded="false" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; height: {"44px" if phone else "36px"}; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); font-size: {"16px" if phone else "14px"}"><span>Dhaka (GMT+6)</span>{svg(I["chev"], 14, " style=\"color: var(--muted-fg)\"")}</span>', phone,
           hint='Search by city. Without a choice, your organisation’s time zone is used.')
    grid = f'<div style="display: grid; grid-template-columns: {"1fr 1fr" if phone else "1.4fr 1fr 1fr"}; gap: 12px">' + F('Date', inp(d, phone, typ='date'), phone, req=True) + F('From', inp(f, phone, typ='time'), phone, req=True) + F('To', inp(t, phone, typ='time'), phone, req=True, err=('reschedule_to', 'The meeting must end after it starts.')) + '</div>'
    return '\n'.join([grid, check('Ends on another day', False, phone), tz])
def settings_fields(phone):
    return '\n'.join([radios('Kind of meeting', 'ms-kind', ['Ordinary', 'Special'], 0, phone),
        F('Title', inp('', phone), phone, opt=True, hint='For example “Strategy day”. Without a title, the committee’s name is shown.'),
        radios('How', 'ms-how', ['In person', 'Online', 'Both (hybrid)'], 0, phone),
        F('Where', inp(PLACE, phone), phone, req=True, hint='For example “Board Room, Level 12, Head Office”.', err=('editSettings_where', 'Say where the meeting is held.')),
        F('Classification', sel(['Internal', 'Restricted', 'Confidential', 'Strictly confidential'], phone, 2), phone, req=True, hint='Not lower than the committee’s level, and not higher than your own clearance.')])
REASON_F = lambda key, hint: lambda phone: F('Reason', area('', phone, rows=2), phone, req=True, hint=hint, err=(f'{key}_reason', 'Give a reason.'))
NOTE300 = lambda phone: F('A note for the secretary', area('', phone, rows=2), phone, opt=True, hint='For example “I will join after 11:00”. At most 300 characters.')
def d_held(phone):
    return '\n'.join([bullets(['2 decisions are recorded. 2 are resolutions and will be numbered in agenda order (item 5 and item 6).',
                               '2 memos will move on now: item 5 (Sanctioned with conditions), item 6 (Sanctioned).',
                               'Item 9 has no decision. Its memo will keep waiting until you record one.']),
                      muted('After this, decisions you record will reach their memos at once.', 13),
                      check('Send the 2 draft actions to their owners now', True, phone)])
def d_guest(phone):
    return '\n'.join([F('Person', picker('', phone), phone, req=True, err=('addGuest_person', 'Choose a person from the list.')),
                      F('Their role at the meeting', inp('', phone), phone, opt=True, hint='For example “Chief Financial Officer”.')])
def d_apologies(phone):
    return '\n'.join([radios('Who attends in your place', 'ap-alt', ['Karim Reza will attend in my place', 'Nobody will attend in my place'], 0, phone), NOTE300(phone)])
def d_record_answer(phone):
    return '\n'.join([radios('Answer', 'ra-ans', ['Yes, in person', 'Apologies'], 0, phone),
                      radios('How did they tell you?', 'ra-how', ['Email', 'Phone', 'In person', 'Other'], 1, phone),
                      F('Note', area('', phone, rows=2), phone, opt=True, hint='For example “called on 9 December”.')])
def d_resend(phone):
    return radios('Resend the current invitation to', 'rs-who', ['Everyone who has not replied (2)', 'Everyone (8)'], 0, phone)
def d_changes(phone):
    return ('<div style="display: flex; flex-direction: column; gap: 8px"><h3 style="margin: 0; font-size: 14px; font-weight: 600">Revision 2, 17 Nov 2026</h3>'
            + muted('“Late credit paper added with the chair’s agreement.”', 14)
            + bullets(['5 Credit line renewal for Meghna Agro: added, late paper', '<span style="display: flex; flex-direction: column; gap: 2px">6 Restructuring: Jamuna Steel Mills: moved (was item 5)</span>']) + '</div>')
def d_declare(phone):
    return '\n'.join([muted('Tell the committee about any interest that could affect, or seem to affect, your judgement on this item. For example: you, a family member or a close associate works for, owns part of, or lends to a company in this item.', 14),
                      F('What is your interest?', area('', phone, rows=3), phone, req=True, hint='Only the secretaries, the chair and auditors see this.', err=('declare_nature', 'Please say what your interest is.')),
                      radios('What would you like to do?', 'dc-do', ['I will leave the room for this item. (recommended)', 'I ask the chair to decide whether I may take part.'], 0, phone)])
def d_review(phone):
    it = lambda n, t: f'<li style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 0; border-top: 1px solid var(--hover)"><span style="font-weight: 500">{n} {t}</span>{btn("I have an interest", "noop", phone)}</li>'
    return ('\n'.join([muted('Only the items added since you confirmed revision 1 are listed.', 14),
                       '<ul aria-label="Items to review" style="list-style: none; margin: 0; padding: 0">' + it('5', 'Credit line renewal for Meghna Agro') + it('5.1', 'Security cover after the revaluation') + '</ul>',
                       muted('You will be asked again only if new items are added.', 13)]))
def d_quorum_item(phone):
    return '\n'.join([F('Item', sel(['5 Credit line renewal for Meghna Agro', '6 Restructuring: Jamuna Steel Mills'], phone, 1), phone),
                      '<h3 style="margin: 0; font-size: 14px; font-weight: 600">Quorum for item 6</h3>', muted('Needed: 3 of 5.', 14),
                      '<span style="font-size: 14px">Counted (4): Abdul Kader (chair), Farhana Rahman, Mahmud Karim, Karim Reza (alternate for Rafiq Chowdhury)</span>',
                      muted('Alternates count for the number of members only, not as chair or as independent members.', 13),
                      '<span style="font-size: 14px">Not counted:</span>' + bullets(['Shirin Akter — declared an interest in this item', 'Rafiq Chowdhury — apologies (from their reply)']),
                      f'<div style="padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; font-size: 14px; font-weight: 500">Result: quorate — 4 counted, 3 needed.</div>'])
def d_entry(phone):
    return '\n'.join([radios('Entry', 'en-kind', ['Arrived', 'Left', 'Apologies', 'Absent'], 0, phone), radios('How', 'en-how', ['In person', 'Online'], 0, phone),
                      F('At', inp('09:40', phone, typ='time'), phone, req=True, hint='On the meeting’s clock, during the meeting.', err=('entry_at', 'Give the time.')),
                      F('During item', sel(['The item in progress then', '5 Credit line renewal for Meghna Agro', '6 Restructuring: Jamuna Steel Mills'], phone, 0), phone)])
def d_override(phone):
    return '\n'.join([muted('The committee’s rules allow a decision without a quorum only with a reason, and it must be ratified at a later quorate meeting.', 14),
                      F('Reason', area('', phone, rows=3), phone, req=True, hint='For example “Urgent: the borrower’s facility expires on 15 December”. At most 500 characters.', err=('override_reason', 'Give the reason for recording this decision without a quorum.')),
                      muted('The chair and the other secretaries will be told.', 13)])
def d_consent(phone): return '<p style="margin: 0; font-size: 14px">Items 7 and 8 will be Noted.</p>'
def d_action_form(phone):
    due = ('<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; font-size: 14px; font-weight: 500">Due</legend>'
           + radios('', 'af-due', ['By the next meeting (16 Dec 2026)', 'On a date'], 0, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '') + muted('Due 16 Dec 2026.', 12) + '</fieldset>')
    owner = ('<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; font-size: 14px; font-weight: 500">Owner</legend>'
             + radios('', 'af-ok', ['A person', 'A position'], 1, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '')
             + F('Who', picker('', phone, 'Type at least two letters of a name or title.'), phone, hint='Anyone in the organisation cleared for the action’s level. A position follows whoever holds it.') + '</fieldset>')
    return '\n'.join([sec('s.inProgress', muted('During the meeting, actions are saved as drafts. Send them to their owners once it is held.', 13)),
                      F('What is to be done', inp('', phone), phone, req=True, err=('actionForm_title', 'Say what is to be done.')),
                      F('Details', area('', phone, rows=3), phone, opt=True),
                      F('What the owner is told', area('', phone, rows=3), phone, opt=True, hint='The owner will see this text. They will not see the item’s papers or the discussion.'),
                      owner, F('Also involved', picker('', phone, 'Find a person to add'), phone, opt=True, hint='Up to 5 people. They can post updates; only the owner marks it as done.'),
                      due, radios('Priority', 'af-pri', ['Normal', 'High'], 0, phone),
                      F('Level', sel(['As its source (the item or the meeting)', 'Confidential', 'Strictly confidential'], phone, 0), phone, hint='An action is never below its source’s level. A higher level keeps it from people not cleared for it.')])
def d_bulk(phone): return ''
def d_correct_entry(phone):
    return '\n'.join([F('Entry', sel(['Arrived in person at 09:10, during item 2', 'Sent apologies (from their reply)'], phone, 0), phone),
                      F('What is wrong?', area('', phone, rows=3), phone, req=True, hint='For example “Karim Reza arrived at 10:20, during item 2”. At most 500 characters.', err=('correctEntry_what', 'Say why the register is corrected.')),
                      check('Record the right entry now', True, phone),
                      radios('Entry', 'ce-kind', ['Arrived', 'Left', 'Apologies', 'Absent'], 0, phone),
                      F('At', inp('09:20', phone, typ='time'), phone, hint='On the meeting’s clock, during the meeting.')])
def d_correct_decision(phone):
    return '\n'.join([radios('Decision', 'cd-out', ['Sanctioned', 'Sanctioned with conditions', 'Declined', 'Deferred', 'Sent back', 'Noted'], 1, phone),
                      F('Resolution (as it will be minuted)', area('The working capital line of BDT 250,000,000 is renewed for 12 months, on these conditions:', phone, rows=3), phone, req=True),
                      F('Why are you correcting it?', area('', phone, rows=2), phone, req=True, err=('correctDecision_why', 'Give a reason.')),
                      note('The minutes are with the chair or the members. Correcting this decision sends them back to the draft.')])
def d_decision_history(phone):
    li = lambda a, b: f'<li style="display: flex; flex-direction: column; gap: 2px; padding: 8px 0; border-top: 1px solid var(--hover)"><span style="font-size: 14px">{a}</span>{muted(b, 12)}</li>'
    return '<ul style="list-style: none; margin: 0; padding: 0">' + li('Decision: Sanctioned with conditions', 'Corrected 18 Nov, 14:05 by Nasrin Akter: The second condition is quarterly, not monthly.') + li('Decision: Sanctioned with conditions', 'Recorded 18 Nov, 10:20 by Nasrin Akter') + '</ul>'
def d_my_declaration(phone):
    return '\n'.join(['<span style="font-size: 14px">Declared on 13 Nov 2026, by you in the app.</span>', '<span style="font-size: 14px">“My brother-in-law is a director of Jamuna Steel Mills.”</span>',
                      '<strong style="font-size: 14px; font-weight: 600">You chose: I will leave the room for this item.</strong>',
                      f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Ask the chair to decide instead", "noop", phone)}{btn("Withdraw this declaration…", "op.withdrawDecl", phone, "danger")}</div>'])
def d_ruling(phone):
    return '\n'.join(['<div style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 8px; background: var(--subtle); font-size: 14px"><strong style="font-weight: 600">Mahmud Karim, item 5</strong>'
                      '<span>“My son works in the treasury team of Meghna Agro Industries.”</span><span>Declared on 17 Nov 2026.</span><span>Mahmud Karim asks whether they may take part. Until you decide, the papers are withheld from them.</span></div>',
                      F('Note', area('', phone, rows=2), phone, opt=True)])
def d_record_ruling(phone):
    return '\n'.join(['<span style="font-size: 14px">The decision is Abdul Kader’s.</span>', radios('The decision', 'rr-dec', ['They may take part', 'They should leave the room'], 0, phone),
                      radios('How it was given', 'rr-how', ['At the meeting', 'In person', 'By email', 'By phone'], 2, phone), F('Note', area('', phone, rows=2), phone, opt=True)])
def d_record_decl(phone):
    return '\n'.join([F('Member', sel(['Choose who made it', 'Abdul Kader', 'Farhana Rahman', 'Karim Reza', 'Mahmud Karim', 'Rashed Khan', 'Shirin Akter', 'Tasnim Ahmed'], phone, 0), phone, req=True, err=('recordDecl_member', 'Please choose who made the declaration.')),
                      F('Item', sel(['Choose the item', '5 Credit line renewal for Meghna Agro', '5.1 Security cover after the revaluation', '6 Restructuring: Jamuna Steel Mills'], phone, 0), phone, req=True, err=('recordDecl_item', 'Please choose the item.')),
                      F('Their interest', area('', phone, rows=3), phone, req=True, err=('recordDecl_nature', 'Please say what their interest is.')),
                      radios('How it was made', 'rd-how', ['At the meeting', 'In person', 'By email', 'By phone'], 0, phone),
                      F('Note', inp('', phone), phone, opt=True, hint='For example: email of 8 December.'),
                      radios('What they will do', 'rd-do', ['Leave the room for this item', 'Ask the chair to decide'], 0, phone)])
def d_withdraw_decl(phone):
    return F('Why is it being withdrawn?', area('', phone, rows=3), phone, req=True, err=('withdrawDecl_why', 'Give a reason.'))
MEETING_DIALOGS = {
    'editSettings': dict(title='Settings of MCC 12/2026', lead='', body=settings_fields, ok='Save', wide=True, req=['where']),
    'reschedule': dict(title='Reschedule MCC 12/2026', lead='The members see the new date and time, and the reason is kept in the meeting’s history.', body=lambda phone: times(phone) + REASON_F('reschedule', 'For example “Chair unavailable”.')(phone), ok='Reschedule', wide=True, req=['to', 'reason'], toast='Meeting rescheduled.'),
    'changeDate': dict(title='Change the date and time of MCC 12/2026', lead='', body=times, ok='Save', wide=True),
    'schedule': dict(title='Schedule MCC 12/2026?', lead='The members will see the date, the place and the link.', body=lambda phone: '', ok='Schedule', toast='Meeting scheduled. The members can see it now.', refuse='The committee’s type has no published version yet. Ask an administrator to publish it.'),
    'start': dict(title='Start MCC 12/2026?', lead='The meeting is shown as in progress.', body=lambda phone: '', ok='Start the meeting', toast='Meeting started.', refuse='This cannot be done now: the meeting has moved on. The page shows its latest state.'),
    'cancel': dict(title='Cancel MCC 12/2026?', lead='Members will be told. Items from the queue go back to Ready for an agenda.', body=REASON_F('cancel', 'For example “Not enough business”.'), ok='Cancel the meeting', cancel='Keep the meeting', danger=True, req=['reason'], toast='Meeting cancelled.'),
    'discard': dict(title='Discard the draft MCC 13/2026?', lead='Only the secretaries and the chair saw this draft. Nobody else is told.', body=REASON_F('discard', 'For example “Not enough business”.'), ok='Discard the draft', cancel='Keep the meeting', danger=True, req=['reason'], toast='Draft discarded.'),
    'held': dict(title='Mark MCC 12/2026 as held?', lead='The meeting is shown as held. Its date, place and guests can no longer change.', body=d_held, ok='Mark as held', toast='Meeting marked as held.'),
    'addGuest': dict(title='Add a guest to MCC 12/2026', lead='In attendance for the whole meeting, for example the Chief Financial Officer.', body=d_guest, ok='Add a guest', req=['person'], refuse='This person is already a guest.', toast='Guest added.'),
    'apologies': dict(title='No, I send my apologies', lead='Your alternate is Karim Reza.', body=d_apologies, ok='Send my apologies', refuse='Your alternate is also a member of this committee and cannot attend in your place.', toast='Your apologies are recorded. Karim Reza has been asked to attend in your place and will receive the invitation.'),
    'recordAnswer': dict(title='Record an answer for Mahmud Karim', lead='Mahmud Karim will be told that you recorded this answer.', body=d_record_answer, ok='Record the answer', wide=True, refuse='This answer was changed meanwhile, perhaps by the secretary. It is shown as it is now: try again.', toast='The answer is recorded.'),
    'resend': dict(title='Resend the invitation', lead='', body=d_resend, ok='Resend the invitation', refuse='The invitation was sent to Mahmud Karim less than 10 minutes ago. You can resend it after 16:30.', toast='The invitation was sent again to 2 people.'),
    'askDiscuss': dict(title='Ask for item 7 to be discussed separately?', lead='The secretary and the chair will be told. You can withdraw this until the meeting starts.', body=lambda phone: '', ok='Ask to discuss', refuse='You have already asked to discuss this item.', toast='Your request has been sent to the secretary and the chair.'),
    'changes': dict(title='Changes since you last looked', lead='', body=d_changes, ok='Close', solo=True),
    'review': dict(title='Review the agenda for 18 November — declarations of interest', lead='For each item, choose only if you have an interest. Items you do not mark need nothing.', body=d_review, ok='I have declared my interests in this agenda', cancel='Close', wide=True, refuse='The agenda changed while you were reviewing it. The new items are now listed: look at them, then confirm again.', toast='Thank you. Your review of the agenda is recorded.'),
    'declare': dict(title='Declare an interest — 5 Credit line renewal for Meghna Agro', lead='', body=d_declare, ok='Declare', wide=True, req=['nature'], refuse='You have already declared an interest in this item. Use “My declaration” on the item to change or withdraw it.', toast='Thank you. The secretary and the chair have been told. You will not see this item’s papers.'),
    'quorumItem': dict(title='Quorum by item', lead='', body=d_quorum_item, ok='Close', solo=True),
    'entry': dict(title='At another time — Tasnim Ahmed', lead='For an arrival or a departure you could not record when it happened.', body=d_entry, ok='Record', wide=True, req=['at'], refuse='Give a time during the meeting (from an hour before it starts), not in the future.', toast='Recorded.'),
    'override': dict(title='Record without quorum', lead='This item is not quorate: 2 of 3 needed.', body=d_override, ok='Record without quorum', req=['reason'], refuse='You declared an interest in this item, so you cannot record its decision without a quorum.', toast='The decision is recorded.'),
    'actionForm': dict(title='New action — from this meeting', lead='', body=d_action_form, ok='Save as draft', wide=True, req=['title'], refuse='Actions are raised once the meeting has started, until its minutes are approved.', toast='Saved as a draft.'),
    'bulk': dict(title='Mark everyone who said yes as present', lead='Mark 1 person present in the way they said (1 in person, 0 online)? You can change anyone afterwards.', body=d_bulk, ok='Mark 1 person present', toast='1 person is marked present.'),
    'correctEntry': dict(title='Correct an entry for Karim Reza', lead='The wrong entry stays in the history, struck through, with who corrected it, when and why.', body=d_correct_entry, ok='Record the correction', wide=True, req=['what'], refuse='Karim Reza’s attendance was changed meanwhile, perhaps by another secretary. It is shown as it is now: try again.', toast='The entry is corrected.'),
    'correctDecision': dict(title='Correct the decision on item 5', lead='', body=d_correct_decision, ok='Correct the decision', wide=True, req=['why'], refuse='The minutes of this meeting are approved: its decisions can no longer be changed.', toast='The decision is corrected.'),
    'decisionHistory': dict(title='History of the decision on item 5', lead='', body=d_decision_history, ok='Close', solo=True),
    'myDeclaration': dict(title='Your declaration — 6 Restructuring: Jamuna Steel Mills', lead='As Shirin Akter sees it.', body=d_my_declaration, ok='Close', solo=True, wide=True),
    'ruling': dict(title='A declaration for 18 November — your decision is needed', lead='', body=d_ruling, ok='They may take part', second=('They should leave the room', 'noop'), wide=True, refuse='Nobody decides on their own declaration. When the chair declared, the vice-chair decides.', toast='Mahmud Karim may take part. They have been told.'),
    'recordRuling': dict(title='Record the chair’s decision — Mahmud Karim, item 5', lead='For a decision the chair gave by email, by phone or in person. It is recorded as theirs, with your name as the one who entered it.', body=d_record_ruling, ok='Record', wide=True, toast='Recorded. Mahmud Karim has been told.'),
    'recordDecl': dict(title='Record a declaration of interest', lead='For a declaration someone made to you: at the meeting, in person, by email or by phone. They will be told that it was recorded.', body=d_record_decl, ok='Record', wide=True, req=['member', 'item', 'nature'], refuse='This person already has a declaration on this item. Find it in the list to change or withdraw it.', toast='Recorded. Mahmud Karim has been told.'),
    'withdrawDecl': dict(title='Withdraw Shirin Akter’s declaration — item 6?', lead='Shirin Akter, the secretaries and the chair will be told, and the withdrawal will be in the minutes.', body=d_withdraw_decl, ok='Withdraw', danger=True, req=['why'], toast='Shirin Akter’s declaration has been withdrawn. They have been told.'),
    'consent': dict(title='Decide the consent items together', lead='', body=d_consent, ok='Decide together', refuse='Every item in this section already has a decision or was lifted for discussion.', toast='The consent items are decided.'),
}

# ================================================================ the meeting page
STATUS = [('draft', 'Draft', 'neutral'), ('scheduled', 'Scheduled', 'ok'), ('inProgress', 'In progress', 'warn'), ('held', 'Held', 'ok'), ('cancelled', 'Cancelled', 'danger')]
MENUS = {'draft': [('Edit settings…', 'op.editSettings', False), ('Change the date and time…', 'op.changeDate', False), ('Schedule…', 'op.schedule', False), ('Discard the draft…', 'op.discard', True)],
         'scheduled': [('Edit settings…', 'op.editSettings', False), ('Reschedule…', 'op.reschedule', False), ('Start the meeting…', 'op.start', False), ('Cancel the meeting…', 'op.cancel', True)],
         'inProgress': [('Mark as held…', 'op.held', False)]}

def will_you_attend(phone):
    ans = lambda pressed=None: (f'<div style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "flex-wrap: wrap"}; gap: 8px">'
                                + sec('m.inPersonAnswer', big_btn('Yes, in person', 'saidYes', 'outline', 'check', pressed)) + sec('m.onlineAnswer', big_btn('Yes, online', 'saidYes', 'outline', 'check', pressed)) + big_btn('No, I send my apologies', 'op.apologies', 'outline') + '</div>')
    answered = (f'<span style="{BIG(phone)}">' + ok_line('You said: Yes, in person (12 Nov, 10:14)') + '</span>'
                + f'<div>{btn("Change my answer", "noop", phone)}</div>'
                + F('A note for the secretary', area('', phone, rows=2), phone, opt=True, hint='For example “I will join after 11:00”. At most 300 characters.'))
    stale = (f'<div role="note" style="display: flex; gap: 8px; padding: 10px 12px; border: 1px solid var(--warn-border); border-radius: 8px; background: var(--warn-bg); color: var(--warn-fg); font-size: 14px">{svg(I["tri"], 16, " style=\"flex-shrink: 0; margin-top: 2px\"")}'
             '<span style="display: flex; flex-direction: column; gap: 2px"><span>You replied “Yes, in person” for the old time (Thursday 19 November, 10:00).</span><span>The meeting is now on Wednesday 18 November, 09:00. Will you attend?</span></span></div>' + ans())
    cal = (f'<div style="display: flex; flex-direction: column; gap: 4px; padding-top: 10px; border-top: 1px solid var(--hover)"><div>{btn("Add to my calendar", "noop", phone, "outline", "calplus")}</div>'
           + muted('Your calendar’s Accept and Decline buttons do not reach the secretary: answer here.', 12) + '</div>')
    return box(h2('Will you attend?', '; font-size: 18px') + sec('r.answered', answered) + sec('r.ask', ans()) + sec('r.stale', stale)
               + sec('saved', f'<span role="status" style="font-size: 14px; color: var(--ok-fg)">Your answer is saved.</span>') + cal, phone)

def at_the_meeting(phone):
    return box(h2('At the meeting', '; font-size: 18px') + f'<span style="{BIG(phone)}">You are recorded as present (in person).</span>'
               + sec('q.met', f'<strong style="{BIG(phone)}; font-weight: 600">The meeting is quorate.</strong>') + sec('q.lost', f'<strong style="{BIG(phone)}; font-weight: 600">The meeting is waiting for quorum.</strong>'), phone)

def quorum_banner(phone):
    met = (f'<span style="{BIG(phone)}; font-weight: 600">' + ok_line('Quorate — meeting: 5 of 5 present, 3 needed.') + '</span>'
           + f'<div style="padding-top: 8px; border-top: 1px solid var(--hover); font-size: 14px">' + ok_line('Item 5: quorate — 5 of 5 counted, 3 needed.') + '</div>')
    lost = (f'<span style="{BIG(phone)}; font-weight: 600">' + ok_line('The meeting is not quorate since 10:05 (during item 6): 2 of 5 present, 3 needed.', 'x', 'danger') + '</span>'
            + bullets(['Needs the chair or a vice-chair present.']) + '<span style="font-size: 14px">No decision can be recorded until quorum is restored.</span>'
            + f'<div style="padding-top: 8px; border-top: 1px solid var(--hover); font-size: 14px">' + ok_line('Item 6: not quorate — 2 of 4 counted, 3 needed.', 'x', 'danger') + '</div>')
    inner = f'<h2 style="{SR}">Quorum</h2>' + sec('q.met', met) + sec('q.lost', lost) + f'<div>{btn("Quorum by item…", "op.quorumItem", phone)}</div>'
    return (sec('q.met', box(inner, phone)) + sec('q.lost', box(inner, phone, 'danger')))

def decision_text(phone):
    conds = '<ol style="margin: 0; padding-left: 20px; font-size: 14px; display: flex; flex-direction: column; gap: 2px"><li>The security cover is restored to 120% before the first drawdown.</li><li>Quarterly stock reports to the Credit Risk unit.</li></ol>'
    return (f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-left: 3px solid var(--ok-fg); border-radius: 0 8px 8px 0; background: var(--subtle)">'
            + f'<strong style="font-size: 14px; font-weight: 600; letter-spacing: 0.02em">' + ok_line('SANCTIONED WITH CONDITIONS — Resolution <span style="' + MONO13 + '">MCC/2026/031</span>') + '</strong>'
            + '<span style="font-size: 14px">The working capital line of BDT 250,000,000 is renewed for 12 months, on these conditions:</span>' + conds
            + '<span style="font-size: 14px">Valid until 17 November 2027.</span><span style="font-size: 14px">Vote: for 5, against 0.</span>'
            + muted('Recorded 10:20 by Nasrin Akter', 12) + f'<a href="Resolution{PH_SUFFIX(phone)}.dc.html" style="font-size: 13px; color: var(--fg)">Open the resolution</a></div>')

def reader_item(it, phone):
    num, title, start, mins, purpose, pres, late, res, papers, ref, sub, restricted = it
    right = ' · '.join(x for x in (start, f'{mins} min' if mins else '', purpose) if x)
    head = f'<div style="display: flex; {"flex-direction: column; gap: 2px" if phone else "align-items: baseline; justify-content: space-between; gap: 12px"}"><h3 style="margin: 0; font-size: {"16px" if phone else "17px"}; font-weight: 600">{num} {title}{{SUFFIX}}</h3>{muted(right, 14)}</div>'
    facts = []
    if pres or late: facts.append(f'<span style="font-size: 14px">' + ' · '.join(x for x in ((f'Presenter: {pres}' if pres else ''), late) if x) + '</span>')
    if res: facts.append(f'<span style="font-size: 14px">{res}</span>')
    if num == '3': facts.append(f'<div>{btn("Minutes of MCC 11/2026 (draft) — read your copy", None, phone, "outline", "file", href="Minutes" + PH_SUFFIX(phone) + ".dc.html")}</div>')
    if num == '4': facts.append(f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px solid var(--border); border-radius: 8px; max-width: 640px">'
                                f'<span style="display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 500">{svg(I["list"], 16)}Action taken report (as published on 17 November)</span>'
                                + muted('1 proposed to close · 1 overdue · 4 open · 1 closed since the last meeting · 1 cancelled since the last meeting', 13)
                                + f'<div>{btn("Open the report", None, phone, href="ActionReport" + PH_SUFFIX(phone) + ".dc.html")}</div></div>')
    if num == '2': facts.append('<span style="display: flex; flex-direction: column; gap: 2px; font-size: 14px"><span style="font-weight: 500">Declarations made so far</span>' + sec('ruling', '<span>Mahmud Karim — has asked the chair to decide on item 5</span>') + '<span>Shirin Akter — will leave the room for item 6</span></span>')
    if papers:
        pb = ''.join(f'<span style="display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px">{btn(f"{t} · {p} pages", None, phone, "outline", "file", href="DocViewer" + PH_SUFFIX(phone) + ".dc.html")}' + (f'<span style="font-size: 13px; color: var(--ok-fg)">✓ Opened</span>' if i == 0 and num == '6' else '') + '</span>' for i, (t, p) in enumerate(papers))
        facts.append(f'<div style="display: flex; flex-direction: column; align-items: flex-start; gap: 6px">{pb}</div>')
    if num in ('5', '5.1'): facts.append(f'<span>{badge("Changed: added", "warn")}</span>')
    if num == '6': facts.append(f'<span>{badge("Changed: moved (was item 5)", "warn")}</span>')
    if num in ('7', '8'): facts.append(sec('s.scheduled', f'<div>{btn("Ask to discuss this item", "op.askDiscuss", phone)}</div>'))
    if ref and num in ('5', '6') or num == '5.1': facts.append(sec('canDeclare', f'<div>{btn("Declare an interest", "op.declare", phone)}</div>'))
    if num == '5': facts.append(sec('s.held', decision_text(phone)))
    pad = f'padding: 12px 0 12px {"16px" if sub else "0"}; border-top: 1px solid var(--hover)'
    full = f'<li style="display: flex; flex-direction: column; gap: 6px; {pad}">' + head.replace('{SUFFIX}', '') + ''.join(facts) + '</li>'
    if num != '6': return full
    # Farhana may read the title of item 6 only: its papers are restricted to 7 people
    limited = (f'<li style="display: flex; flex-direction: column; gap: 6px; {pad}">' + head.replace('{SUFFIX}', ' <span style="font-weight: 400; color: var(--muted-fg)">— papers restricted</span>') + '</li>')
    return sec('v.officer', full) + sec('v.member', limited)

def reader_agenda(phone):
    decl = box(h2('Declarations of interest') + '<span style="font-size: 14px">Please read the agenda and tell us about any interest.</span>'
               + '<strong style="font-size: 14px; font-weight: 600">2 new items to review</strong>' + f'<div>{btn("Review and declare", "op.review", phone, "primary")}</div>', phone)
    top = row(h2('Agenda', '; font-size: 18px'), btn('Print the agenda', 'noop', phone, 'outline', 'printer'))
    rev = f'<div style="display: flex; flex-direction: column; gap: 6px; {"" if phone else "width: 320px"}"><label style="font-size: 13px; font-weight: 500">Revision of the agenda</label>{sel(["Revision 2, 17 Nov 2026 (the latest)", "Revision 1, 11 Nov 2026"], phone)}</div>'
    info = (f'<div role="note" style="display: flex; gap: 8px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle); font-size: 14px">{svg(I["info"], 16, " style=\"flex-shrink: 0; margin-top: 2px\"")}'
            '<span style="display: flex; flex-direction: column; gap: 6px"><span>The agenda changed on 17 Nov 2026 (revision 2).</span><span>“Late credit paper added with the chair’s agreement.”</span>'
            + row('<strong style="font-weight: 600">2 changes since you last looked</strong>', btn('Show changes', 'op.changes', phone), between=False) + '</span></div>')
    secs = ''
    for title, consent, members, lands, items in AGENDA:
        sh = f'<div style="display: flex; flex-direction: column; gap: 2px; padding-top: 6px"><h3 style="margin: 0; font-size: 13px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-2)">{title}</h3>' + (muted('Taken together without discussion', 13) if consent else '') + '</div>'
        secs += sh + '<ol style="list-style: none; margin: 0; padding: 0">' + ''.join(reader_item(it, phone) for it in items) + '</ol>'
    not_pub = muted('The agenda has not been published yet. It appears here when the secretary publishes it.', 14)
    pub = sec('canDeclare', decl) + top + rev + info + f'<div style="display: flex; flex-direction: column">{secs}</div>'
    return sec('s.draft', top.replace(btn('Print the agenda', 'noop', phone, 'outline', 'printer'), '') + not_pub) + sec('published', pub)

# ---------------------------------------------------------------- officers' tabs
ATT = [  # name, role, state line, extra line, buttons, alternate row
    ('Abdul Kader', 'Chair', 'In person since 08:58', '', ['Left'], False),
    ('Shirin Akter', 'Vice-chair', 'In person since 09:02', 'Declared an interest in item 6', ['Left'], False),
    ('Farhana Rahman', 'Member', 'In person since 08:55', '', ['Left'], False),
    ('Rafiq Chowdhury', 'Member', 'Apologies (from their reply)', 'Karim Reza attends in their place', [], False),
    ('Karim Reza', 'Alternate for Rafiq Chowdhury', 'In person since 09:10 · joined during item 2 (late) · counts for the number only', '', ['Left'], True),
    ('Mahmud Karim', 'Member', 'In person since 09:00', '', ['Left'], False),
    ('Nasrin Akter', 'Secretary', 'In person since 08:50', '', ['Left'], False),
    ('Tasnim Ahmed', 'Standing invitee', 'Expected', '', ['In person', 'Apologies', 'Absent'], False),
    ('Rashed Khan', 'Observer', 'Expected', '', ['In person', 'Apologies', 'Absent'], False),
]
ATT_OTHERS = [('Imran Hossain', 'In attendance', 'In person since 09:24', '', ['Left'], False)]
def att_menu(name, state, phone):
    items = ([('Arrived at another time…', 'op.entry', False)] if state == 'Expected' else [('Left at another time…', 'op.entry', False), ('Changed to online', 'noop', False), ('Correct an entry…', 'op.correctEntry', False)])
    items_held = [('Record a missed entry…', 'op.entry', False), ('Correct an entry…', 'op.correctEntry', False)]
    mid = 'a_' + name.split()[0].lower()
    return sec('s.inProgress', row_menu(mid, f'More for {name}', items, phone)) + sec('s.held', row_menu(mid + 'H', f'More for {name}', items_held, phone))
def att_rows(rows, phone):
    out = []
    for name, role, state, extra, bts, alt in rows:
        st_ = f'<span style="display: flex; flex-direction: column; gap: 2px"><strong style="font-weight: 600">{state}</strong>' + (muted(extra, 12) if extra else '') + '</span>'
        b = sec('s.inProgress', '<span style="display: flex; flex-wrap: wrap; gap: 6px">' + ''.join(btn(x, 'noop', True, aria=f'{x}: {name}').replace('font-size: 15px', 'font-size: 13px') for x in bts) + '</span>') if bts else ''
        nm = f'<span style="font-weight: 500{"; padding-left: 16px" if alt else ""}">{name}</span>'
        if phone: out.append(stack(nm, muted(role, 12), st_, b) + att_menu(name, state, phone))
        else: out.append([nm, role, st_, f'<span style="display: flex; align-items: center; justify-content: flex-end; gap: 6px">{b}{att_menu(name, state, phone)}</span>'])
    return out
def t_attendance(phone):
    head = row(h2('Attendance — MCC 12/2026', '; font-size: 18px'), sec('s.inProgress', f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px"><span style="font-size: 14px">Now: item 5 Credit line renewal for Meghna Agro</span>{btn("Change the item", "noop", phone, "outline", "chev")}</span>'))
    hint = sec('s.held', muted('The meeting is over: what you record now corrects the register, with a reason, until the minutes are approved.', 14))
    counts = muted('7 in person · 0 online · 1 apology · 2 expected · 0 left · 0 absent', 14)
    bulk = sec('s.inProgress', f'<div>{btn("Mark everyone who said yes as present (1)", "op.bulk", True, "primary", "check")}</div>')
    def grp(title, rows):
        r = att_rows(rows, phone)
        lst = plist(title, r) if phone else table(title, [('Name', '', False), ('Role', '200px', False), ('Attendance', '', False), ('Actions', '230px', True)], r, 900)
        return f'<h3 style="margin: 4px 0 0; font-size: 15px; font-weight: 600">{title}</h3>' + lst
    hist = btn('History: arrivals, departures and corrections (9)', 'toggleHist', phone, 'ghost', 'chev')
    hl = lambda a, b, x='': f'<li style="display: flex; flex-direction: column; gap: 2px; padding: 8px 0; border-top: 1px solid var(--hover)"><span style="font-size: 14px">{a}</span>{muted(b, 12)}' + (muted(x, 12) if x else '') + '</li>'
    hlist = sec('histOpen', '<ol style="list-style: none; margin: 0; padding: 0">' + hl('Imran Hossain: Arrived in person at 09:24, during item 4', 'Recorded by Nasrin Akter at 09:24') + hl('Karim Reza: Arrived in person at 09:10, during item 2', 'Recorded by Nasrin Akter at 09:11')
                    + hl('Rafiq Chowdhury: Sent apologies (from their reply)', 'Recorded by memo, from the replies at 09:00') + hl('<span style="text-decoration: line-through">Mahmud Karim: Arrived in person at 09:05</span>', 'Recorded by Nasrin Akter at 09:05', 'Voided by Nasrin Akter at 09:06: “Arrived at 09:00, before the opening.”') + '</ol>')
    return head + hint + counts + bulk + grp('Members', ATT) + grp('In attendance', ATT_OTHERS) + f'<div>{hist}</div>' + hlist

DEC_NAV = [('1', 'Welcome and apologies', 'Noted', True), ('2', 'Declarations of interest', 'Noted', True), ('3', 'Minutes of the last meeting', 'Noted', True), ('4', 'Matters arising and actions', 'Noted', True),
           ('5', 'Credit line renewal for Meghna Agro', None, False), ('6', 'Restructuring: Jamuna Steel Mills', None, False), ('9', 'Any other business', None, False)]
def decision_form(phone):
    outs = ['Sanctioned', 'Sanctioned with conditions', 'Declined', 'Deferred', 'Sent back', 'Noted']
    cards = ''.join(f'<label style="display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px; border: 1px solid {"var(--primary)" if i == 1 else "var(--border)"}; border-radius: 8px; font-size: 14px; cursor: pointer"><input type="radio" name="dc-out"{" checked" if i == 1 else ""} style="margin: 0; accent-color: var(--primary)">{o}</label>' for i, o in enumerate(outs))
    grid = f'<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; font-size: 14px; font-weight: 500">Decision <span aria-hidden="true" style="color: var(--danger-fg)">*</span></legend><div style="display: grid; grid-template-columns: {"1fr" if phone else "1fr 1fr"}; gap: 8px">{cards}</div></fieldset>'
    cond = lambda n, v: f'<div style="display: flex; align-items: center; gap: 8px"><span style="width: 18px; font-size: 14px; color: var(--muted-fg)">{n}.</span>{inp(v, phone)}<button type="button" class="ghost" aria-label="Remove condition {n}" style="flex-shrink: 0; width: 32px; height: 32px; border: 0; border-radius: 6px; background: transparent; color: var(--muted-fg)">{svg(I["x"], 14)}</button></div>'
    conds = ('<div style="display: flex; flex-direction: column; gap: 8px"><span style="font-size: 14px; font-weight: 500">Conditions</span>' + cond(1, 'The security cover is restored to 120% before the first drawdown.') + cond(2, 'Quarterly stock reports to the Credit Risk unit.')
             + f'<div>{btn("+ Add a condition", "noop", phone, "ghost")}</div></div>')
    vote = (f'<details open style="border-top: 1px solid var(--hover); padding-top: 10px"><summary style="font-size: 14px; font-weight: 500; cursor: pointer">Record a vote <span style="font-weight: 400; color: var(--muted-fg)">(optional)</span></summary>'
            f'<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 10px">' + F('For', inp('5', phone, typ='number'), phone) + F('Against', inp('0', phone, typ='number'), phone) + F('Abstaining', inp('0', phone, typ='number'), phone) + '</div>'
            + f'<div style="margin-top: 6px">{muted("5 voting members present and able to vote.", 13)}</div></details>')
    dissent = f'<details style="border-top: 1px solid var(--hover); padding-top: 10px"><summary style="font-size: 14px; font-weight: 500; cursor: pointer">Dissent and abstentions <span style="font-weight: 400; color: var(--muted-fg)">(optional)</span></summary></details>'
    notq = sec('q.lost', f'<div role="note" style="padding: 10px 12px; border-radius: 8px; border: 1px solid var(--danger-border, var(--border)); background: var(--danger-bg, var(--subtle)); color: var(--danger-fg); font-size: 14px">No decision can be recorded: the item is not quorate (2 of 3 needed).</div>')
    buttons_ = (f'<div style="display: flex; justify-content: flex-end">' + sec('q.met', btn('Record the decision', 'decided', phone, 'primary')) + sec('q.lost', btn('Record without a quorum…', 'op.override', phone, 'primary')) + '</div>')
    return '\n'.join([grid, F('Resolution (as it will be minuted)', area('Renew the working capital line of BDT 250,000,000 for 12 months, on condition that the security cover is restored to 120%.', phone, rows=3), phone, req=True),
                      conds, F('Valid until', inp('2027-11-17', phone, typ='date'), phone, opt=True), vote, dissent, notq, buttons_])
def t_decisions(phone):
    head = row(h2('Decisions', '; font-size: 18px'), sec('s.inProgress', muted('Now: Item 5 — Credit line renewal for Meghna Agro', 14)))
    nav_items = ''
    for n, t, out, done in DEC_NAV:
        cur = n == '5'
        stline = out or 'Not decided yet'
        if n == '5': stline = sec('s.inProgress', 'Not decided yet') + sec('s.held', 'Sanctioned with conditions — MCC/2026/031')
        if n == '6': stline = sec('s.inProgress', 'Not decided yet') + sec('s.held', 'Sanctioned — MCC/2026/032')
        icon = svg(I['check'], 16, ' style="flex-shrink: 0; margin-top: 2px; color: var(--ok-fg)"') if done else svg(I['dot'], 16, ' style="flex-shrink: 0; margin-top: 2px; color: var(--muted-fg)"')
        nav_items += (f'<li><button type="button" aria-current="{"true" if cur else "false"}" style="display: flex; align-items: flex-start; gap: 8px; width: 100%; min-height: 44px; padding: 8px 10px; border: 1px solid {"var(--primary)" if cur else "var(--border)"}; border-radius: 8px; background: var(--bg); color: var(--fg); text-align: left; cursor: pointer">{icon}'
                      f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 14px; font-weight: 500">Item {n} — {t}</span><span style="font-size: 12px; color: var(--muted-fg)">{stline}</span></span></button></li>')
    consent = (f'<h3 style="margin: 8px 0 0; font-size: 13px; font-weight: 600; color: var(--text-2)">Consent items</h3>'
               + '<span style="font-size: 13px">Item 7 — Watch list movements, October<br>Item 8 — Large exposures report, October</span>' + sec('s.inProgress', f'<div>{btn("Decide the consent items together", "op.consent", phone)}</div>'))
    nav = f'<nav aria-label="Agenda" style="display: flex; flex-direction: column; gap: 6px; {"" if phone else "width: 250px; flex-shrink: 0"}"><ul style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px">{nav_items}</ul>{consent}</nav>'
    it = ITEMS[4]
    panel = (f'<section style="flex: 1; min-width: 0; {CARD}; padding: {"14px" if phone else "16px 18px"}; display: flex; flex-direction: column; gap: 12px">'
             + row(h2('Item 5 — Credit line renewal for Meghna Agro'), muted('For decision', 13))
             + f'<span style="font-size: 14px">Resolution sought: “{it[7]}”</span>'
             + sec('q.met', sec('s.inProgress', f'<span style="font-size: 14px">' + ok_line('Quorate for item 5: 5 of 5 voting members present, 3 needed.') + '</span>'))
             + sec('s.inProgress', decision_form(phone))
             + sec('s.held', decision_text(phone) + f'<div style="display: flex; gap: 8px">{btn("Correct", "op.correctDecision", phone)}{btn("History", "op.decisionHistory", phone)}</div>'
                   + '<div style="display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-top: 1px solid var(--hover)"><h3 style="margin: 0; font-size: 14px; font-weight: 600">Actions from this item <span style="font-weight: 400; color: var(--muted-fg)">(2 drafts)</span></h3>'
                   + muted('Restore the security cover of Meghna Agro to 120% · Imran Hossain · by 18 Dec 2026', 13) + muted('Quarterly stock reports for Meghna Agro · Head of Credit (Farhana Rahman) · by 31 Mar 2027', 13)
                   + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Add an action", "op.actionForm", phone, "outline", "plus")}{btn("Make this an action", "op.actionForm", phone, aria="Make condition 1 an action")}</div></div>')
             + '<div style="display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-top: 1px solid var(--hover)"><label style="font-size: 14px; font-weight: 500">Notes for the minutes (only secretaries see these)</label>'
             + area('Imran Hossain presented the renewal. The chair asked for the revaluation dates; the Chief Risk Officer asked that the stock reports come quarterly.', phone, rows=3)
             + row(muted('Saved as you type. They fill “key points discussed” when the draft minutes are made.', 12), f'<span role="status" style="font-size: 12px; color: var(--muted-fg)">Saved at 10:14</span>') + '</div></section>')
    recused = (f'<section style="flex: 1; min-width: 0; {CARD}; padding: {"14px" if phone else "16px 18px"}; display: flex; flex-direction: column; gap: 12px">' + row(h2('Item 6 — Restructuring: Jamuna Steel Mills'), muted('For decision', 13))
               + '<div style="padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle); font-size: 14px; color: var(--text-2)">You declared an interest in this item, so you cannot record its decision or read its notes. Another secretary records it.</div></section>')
    return head + f'<div style="display: flex; {"flex-direction: column" if phone else "align-items: flex-start"}; gap: 16px">{nav}' + sec('c.notRecused', panel) + sec('c.recused', recused) + '</div>'

INV = [  # name, role, reply, how, invitation
    ('Abdul Kader', 'Member', 'Yes, in person', 'in memo', 'Sent 17 Nov, 16:20 (update)'),
    ('Shirin Akter', 'Member', 'Yes, in person', 'by email<br>' + muted('Recorded by Nasrin Akter on 13 Nov, 11:02', 12), 'Sent 17 Nov, 16:20 (update)'),
    ('Farhana Rahman', 'Member', 'Yes, in person', 'in memo', 'Sent 17 Nov, 16:20 (update)'),
    ('Rafiq Chowdhury', 'Member', 'Apologies — alternate attends<br>' + muted('Note: “Travelling to Chattogram.”', 12), 'in memo', 'Sent 17 Nov, 16:20 (update)'),
    ('Karim Reza', 'Alternate for Rafiq Chowdhury', 'Yes, in person', 'in memo', 'Sent 14 Nov, 09:12 (invitation)'),
    ('Mahmud Karim', 'Member', 'Not yet', '—', 'Not delivered: the update of 17 Nov, 16:20 failed'),
    ('Tasnim Ahmed', 'Member', 'Not yet', '—', 'Sent 17 Nov, 16:20 (update)'),
    ('Rashed Khan', 'Member', 'Yes, in person', 'in memo', 'Sent 17 Nov, 16:20 (update)'),
]
def t_replies(phone):
    top = row('<span style="display: flex; flex-direction: column; gap: 2px; font-size: 14px"><span>Invitations sent 11 Nov, 17:05 · last message 17 Nov, 16:20</span></span>', btn('Resend…', 'op.resend', phone, 'outline', 'send'))
    counts = ('<div style="display: flex; flex-direction: column; gap: 4px; font-size: 14px"><strong style="font-weight: 600">Replies: 5 yes (5 in person, 0 online) · 1 apology · 2 not yet</strong><span>Members: 4 of 7 said they will attend.</span>'
              + '<span>If everyone who said yes attends: quorate — 4 of 5 members, 3 needed.</span></div>')
    rows = []
    for name, role, reply, how, inv in INV:
        m = row_menu('i_' + name.split()[0].lower(), f'Actions for {name}', [('Record an answer…', 'op.recordAnswer', False), ('Resend the invitation', 'op.resend', False)], phone)
        nm = f'<span style="font-weight: 500{"; padding-left: 16px" if role.startswith("Alternate") else ""}">{name}</span>'
        if phone: rows.append(stack(nm, muted(role, 12), f'<span style="font-size: 14px">{reply}</span>', muted(how.replace("<br>", " · "), 12), muted(inv, 12)) + m)
        else: rows.append([nm, role, f'<span style="display: flex; flex-direction: column; gap: 2px">{reply}</span>', f'<span style="display: flex; flex-direction: column; gap: 2px">{how}</span>', f'<span style="font-size: 13px">{inv}</span>', m])
    lst = plist('Invitations and replies', rows) if phone else table('Invitations and replies', [('Name', '', False), ('Role', '190px', False), ('Reply', '210px', False), ('How', '200px', False), ('Invitation', '230px', False), ('Actions', '48px', True)], rows, 1000)
    return top + counts + lst

def t_declarations(phone):
    head = row(h2('Declarations of interest', '; font-size: 18px'), muted('Revision 2 published', 14))
    rev = ('<div style="display: flex; flex-direction: column; gap: 4px; font-size: 14px"><strong style="font-weight: 600">Reviewed: 5 of 8</strong><span>Not yet: Mahmud Karim (reminded), Tasnim Ahmed, Farhana Rahman</span></div>'
           + f'<div>{btn("Remind them now", "remind", phone)}</div>' + sec('reminded', f'<span role="status" style="font-size: 14px">2 people were reminded: Tasnim Ahmed and Farhana Rahman.</span>'))
    card_ = (f'<section style="{CARD}; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px"><h3 style="margin: 0; font-size: 15px; font-weight: 600">Item 6 Restructuring: Jamuna Steel Mills</h3>'
             + f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px"><span style="font-weight: 500">Shirin Akter</span>{badge("Leaving the room", "warn")}</span>'
             + muted('In the app, 13 Nov 2026', 13) + '<span style="font-size: 14px">“My brother-in-law is a director of Jamuna Steel Mills.”</span>'
             + sec('v.officer', f'<div>{btn("Withdraw…", "op.withdrawDecl", phone, "danger")}</div>') + '</section>')
    waiting = sec('ruling', f'<section style="{CARD}; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px"><h3 style="margin: 0; font-size: 15px; font-weight: 600">Item 5 Credit line renewal for Meghna Agro</h3>'
                  + f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px"><span style="font-weight: 500">Mahmud Karim</span>{badge("Waiting for a decision", "danger")}</span>'
                  + muted('In the app, 17 Nov 2026', 13) + '<span style="font-size: 14px">“My son works in the treasury team of Meghna Agro Industries.”</span>'
                  + sec('v.chair', '<span style="font-size: 14px">Waiting for your decision.</span>' + f'<div>{btn("Decide…", "op.ruling", phone, "primary")}</div>')
                  + sec('v.officer', '<span style="font-size: 14px">Waiting for Abdul Kader to decide.</span>' + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Record the chair’s decision…", "op.recordRuling", phone, "primary")}{btn("Withdraw…", "op.withdrawDecl", phone, "danger")}</div>') + '</section>')
    foot = row(sec('v.officer', btn('Record a declaration…', 'op.recordDecl', phone)), f'<a href="Declarations{PH_SUFFIX(phone)}.dc.html" style="font-size: 14px; color: var(--fg)">Register of declarations for this committee</a>', between=False, gap=16)
    return head + rev + waiting + card_ + foot

def meeting_page(phone):
    badges = ''.join(sec('s.' + k, badge(l, tone)) for k, l, tone in STATUS)
    menus = ''.join(sec('s.' + k, sec('v.officer', row_menu('mm_' + k, f'Actions for {NAME}', items, phone))) for k, items in MENUS.items())
    head = title_block(NAME, '', phone, menus, badges, back=('Back to Management Credit Committee', 'Committee' + PH_SUFFIX(phone) + '.dc.html'))
    when = (f'<div style="display: flex; flex-direction: column; gap: 2px"><strong style="font-size: {"18px" if phone else "20px"}; font-weight: 600">{WHEN_LONG}</strong><span style="{BIG(phone)}">{TIMES}</span></div>')
    banners = sec('s.cancelled', f'<div role="note" style="padding: 10px 12px; border-radius: 8px; border: 1px solid var(--danger-border, var(--border)); background: var(--danger-bg, var(--subtle)); color: var(--danger-fg); font-size: 14px">Cancelled. Reason: Not enough business.</div>') + sec('s.draft', muted('Only the secretaries and the chair see a draft.', 14))
    join = sec('c.join', f'<div>{btn("Join the meeting", None, True, "primary", "external", href="#")}</div>')
    place = (sec('c.place', sec('m.person', dl([('How', 'In person'), ('Where', PLACE)], phone)) + sec('m.online', dl([('How', 'Online'), ('Joining instructions', 'Meeting ID 482 117 905. The passcode is in the invitation email.')], phone))
             + sec('m.hybrid', dl([('How', 'Hybrid'), ('Where', PLACE), ('Joining instructions', 'Meeting ID 482 117 905. The passcode is in the invitation email.')], phone)) + join)
             + sec('v.reader', muted(sec('m.person', 'In person') + sec('m.online', 'Online') + sec('m.hybrid', 'Hybrid') + ' · The place and the link are shown to the people attending.', 14)))
    late = sec('c.late', box(h2('Late papers for you to decide') + muted('These came in after the paper deadline. The members see them only if you agree.', 13) + '<span style="font-size: 14px">Papers were due on 11 Nov 2026.</span>'
               + '<div style="display: flex; flex-direction: column; gap: 2px"><strong style="font-size: 14px; font-weight: 600">Watch list addendum: Padma Textiles, for 7 Watch list movements, October</strong>' + muted('For noting', 13) + '</div>'
               + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Not this meeting", "noop", phone)}{btn("Agree to include it", "agreeLate", phone, "primary")}</div>' + sec('lateAgreed', '<span role="status" style="font-size: 14px; color: var(--ok-fg)">Watch list addendum: Padma Textiles is agreed and will be published as a late paper.</span>'), phone, 'warn'))
    reply = sec('c.replyCard', will_you_attend(phone)) + sec('c.atMeeting', at_the_meeting(phone)) + sec('c.calendarOnly', f'<div style="display: flex; flex-direction: column; gap: 4px"><div>{btn("Add to my calendar", "noop", phone, "outline", "calplus")}</div></div>')
    quorum = sec('c.quorum', quorum_banner(phone))
    minutes = sec('c.minutesCard', box(h2('Minutes') + '<span style="font-size: 14px">The minutes: Draft.</span>' + f'<div>{btn("Open the minutes", None, phone, href="Minutes" + PH_SUFFIX(phone) + ".dc.html")}</div>', phone))
    tabs = sec('c.tabs', tab_strip('Parts of the meeting page', phone))
    body = (sec('t.agenda', reader_agenda(phone)) + sec('t.attendance', t_attendance(phone)) + sec('t.decisions', t_decisions(phone))
            + sec('t.replies', t_replies(phone)) + sec('t.declarations', t_declarations(phone)))
    arow = lambda t, src, own: (f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 10px 12px; border-top: 1px solid var(--hover)"><span style="{CHIP}{TONES["neutral"]}; border-style: dashed">Draft</span>'
                                + f'<span style="flex: 1; min-width: 200px; display: flex; flex-direction: column; gap: 2px"><strong style="font-size: 14px; font-weight: 600">{t}</strong>{muted(src + " · " + own, 12)}</span>'
                                + btn('Edit', 'op.actionForm', True, aria=f'Edit {t}').replace('font-size: 15px', 'font-size: 13px') + '</li>')
    acts = sec('c.actions', '<section style="display: flex; flex-direction: column; gap: 8px">' + h2('Actions from this meeting')
               + muted('Every action raised at this meeting. Those from an item are also on the Decisions tab.', 13)
               + '<strong style="font-size: 14px; font-weight: 600">2 draft actions not sent</strong>'
               + sec('s.inProgress', muted('Drafts are sent to their owners once the meeting is held.', 13))
               + f'<ul style="list-style: none; margin: 0; padding: 0; {CARD}">' + arow('Restore the security cover of Meghna Agro to 120%', 'Item 5', 'Imran Hossain · by 18 Dec 2026').replace('border-top: 1px solid var(--hover)', 'border-top: 0', 1)
               + arow('Quarterly stock reports for Meghna Agro', 'Item 5', 'Head of Credit (Farhana Rahman) · by 31 Mar 2027') + '</ul>'
               + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">' + sec('s.held', btn('Send the 2 drafts to their owners', 'sentDrafts', phone, 'primary')) + btn('Add an action for the meeting', 'op.actionForm', phone, 'outline', 'plus') + '</div>'
               + sec('draftsSent', '<span role="status" style="font-size: 14px; color: var(--ok-fg)">2 actions were sent to their owners.</span>') + '</section>')
    facts = '<section style="display: flex; flex-direction: column; gap: 4px">' + h2('About this meeting') + dl([('Kind', 'Ordinary'), ('Classification', 'Confidential')], phone) + '</section>'
    guests = sec('v.officer', '<section style="display: flex; flex-direction: column; gap: 8px">' + row(h2('Guests'), sec('c.guestsOpen', btn('Add a guest', 'op.addGuest', phone, 'outline', 'userplus'))) + muted('In attendance for the whole meeting, for example the Chief Financial Officer.', 13) + muted('No guests.', 14) + '</section>')
    builder = sec('v.officer', sec('c.builder', '<section style="display: flex; flex-direction: column; gap: 6px">' + f'<div>{btn("Open the agenda builder", None, phone, "outline", "list", href="Agenda" + PH_SUFFIX(phone) + ".dc.html")}</div>' + muted('The draft agenda, the papers ready for it, the chair’s agreement and publishing.', 13) + '</section>'))
    col = f'<div style="display: flex; flex-direction: column; gap: 16px; {"" if phone else "max-width: 1000px"}">'
    return col + head + when + banners + place + reply + quorum + late + minutes + tabs + body + acts + facts + guests + builder + '</div>'

MEETING_MENUS = ['mm_' + k for k in MENUS] + ['a_' + n.split()[0].lower() + x for n, *_ in ATT + ATT_OTHERS for x in ('', 'H')] + ['i_' + n.split()[0].lower() for n, *_ in INV]
MEETING_JS = r"""
    const viewer = st.viewer || this.props.viewer || 'member';
    const v = { member: viewer === 'member', secretary: viewer === 'secretary', chair: viewer === 'chair', guest: viewer === 'guest', reader: viewer === 'reader' }; v.officer = v.secretary;
    const answers = v.member || v.chair || v.guest;
    const mk = this.props.mode || 'inPerson'; const m = { person: mk === 'inPerson', online: mk === 'online', hybrid: mk === 'hybrid' }; m.inPersonAnswer = !m.online; m.onlineAnswer = !m.person;
    const sk = this.props.state || 'scheduled'; const s = {}; ['draft', 'scheduled', 'inProgress', 'held', 'cancelled'].forEach((k) => { s[k] = k === sk; });
    const started = s.inProgress || s.held;
    const rk = st.reply || this.props.reply || 'answered'; const r = { answered: rk === 'answered', ask: rk === 'ask', stale: rk === 'stale' };
    const qk = this.props.quorum || 'met'; const q = { met: qk === 'met', lost: qk === 'lost' };
    const TABDEFS = v.officer ? [['agenda', 'Agenda']].concat(started ? [['attendance', 'Attendance'], ['decisions', 'Decisions']] : []).concat(s.draft ? [] : [['replies', 'Invitations and replies']]).concat(s.cancelled ? [] : [['declarations', 'Declarations']])
      : (v.chair && !s.cancelled ? [['agenda', 'Agenda'], ['declarations', 'Declarations']] : [['agenda', 'Agenda']]);
    const tp = this.props.tab && this.props.tab !== 'auto' ? this.props.tab : ''; let tab = (v.officer || v.chair) ? (st.tab || tp || (v.officer && s.inProgress ? 'attendance' : 'agenda')) : 'agenda'; if (!TABDEFS.some((x) => x[0] === tab)) tab = 'agenda';
    const t = {}; ['agenda', 'attendance', 'decisions', 'replies', 'declarations'].forEach((id) => { t[id] = id === tab; });
    const open = s.draft || s.scheduled || s.inProgress;
    const c = { replyCard: answers && s.scheduled, atMeeting: answers && s.inProgress, calendarOnly: v.officer && (s.scheduled || s.inProgress), quorum: v.officer && s.inProgress,
      minutesCard: v.officer && s.held, actions: v.officer && started, guestsOpen: open, builder: !s.cancelled, tabs: TABDEFS.length > 1,
      place: !v.reader, join: !v.reader && !m.person && open, late: v.chair && !!this.props.late && open,
      recused: !!this.props.recused, notRecused: !this.props.recused };
""" + menus_js(MEETING_MENUS) + dialogs_js(MEETING_DIALOGS) + r"""    const noop = () => this.setState({ menu: '' });
    const vals = Object.assign(base, { v: v, s: s, r: r, q: q, t: t, c: c, tabs: mkTabs(TABDEFS, tab, 'tab'),
      m: m, published: !s.draft, canDeclare: (s.scheduled || s.inProgress) && !v.reader, ruling: !!this.props.ruling && (s.scheduled || s.inProgress),
      histOpen: !!st.hist, toggleHist: () => this.setState({ hist: !st.hist }), lateAgreed: !!st.lateOk, agreeLate: () => this.setState({ lateOk: true }),
      saved: !!st.saved, saidYes: () => this.setState({ reply: 'answered', saved: true }), decided: () => this.setState({ toast: 'The decision is recorded.' }),
      reminded: !!st.reminded, remind: () => this.setState({ reminded: true }), draftsSent: !!st.sent, sentDrafts: () => this.setState({ sent: true }),
      mo: mo, mt: mt, dg: dg, op: op, sb: sb, al: al, fe: fe, noop: noop, ro: false });
"""
MEETING_PROPS = ('"viewer":{"editor":"enum","options":["member","secretary","chair","guest","reader"],"default":"member"},"mode":{"editor":"enum","options":["inPerson","online","hybrid"],"default":"inPerson"},'
                 '"late":{"editor":"boolean","default":false},"ruling":{"editor":"boolean","default":false},"recused":{"editor":"boolean","default":false},'
                 '"state":{"editor":"enum","options":["draft","scheduled","inProgress","held","cancelled"],"default":"scheduled"},'
                 '"tab":{"editor":"enum","options":["auto","agenda","attendance","decisions","replies","declarations"],"default":"auto"},"reply":{"editor":"enum","options":["answered","ask","stale"],"default":"answered"},'
                 '"quorum":{"editor":"enum","options":["met","lost"],"default":"met"},' + dlg_props(MEETING_DIALOGS))

# ================================================================ My meetings
MY = [  # when, name, mode, badge, agenda line, guest, reply (None: ask on the tweak), href
    ('Wed, 18 Nov 2026 · 09:00–10:30 Dhaka time', 'Management Credit Committee — MCC 12/2026', 'In person', None, 'Agenda published · 2 changes since you last looked', False, 'You said: Yes, in person'),
    ('Tue, 24 Nov 2026 · 15:00–16:30 Dhaka time', 'Asset Liability Committee — ALCO 11/2026', 'Hybrid', None, 'Agenda published', False, 'You said: Yes, online'),
    ('Thu, 3 Dec 2026 · 15:00–17:00 Dhaka time', 'Board Risk Committee — BRC 6/2026', 'Online', None, '', True, None),
]
RECENT = [('Thu, 5 Nov 2026 · 09:00–11:00 Dhaka time', 'Management Credit Committee — MCC 11/2026', 'In person', ('Held', 'ok'), 'Agenda published', False, 'You said: Yes, in person'),
          ('Tue, 27 Oct 2026 · 15:00–16:30 Dhaka time', 'Asset Liability Committee — ALCO 10/2026', 'Hybrid', ('Minutes approved', 'ok'), 'Agenda published', False, 'You said: Yes, in person')]
def meeting_card(m, phone, i):
    when, name, mode, bd, ag, guest, reply = m
    href = 'Meeting' + PH_SUFFIX(phone) + '.dc.html'
    hd = f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px"><h3 style="margin: 0; font-size: 16px; font-weight: 600">{name} · {mode}</h3>{badge(*bd) if bd else ""}</div>'
    if reply == 'stale': rep = f'<strong style="font-size: 14px; font-weight: 600">Reply again: the time changed</strong><div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Yes, in person", "noop", phone)}{btn("No, I send my apologies", "op.apologies", phone)}</div>'
    elif reply: rep = f'<span style="font-size: 14px">{reply}</span>'
    else:
        rep = (sec('g.ask', f'<strong style="font-size: 14px; font-weight: 600">Please reply</strong><div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Yes, online", "saidYes", phone)}{btn("No, I send my apologies", "op.apologies", phone)}</div>')
               + sec('g.answered', '<span style="font-size: 14px">You said: Yes, online</span>'))
    return (f'<li style="{CARD}; padding: {"14px" if phone else "16px 18px"}; display: flex; flex-direction: column; gap: 6px">'
            + f'<strong style="font-size: 14px; font-weight: 600">{when}</strong>' + hd + (muted(ag, 13) if ag else '') + (muted('You attend as a guest.', 13) if guest else '') + rep
            + f'<div style="margin-top: 4px">{btn("Open meeting", None, phone, href=href, aria=f"Open the meeting {name} on {when.split(" · ")[0]}")}</div></li>')
def my_meetings(phone):
    head = title_block('My meetings', lead('The meetings you attend, and those of the committees you run, from the last 30 days on.', phone), phone)
    mins = ('<section aria-labelledby="mm-min" style="display: flex; flex-direction: column; gap: 10px"><h2 id="mm-min" style="margin: 0; display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 600">' + svg(I['file'], 16) + 'Minutes to read</h2>'
            + f'<div style="{CARD}; padding: {"14px" if phone else "14px 18px"}; display: flex; {"flex-direction: column; gap: 8px" if phone else "align-items: center; justify-content: space-between; gap: 12px"}"><span style="display: flex; flex-direction: column; gap: 2px"><strong style="font-weight: 600">Management Credit Committee — MCC 11/2026</strong>'
            + muted('Thu, 5 Nov 2026 · 09:00–11:00 Dhaka time', 13) + '<span style="font-size: 14px">Draft minutes: your comments are asked</span></span>'
            + f'<span>{btn("Open the minutes", None, phone, "primary", href="Minutes" + PH_SUFFIX(phone) + ".dc.html", aria="Open the minutes of Management Credit Committee — MCC 11/2026")}</span></div></section>')
    ul = lambda ms: '<ul style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px">' + ''.join(meeting_card(m, phone, i) for i, m in enumerate(ms)) + '</ul>'
    coming = '<section style="display: flex; flex-direction: column; gap: 10px">' + h2('Coming up') + sec('hasRows', ul(MY)) + empty('No meetings coming up.', phone, 'noRows') + '</section>'
    recent = sec('hasRows', '<section style="display: flex; flex-direction: column; gap: 10px">' + h2('Recent') + ul(RECENT) + '</section>')
    return f'<div style="display: flex; flex-direction: column; gap: 20px; max-width: 760px">{head}' + sec('hasRows', mins) + coming + recent + '</div>'
MY_DIALOGS = {'apologies': dict(MEETING_DIALOGS['apologies'], lead='', body=NOTE300, toast='Your apologies are recorded.')}
MY_JS = r"""
    const none = !!this.props.empty;
    const gk = st.reply || this.props.reply || 'ask'; const g = { ask: gk === 'ask', answered: gk === 'answered' };
""" + dialogs_js(MY_DIALOGS) + r"""    const vals = Object.assign(base, { hasRows: !none, noRows: none, g: g, saidYes: () => this.setState({ reply: 'answered', toast: 'Your answer is saved.' }), noop: () => {},
      dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false });
"""
MY_PROPS = '"reply":{"editor":"enum","options":["ask","answered"],"default":"ask"},"empty":{"editor":"boolean","default":false},' + dlg_props(MY_DIALOGS)

# ================================================================ build (only when run: tools/committees.py imports the meeting dialogs)
if __name__ == '__main__':
    for phone in (False, True):
        sfx = PH_SUFFIX(phone)
        page(f'MyMeetings{sfx}.dc.html', 'My meetings', None, None, phone, my_meetings(phone), all_dialogs(MY_DIALOGS, phone), MY_PROPS, MY_JS, 1300)
        page(f'Meeting{sfx}.dc.html', NAME, 'Committees', f'Committees{sfx}.dc.html', phone, meeting_page(phone), all_dialogs(MEETING_DIALOGS, phone), MEETING_PROPS, MEETING_JS, 2800)

    c = proj / 'canvas.json'; d = json.loads(c.read_text())
    ROWS = [('MyMeetings', 'My meetings', 1300, 'mtMineTitle'), ('Meeting', 'A meeting: MCC 12/2026', 2800, 'mtPageTitle')]
    y = canvas_rows(d, 'committees', ROWS, 5600)
    d['notes'].setdefault('meetingsNote', {'page': 'committees', 'x': 2030, 'y': 5600, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
    d['notes']['meetingsNote']['text'] = (
        'Meetings: what is designed here\n\n'
        '• My meetings, a meeting’s page, the agenda builder, the minutes and the minutes editor. The meeting is MCC 12/2026 on 18 November, which decides CR/2026/0142; the minutes are those of MCC 11/2026, out for comments until 20 November.\n'
        '• Meeting page: `viewer` (member Farhana Rahman, secretary Nasrin Akter, the chair, a guest, a reader who is not attending), `state` (draft, scheduled, inProgress, held, cancelled), `mode` (in person, online, hybrid: the join button), `tab`, `reply` (answered, ask, stale: the meeting moved from 19 November), `quorum` (met, lost), `late` (the chair’s late papers to decide), `ruling` (a declaration waits for the chair) and `recused` (the secretary declared an interest in item 6). Members read one column: their reply, declarations, the agenda. Officers get the tabs (Agenda; Attendance and Decisions once it starts; Invitations and replies; Declarations), the quorum banner while it runs, and the ⋯ menu by state.\n'
        '• Agenda builder: `viewer` (the secretary edits; the chair reads, comments and agrees), `stage` (new, waitingChair, published, inProgress, held) and `late` (a late paper waits for the chair). Every drag is also a command in the row menu.\n'
        '• Minutes: `viewer` (member, secretary, chair) and `stage` (draft, chairReview, circulated, awaitingChair, approved) show the card each person gets. The editor is the document server, embedded, with locked item blocks; the chair’s changes are suggestions.\n'
        '• Every dialog is on the board’s `dialog` tweak, with `error` for field errors and the refusal: among them the declarations sheets (My declaration, Decide, Record the chair’s decision, Record a declaration, Withdraw), correcting an attendance entry, marking everyone who said yes as present, and correcting a decision and its history. The meeting and minutes pages use the app’s large type and 44px buttons. Papers and minutes open in the document viewer (its own board, at the bottom).\n'
        '• API: nothing new.')
    c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    print('ok', y)
