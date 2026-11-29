"""The committee pages (Committees canvas page): Committees, a committee's page, a paper, My committees. Desktop and phone.

Copy, rules and vocabularies from web/src/features/forums (ForumsPage, ForumPage and its tabs, MemberSheet, MemberDialogs,
ForumDialogs, SubmissionPage, TriageDialogs, MyForumsPage), features/meetings/MeetingsTab, features/resolutions/
ResolutionsTab and features/actions/officer/Tracker (master, 2026-11-29). The organisation's term for a committee is the
default, "committee".

The sample committee is the Management Credit Committee (MCC): chair the Managing Director (Abdul Kader), vice-chair the
Chief Risk Officer (Shirin Akter), secretary Nasrin Akter; Farhana Rahman sits on it as a member. Its next meeting is
MCC 12/2026 on Wednesday 18 November, which decides CR/2026/0142 (see the Approved memo).

Tweaks: `viewer` on the committee page (member: Farhana; secretary: Nasrin Akter; admin: forums.manage) decides the tabs,
buttons and menus as the app does; `tab`, `papers`, `meetings`, `dialog` and `error` show every state. The boards keep
Farhana's sidebar whichever viewer is chosen. Run after cm_kit changes; rewrites the boards it owns; safe to rerun.
"""
import json
from cm_kit import *

# ================================================================ data
CHAIR, SEC = 'Abdul Kader', 'Nasrin Akter'
COMMITTEES = [  # name, code, type, chair, members, warnings, active, farhana sits on it
    ('Asset Liability Committee', 'ALCO', 'Management committee', 'Abdul Kader', 9, 0, True, True),
    ('Board Audit Committee', 'BAC', 'Board committee', 'Selina Haque', 4, 0, True, False),
    ('Board Risk Committee', 'BRC', 'Board committee', 'Mostafa Kamal', 5, 0, True, False),
    ('Executive Committee', 'EXCO', 'Management committee', 'Abdul Kader', 7, 0, True, False),
    ('IT Steering Committee', 'ITSC', 'Management committee', None, 0, 0, False, False),
    ('Management Credit Committee', 'MCC', 'Management committee', 'Abdul Kader', 8, 1, True, True),
    ('Retail Credit Committee', 'RCC', 'Management committee', 'Mahmud Karim', 6, 0, True, False),
]
WARN = lambda n: f'{n} term ends soon or has ended' if n == 1 else f'{n} terms end soon or have ended'

# members in office today: id, person name, position, role, votes, alternate, term line, warning, menu items, who may act
REN, CHG, EDT, END = ('Renew term', 'op.renew', False), ('Change role', 'op.changeRole', False), ('Edit', 'op.editMember', False), ('End membership', 'op.endMembership', True)
MEMBERS = [
    ('chair', 'Abdul Kader', 'Managing Director', 'Chair', 'Yes', '—', 'Ex officio', '', [CHG, EDT, END], 'admin'),
    ('vice', 'Shirin Akter', 'Chief Risk Officer', 'Vice-chair', 'Yes', '—', 'Ex officio', '', [CHG, EDT, END], 'officer'),
    ('far', 'Farhana Rahman', None, 'Member', 'Yes', '—', '2nd term, to 30 Jun 2027', '', [REN, CHG, EDT, END], 'officer'),
    ('raf', 'Rafiq Chowdhury', None, 'Member', 'Yes', 'Karim Reza', '1st term, to 30 Jun 2027', '', [REN, CHG, EDT, END], 'officer'),
    ('mah', 'Mahmud Karim', None, 'Member', 'Yes', '—', '1st term, to 14 Dec 2026', 'Ends in 27 days', [REN, CHG, EDT, END], 'officer'),
    ('nas', 'Nasrin Akter', None, 'Secretary', 'No', '—', '1st term, to 31 Dec 2027', '', [REN, CHG, EDT, END], 'admin'),
    ('leg', 'Tasnim Ahmed', 'Head of Legal', 'Standing invitee', 'No', '—', 'Ex officio', '', [CHG, EDT, END], 'officer'),
    ('aud', 'Rashed Khan', 'Head of Internal Audit', 'Observer', 'No', '—', 'Ex officio', '', [CHG, EDT, END], 'officer'),
]
HISTORY = [  # id, name, position, role, term, from, until, state, tone, reason note, authority, menu
    ('new', 'Nusrat Jahan', None, 'Member', '1st term', '1 Dec 2026', '30 Nov 2027 (planned)', 'Starts later', 'neutral', '', 'EXCO resolution EXCO/2026/014', [EDT, ('Withdraw', 'op.withdraw', True)]),
    ('mah', 'Mahmud Karim', None, 'Member', '1st term', '15 Dec 2025', '14 Dec 2026 (planned)', 'In office', 'ok', '', 'EXCO resolution EXCO/2025/031', [REN, CHG, EDT, END]),
    ('far2', 'Farhana Rahman', None, 'Member', '2nd term', '1 Jul 2026', '30 Jun 2027 (planned)', 'In office', 'ok', '', 'EXCO resolution EXCO/2026/009', [REN, CHG, EDT, END]),
    ('raf', 'Rafiq Chowdhury', None, 'Member', '1st term', '1 Jul 2026', '30 Jun 2027 (planned)', 'In office', 'ok', '', 'EXCO resolution EXCO/2026/009', [REN, CHG, EDT, END]),
    ('kar', 'Karim Reza', None, 'Member', '1st term', '1 Jul 2025', '30 Jun 2026', 'Term ended, not renewed', 'warn', '', 'EXCO resolution EXCO/2025/018', [REN, END]),
    ('far1', 'Farhana Rahman', None, 'Member', '1st term', '1 Jul 2025', '30 Jun 2026', 'Ended: Renewed', 'neutral', '', 'EXCO resolution EXCO/2025/018', []),
    ('kam', 'Kamal Hasan', None, 'Member', '1st term', '1 Jan 2025', '31 May 2026', 'Ended: Resigned', 'neutral', 'Moved to Treasury.', 'EXCO resolution EXCO/2024/040', []),
    ('chair', 'Abdul Kader', 'Managing Director', 'Chair', '1st term', '1 Jan 2024', 'No end date', 'In office', 'ok', '', 'Board resolution of 12 December 2023', [CHG, EDT, END]),
]
MEETINGS = {  # when, times, label, title, kind, how, status, tone, officers only, menu
    'upcoming': [('Wed, 18 Nov 2026', '09:00–10:30 Dhaka time', 'MCC 12/2026', '', '', 'In person', 'Scheduled', 'ok', False, ['Edit settings…', 'Reschedule…', 'Start the meeting…', 'Cancel the meeting…']),
                 ('Wed, 16 Dec 2026', '09:00–10:30 Dhaka time', 'MCC 13/2026', '', '', 'Hybrid', 'Draft', 'neutral', True, ['Edit settings…', 'Change the date and time…', 'Schedule…', 'Discard the draft…'])],
    'past': [('Thu, 5 Nov 2026', '09:00–11:00 Dhaka time', 'MCC 11/2026', '', '', 'In person', 'Held', 'ok', False, []),
             ('Thu, 8 Oct 2026', '09:00–10:45 Dhaka time', 'MCC 10/2026', '', '', 'In person', 'Minutes approved', 'ok', False, []),
             ('Tue, 22 Sep 2026', '16:00–17:00 Dhaka time', 'MCC 9/2026', 'Liquidity of the agro portfolio', 'Special meeting', 'Online', 'Closed', 'neutral', False, [])],
    'cancelled': [('Thu, 27 Aug 2026', '09:00–10:30 Dhaka time', '', '', '', 'In person', 'Cancelled', 'danger', False, [])],
}
TRIAGE_ALL = {'Accept…': 'op.accept', 'Defer…': 'op.defer', 'Return for more information…': 'op.returnPaper', 'Decline…': 'op.decline', 'Refer to another committee…': 'op.refer', 'Edit cover sheet…': 'op.cover'}
def triage_items(status):
    out = []
    for l, hk in TRIAGE_ALL.items():
        if l == 'Accept…' and status not in ('QUEUED', 'DEFERRED'): continue
        if l == 'Defer…' and status not in ('QUEUED', 'ACCEPTED'): continue
        out.append((l, hk, l == 'Decline…'))
    return out + [('Open the paper', 'goPaper', False)]
PAPER_STATUS = {'QUEUED': ('Waiting for triage', 'warn'), 'ACCEPTED': ('Accepted', 'ok'), 'DEFERRED': ('Deferred', 'neutral'), 'DECIDED': ('Decided', 'ok'), 'RETURNED': ('Returned', 'warn')}
PAPERS = {  # id, purpose, ref, subject (None: restricted), from, waiting, flags, status
    'waiting': [('w1', 'For decision', 'CR/2026/0158', 'Limit increase for Rupali Foods', 'Tanvir Ahmed', '6 days', [('Waiting too long', 'warn')], 'QUEUED'),
                ('w2', 'For decision', None, None, 'Mahmud Karim', 'Today', [('For information only', 'neutral')], 'QUEUED')],
    'accepted': [('a1', 'For decision', 'CR/2026/0142', 'Credit line renewal for Meghna Agro', 'Imran Hossain', 'Today', [], 'ACCEPTED')],
    'deferred': [('d1', 'For discussion', 'CR/2026/0151', 'Covenant waiver: Padma Textiles', 'Sadia Islam', '13 days', [('Sent again', 'neutral')], 'DEFERRED')],
    'closed': [('c1', 'For decision', 'CR/2026/0133', 'Limit renewal: Surma Tea Estates', 'Tanvir Ahmed', '21 days', [], 'DECIDED'),
               ('c2', 'For noting', 'RSK/2026/0039', 'Annual credit risk appetite statement', 'Farhana Rahman', '30 days', [], 'RETURNED')],
}
PAPER_EMPTY = {'waiting': 'No papers are waiting for triage.', 'accepted': 'No accepted papers.', 'deferred': 'No deferred papers.', 'closed': 'No closed papers yet.'}
RESOLUTIONS = [('MCC/2026/030', 'MCC 11/2026', '3. Limit renewal: Surma Tea Estates', 'Sanctioned', 'CR/2026/0133'),
               ('MCC/2026/029', 'MCC 11/2026', '2. Restricted', 'restricted', 'restricted'),
               ('MCC/2026/028', 'MCC 10/2026', '4. Working capital line: Karnaphuli Traders', 'void', 'CR/2026/0121'),
               ('MCC/2026/027', 'MCC 10/2026', '2. Watch list review, third quarter', 'Noted', '—'),
               ('MCC/2026/026', 'MCC 10/2026', '1. Term loan: Rupsha Cold Storage', 'Sanctioned with conditions', 'CR/2026/0118')]
RAG = {'red': ('danger', 'tri'), 'amber': ('warn', 'dot'), 'green': ('ok', 'check'), 'blue': ('neutral', 'half')}
ACTIONS = [('MCC A12/2026', 'Report the security cover of Meghna Agro after the revaluation', 'MCC 11/2026, item 4', 'Farhana Rahman', '12 Nov 2026', 'red', 'Overdue'),
           ('MCC A14/2026', 'Re-run the stress test on the agro portfolio', 'Chair’s instruction of 6 November', 'Farhana Rahman', '19 Nov 2026', 'amber', 'Due soon'),
           ('MCC A13/2026', 'Confirm the funding plan for the cold-chain portfolio', 'MCC 11/2026, item 5', 'Chief Financial Officer (Rafiq Chowdhury)', '24 Nov 2026', 'amber', 'At risk'),
           ('MCC A11/2026', 'Review the watch list for the jute sector', 'MCC 11/2026, item 2', 'Shirin Akter', '4 Dec 2026', 'green', 'On track'),
           ('MCC A9/2026', 'Update the credit file checklist', 'MCC 10/2026, item 3', 'Mahmud Karim', '10 Dec 2026 (rev. 1)', 'green', 'On track'),
           ('MCC A10/2026', 'Collect the missing guarantees for Padma Textiles', 'MCC 10/2026, item 5', 'Tanvir Ahmed', '13 Nov 2026', 'blue', 'Done, to be verified')]
def rag(word, colour):
    tone, icon = RAG[colour]
    return f'<span style="{CHIP}{TONES[tone]}; gap: 5px">{svg(I[icon], 12)}{word}</span>'
MEMO = '<strong style="font-weight: 600">CR/2026/0158 Limit increase for Rupali Foods</strong>'

# ================================================================ dialogs
DATE = lambda v, phone: inp(v, phone, typ='date')
def d_member(phone):
    return '\n'.join([radios('Who', 'am-who', ['A person', 'A position, whoever holds it'], 0, phone),
        F('Person', picker('', phone), phone, req=True, err=('addMember_person', 'Choose a person from the list.')),
        F('Role', sel(['Chair', 'Vice-chair', 'Secretary', 'Member', 'Standing invitee', 'Observer'], phone, 3), phone, req=True, hint=f'<sc-if value="{h("v.secretary")}" hint-placeholder-val="{h("false")}">Only an administrator can appoint a chair or a secretary.</sc-if>'),
        check('Votes', True, phone, 'Set from the role. Change it if the charter says otherwise.'),
        F('Alternate', picker('', phone), phone, opt=True, hint='Attends and counts when the member sends apologies.'),
        pair(F('From', DATE('2026-11-17', phone), phone, req=True), F('Term ends', DATE('2027-11-16', phone), phone, hint='12 months, as the type says.'), phone),
        F('Authority', inp('', phone), phone, opt=True, hint='The decision that appointed the member, for example a Board resolution of 12 October 2026.')])
def d_edit_member(phone):
    return '\n'.join([check('Votes', True, phone, 'Set from the role. Change it if the charter says otherwise.'),
        F('Alternate', picker('', phone), phone, opt=True, hint='Attends and counts when the member sends apologies.'),
        F('Term ends', DATE('2027-06-30', phone), phone, hint='Leave it empty for no planned end.'),
        F('Authority', inp('EXCO resolution EXCO/2026/009', phone), phone, opt=True, hint='The decision that appointed the member, for example a Board resolution of 12 October 2026.')])
def d_renew(phone):
    return '\n'.join([F('New term ends', DATE('2027-12-14', phone), phone, hint='12 months, as the type says.'), F('Authority', inp('', phone), phone, opt=True, hint='The decision that appointed the member, for example a Board resolution of 12 October 2026.')])
def d_change(phone):
    return '\n'.join([F('New role', sel(['Chair', 'Vice-chair', 'Secretary', 'Standing invitee', 'Observer'], phone, 1), phone, req=True), F('First day in the new role', DATE('2026-11-17', phone), phone, req=True),
                      check('Votes', True, phone, 'Set from the role. Change it if the charter says otherwise.')])
def d_end(phone):
    return '\n'.join([F('Last day', DATE('2026-11-30', phone), phone, req=True, err=('endMembership_last', 'The end cannot be before the start.')), radios('Reason', 'em-why', ['Resigned', 'Term completed', 'Removed', 'Other'], 0, phone),
                      F('Details', area('', phone), phone, opt=True, hint='Required when the reason is Other.')])
REPORTS = ['No one', 'Asset Liability Committee (ALCO)', 'Board Audit Committee (BAC)', 'Board Risk Committee (BRC)', 'Executive Committee (EXCO)', 'Retail Credit Committee (RCC)']
CLASS = ['As the type says', 'Internal', 'Restricted', 'Confidential', 'Strictly confidential']
def names(phone, n='', s='', c='', k=None, key='newCommittee'):
    out = [F('Name', inp(n, phone), phone, req=True, err=(f'{key}_name', 'Required.')), F('Short name', inp(s, phone), phone, req=True, hint='Used where space is short, such as on a phone.'),
           F('Code', inp(c, phone, mono=True), phone, req=True, hint='Up to 10 capital letters, digits or hyphens. Meeting and resolution numbers use it.', err=(f'{key}_code', 'Use 1 to 10 capital letters, digits or hyphens.'))]
    if k is not None: out.append(F('Workflow key', inp(k, phone, mono=True), phone, req=True, hint='Workflow steps name the committee by this key. It is suggested from the name and never changes.'))
    return out
def d_new(phone):
    return '\n'.join([F('Type', sel(['Choose a type…', 'Management committee', 'Board committee'], phone, 0), phone, req=True, err=('newCommittee_type', 'Required.'))] + names(phone, k='')
                     + [F('Reports to', sel(REPORTS, phone, 0), phone, opt=True), F('Classification', sel(CLASS, phone, 0), phone, req=True)])
def d_edit(phone):
    return '\n'.join(names(phone, 'Management Credit Committee', 'Credit committee', 'MCC', key='editCommittee') + [F('Reports to', sel(REPORTS, phone, 4), phone, opt=True), F('Classification', sel(CLASS, phone, 3), phone, req=True),
                      muted('These never change: workflow key <span style="' + MONO + '">management-credit-committee</span>, type Management committee.', 12)])
def d_clone(phone):
    return '\n'.join(names(phone, k='', key='clone') + [check('Copy the current members', True, phone), F('Their membership starts on', DATE('2026-11-17', phone), phone, hint='Each starts a first term of the usual length.')])
def d_dissolve(phone):
    return '\n'.join([F('Dissolved on', DATE('2026-11-17', phone), phone, req=True), F('Reason', area('', phone), phone, req=True, err=('dissolve_reason', 'Required.'))])
def d_start(phone):
    return '\n'.join([F('Numbering period', inp('2026', phone), phone, req=True, hint='The year (2026), the financial year (FY2026-27) or ALL, as the committee type numbers them.'),
                      F('The next number to give', inp('', phone, typ='number'), phone, req=True, err=('setStart_next', 'Give a whole number from 1.'))])
REASON = lambda key, hint='The memo’s author sees this reason.': lambda phone: F('Reason', area('', phone), phone, req=True, hint=hint, err=(f'{key}_reason', 'Give a reason.'))
def d_accept(phone):
    return '\n'.join([F('Place on the agenda of', sel(['Not now: keep it in Ready for an agenda', 'Next meeting: 18 Nov 2026', 'MCC 13/2026: 16 Dec 2026'], phone, 1), phone, opt=True,
                        hint='Optional. The paper is accepted and put at the end of the section where new items land.'),
                      note('Late: papers were due on 11 Nov 2026. This goes to the chair for agreement first; it is not published or timed until the chair agrees.')])
def d_defer(phone): return '\n'.join([F('Target meeting date', DATE('2026-12-16', phone), phone, opt=True), REASON('defer')(phone)])
def d_refer(phone):
    return '\n'.join([F('Committee', sel(['Choose…', 'Asset Liability Committee (ALCO)', 'Board Risk Committee (BRC)', 'Executive Committee (EXCO)', 'Retail Credit Committee (RCC)'], phone, 0), phone, req=True, err=('refer_forum', 'Required.')), REASON('refer')(phone)])
def d_cover(phone):
    return '\n'.join([F('Purpose', sel(['For decision', 'For discussion', 'For noting'], phone, 0), phone, req=True),
                      F('Resolution sought', area('Approve the increase of the working capital limit from BDT 80,000,000 to BDT 120,000,000 for 12 months.', phone), phone, opt=True, hint='What the committee is asked to decide, in a sentence or two.'),
                      F('Presenter', picker('Tanvir Ahmed', phone), phone, opt=True),
                      F('Target meeting date', DATE('2026-11-18', phone), phone, opt=True, hint='Papers are due 5 working days before it. Late: the chair’s approval will be needed when it goes on the agenda.')])
COMMITTEE_DIALOGS = {
    'addMember': dict(title='Add a member to Management Credit Committee', lead='', body=d_member, ok='Add member', wide=True, req=['person'], refuse='This person or position already sits on the committee for part of that time.'),
    'editMember': dict(title='Edit the membership of Farhana Rahman', lead='', body=d_edit_member, ok='Save', wide=True),
    'renew': dict(title='Renew the term of Mahmud Karim', lead='Term 2 starts on 15 Dec 2026.', body=d_renew, ok='Renew', refuse='Someone else changed this in the meantime. It has been reloaded; try again.'),
    'changeRole': dict(title='Change the role of Rafiq Chowdhury', lead='The current row ends the day before and a new row starts in the new role. The term continues.', body=d_change, ok='Change role', refuse='The committee already has a chair for part of that time. End or change the current chair first.'),
    'endMembership': dict(title='End the membership of Mahmud Karim', lead='The membership stays in the history with its dates and reason.', body=d_end, ok='End membership', danger=True, req=['last'], refuse='Only an administrator can change a chair, a secretary or your own membership.'),
    'withdraw': dict(title='Withdraw the membership of Nusrat Jahan?', lead='This membership has not started. It stays in the history, marked as withdrawn.', body=lambda phone: '', ok='Withdraw', danger=True, refuse='Only a membership that has not started can be withdrawn.'),
    'editCommittee': dict(title='Edit Management Credit Committee', lead='', body=d_edit, ok='Save', wide=True, req=['name', 'code'], refuse='Another committee has this code.'),
    'clone': dict(title='Clone Management Credit Committee', lead='A new committee with the same type, classification and reporting line.', body=d_clone, ok='Clone', wide=True, req=['name', 'code'], toast='Committee created.'),
    'dissolve': dict(title='Dissolve Management Credit Committee?', lead='The committee stops taking members and items. Its members and history stay. There is no way back; clone it to start again.', body=d_dissolve, ok='Dissolve', danger=True, req=['reason']),
    'setStart': dict(title='Set the starting resolution number', lead='For going live: the first number memo gives in a year, when earlier numbers were given on paper. Once only, before the first number; you confirm with your authenticator.', body=d_start, ok='Confirm with your authenticator', req=['next'], refuse='Numbers have already been given in this period, so its starting number cannot be set.', toast='The starting number is set.'),
}
TRIAGE_DIALOGS = {
    'accept': dict(title='Accept the paper', lead=MEMO + '<br>The paper is ready for a meeting. The memo keeps waiting for the committee’s decision, and its author is told.', body=d_accept, ok='Accept and place', refuse='This paper is already on the agenda of another meeting.', toast='Accepted and placed on the agenda.'),
    'defer': dict(title='Defer the paper', lead=MEMO + '<br>The paper stays with the committee for a later meeting. The memo keeps waiting, and its author is told why.', body=d_defer, ok='Defer', req=['reason'], refuse='Someone has already dealt with this paper. The list now shows where it stands.', toast='Paper deferred.'),
    'returnPaper': dict(title='Return the memo for more information', lead=MEMO + '<br>The memo goes back to its author to complete. They see your reason on the note sheet and can send it again.', body=REASON('returnPaper', 'Say what the author must add or change.'), ok='Return to the author', req=['reason'], refuse='Someone changed this paper meanwhile. The list is up to date now; try again.', toast='Memo returned to its author.'),
    'decline': dict(title='Decline the paper', lead=MEMO + '<br>The committee will not take this paper. The memo goes back to its author with your reason.', body=REASON('decline'), ok='Decline', danger=True, req=['reason'], toast='Paper declined.'),
    'refer': dict(title='Refer to another committee', lead=MEMO + '<br>The paper moves to the committee you choose, with your reason. The memo keeps waiting for a decision there.', body=d_refer, ok='Refer', req=['forum', 'reason'], refuse='This committee does not exist or is dissolved.', toast='Paper referred.'),
    'cover': dict(title='Cover sheet', lead='What the meeting sees about this paper. Nothing here changes the memo.', body=d_cover, ok='Save', wide=True, toast='Cover sheet saved.'),
}
# ================================================================ Committees (list)
def committees_list(phone):
    act = sec('v.admin', btn('New committee', 'op.newCommittee', phone, 'primary', 'plus'))
    head = title_block('Committees', lead('Each committee you may see, with its chair and how many members it has today. Sitting on a committee is what lets you see it.', phone), phone, act)
    def rows(admin):
        out = []
        for n, code, typ, chair, mem, warn, active, mine in COMMITTEES:
            if not admin and not mine: continue
            href = 'Committee' + PH_SUFFIX(phone) + '.dc.html'
            st = badge('Active', 'ok') if active else badge('Dissolved', 'neutral')
            wb = (' ' + badge(WARN(warn), 'warn')) if warn else ''
            if phone:
                out.append(stack(f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px">{a(n, href)}{st}</span>', muted(f'<span style="{MONO}">{code}</span> · {typ}', 12),
                                 muted(f'Chair: {chair or "None"} · {mem} members', 12) + (f'<span>{badge(WARN(warn), "warn")}</span>' if warn else '')) + svg(I['right'], 16, ' style="color: var(--muted-fg); margin-top: 4px"'))
            else:
                out.append([a(n, href), f'<span style="{MONO}; font-size: 13px">{code}</span>', typ, chair or muted('None', 14), f'<span style="font-variant-numeric: tabular-nums">{mem}</span>{wb}', st])
        return out
    def block(admin):
        r = rows(admin)
        return plist('Committees you may see', r) if phone else table('Committees you may see', [('Name', '', False), ('Code', '90px', False), ('Type', '200px', False), ('Chair', '170px', False), ('Members', '240px', False), ('Status', '110px', False)], r)
    body = head + sec('hasRows', sec('v.member', block(False)) + sec('v.admin', block(True))) + empty('There is nothing to show yet. A committee appears here when you sit on it.', phone, 'noRows')
    return body
LIST_DIALOGS = {'newCommittee': dict(title='New committee', lead='', body=d_new, ok='Create', wide=True, req=['type', 'name', 'code'], refuse='Another committee has this key.', toast='Committee created.')}
LIST_JS = r"""
    const viewer = st.viewer || this.props.viewer || 'member';
    const v = { member: viewer === 'member', admin: viewer === 'admin' };
    const none = !!this.props.empty;
""" + dialogs_js(LIST_DIALOGS) + """    const vals = Object.assign(base, { v: v, hasRows: !none, noRows: none, dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false });
"""
LIST_PROPS = '"viewer":{"editor":"enum","options":["member","admin"],"default":"member"},"empty":{"editor":"boolean","default":false},' + dlg_props(LIST_DIALOGS)

# ================================================================ a committee's page
def committee_page(phone):
    acts = (btn('Decisions of this committee', None, phone, 'outline', 'scroll', href='Decisions' + PH_SUFFIX(phone) + '.dc.html')
            + sec('v.officer', btn('Add member', 'op.addMember', phone, 'primary', 'userplus'))
            + sec('v.admin', row_menu('more', 'More actions', [('Clone', 'op.clone', False), ('Edit', 'op.editCommittee', False), ('Dissolve', 'op.dissolve', True)], phone)))
    meta = (f'<div style="display: flex; flex-direction: column; gap: 2px; font-size: {"13px" if phone else "14px"}; color: var(--muted-fg)"><span>Management committee · Confidential · Reports to: Executive Committee</span><span>Secretary: {SEC}</span></div>')
    head = title_block('Management Credit Committee (MCC)', meta, phone, acts, badge('Active', 'ok'), back=('Back to Committees', 'Committees' + PH_SUFFIX(phone) + '.dc.html'))
    tabs = tab_strip('Parts of the committee page', phone)
    return head + tabs + ''.join(sec('t.' + k, fn(phone)) for k, fn in (('members', t_members), ('meetings', t_meetings), ('submissions', t_submissions), ('resolutions', t_resolutions), ('actions', t_actions), ('history', t_history), ('policy', t_policy)))

def name_cell(name, position, phone=False):
    if position: return f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 500">{position}</span>{muted("Now: " + name, 12)}</span>'
    return f'<span style="font-weight: 500">{name}</span>'
def menu_cell(mid, label, items, who, phone):
    m = row_menu(mid, label, items, phone)
    return sec('v.admin' if who == 'admin' else 'v.officer', m)
def t_members(phone):
    top = (f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px">'
           f'<div style="display: flex; flex-direction: column; gap: 6px; {"width: 100%" if phone else "width: 180px"}"><label for="mb-on" style="font-size: 13px; font-weight: 500">Members on</label>{inp("2026-11-17", phone, "mb-on", "date")}</div>'
           f'<div style="display: flex; flex-direction: column; gap: 2px; text-align: {"left" if phone else "right"}; max-width: 560px"><strong style="font-weight: 600">Quorum today: 3 of 5 voting members</strong>{muted("More than half of the voting members in office, and never fewer than 3, including the chair or a vice-chair.")}</div></div>')
    if phone:
        items = [stack(name_cell(n, pos), muted(f'{role} · {"votes" if votes == "Yes" else "does not vote"}' + (f' · alternate {alt}' if alt != '—' else ''), 12), muted(term, 12) + (f'<span style="font-size: 12px; font-weight: 500; color: var(--warn-fg)">{w}</span>' if w else ''))
                 + menu_cell('m_' + i, f'Actions for {pos or n}', items_, who, True) for i, n, pos, role, votes, alt, term, w, items_, who in MEMBERS]
        return top + plist('Members on 17 Nov 2026', items)
    rows = [[name_cell(n, pos), role, votes, '—', alt, f'<span style="display: flex; flex-direction: column; gap: 2px"><span>{term}</span>' + (f'<span style="font-size: 12px; font-weight: 500; color: var(--warn-fg)">{w}</span>' if w else '') + '</span>',
             menu_cell('m_' + i, f'Actions for {pos or n}', items_, who, False)] for i, n, pos, role, votes, alt, term, w, items_, who in MEMBERS]
    return top + table('Members on 17 Nov 2026', [('Name', '', False), ('Role', '140px', False), ('Votes', '70px', False), ('Attributes', '100px', False), ('Alternate', '130px', False), ('Term', '210px', False), ('Actions', '48px', True)], rows, 900)
def t_meetings(phone):
    top = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px">{toggles("Which meetings", "meetTabs", phone)}'
           + sec('v.officer', btn('Schedule a meeting', 'op.scheduleMeeting', phone, 'primary', 'calplus')) + '</div>')
    out = top
    for k, rows in MEETINGS.items():
        items, trs = [], []
        for when, times, label, title, kind, how, status, tone, offi, menu in rows:
            name = label or 'Management Credit Committee'
            mcell = f'<span style="display: flex; flex-direction: column; gap: 2px">{a(name, "Meeting" + PH_SUFFIX(phone) + ".dc.html")}' + (muted(title, 12) if title else '') + (muted(kind, 12) if kind else '') + '</span>'
            menu_html = sec('v.officer', row_menu('mt_' + label.replace(' ', '').replace('/', ''), f'Actions for {name}', [(x, ROW_OPS.get((label, x), 'noop'), x.startswith(('Cancel', 'Discard'))) for x in menu], phone)) if menu else ''
            if phone:
                it = stack(mcell, muted(f'{when} · {times}', 12), f'<span style="display: flex; gap: 6px; align-items: center">{badge(status, tone)}{muted(how, 12)}</span>') + menu_html
                items.append(sec('v.officer', it) if offi else it)
            else:
                tr = [f'<span style="display: flex; flex-direction: column; gap: 2px"><strong style="font-weight: 600">{when}</strong>{muted(times, 12)}</span>', mcell, how, badge(status, tone), menu_html]
                trs.append((tr, offi))
        more = btn('Show earlier meetings' if k == 'past' else 'Show more meetings', 'noop', phone)
        if phone:
            body = plist('Meetings of Management Credit Committee', items) + f'<div style="display: flex; justify-content: center; padding-top: 4px">{more}</div>'
        else:
            # officer-only rows are wrapped so members never see drafts
            tbl = table('Meetings of Management Credit Committee', [('Date', '220px', False), ('Meeting', '', False), ('How', '120px', False), ('Status', '160px', False), ('Actions', '48px', True)], [r for r, o in trs], 820)
            for (r, o) in trs:
                if o:
                    cell0 = r[0]
                    i = tbl.index(cell0); j0 = tbl.rfind('<tr class="lrow"', 0, i); j1 = tbl.index('</tr>', i) + 5
                    tbl = tbl[:j0] + sec('v.officer', tbl[j0:j1]) + tbl[j1:]
            body = tbl + f'<div style="display: flex; justify-content: flex-end">{more}</div>'
        out += sec('mf.' + k, body)
    return out
def t_submissions(phone):
    out = toggles('Show', 'paperTabs', phone)
    for k, rows in PAPERS.items():
        items, trs = [], []
        for pid, purpose, ref, subj, frm, wait, flags, status in rows:
            memo = (f'<span style="display: flex; flex-direction: column; gap: 2px"><a href="Paper{PH_SUFFIX(phone)}.dc.html" style="{MONO}; font-size: 13px; font-weight: 600; color: var(--fg); text-decoration: none">{ref}</a><a href="Paper{PH_SUFFIX(phone)}.dc.html" style="color: var(--fg); text-decoration: none">{subj}</a></span>'
                    if ref else f'<span style="display: flex; flex-direction: column; gap: 2px"><strong style="font-weight: 600">Restricted</strong>{muted("You are not cleared to read this memo.", 12)}</span>')
            fl = ' '.join(badge(t, tone) for t, tone in flags) or muted('—', 14)
            sl, stn = PAPER_STATUS[status]
            open_ = status in ('QUEUED', 'ACCEPTED', 'DEFERRED')
            tri = row_menu('p_' + pid, f'Triage {ref or "Restricted"}', triage_items(status), phone) if open_ else btn('Open the paper', None, phone, href='Paper' + PH_SUFFIX(phone) + '.dc.html')
            if not phone and open_:
                tri = tri.replace(f'width: 28px; height: 28px; border: 0; border-radius: 6px; background: transparent; color: var(--text-3); cursor: pointer">{svg(I["dots"], 16)}',
                                  f'height: 32px; padding: 0 10px; gap: 6px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 13px; font-weight: 500; cursor: pointer">Triage{svg(I["chev"], 14)}', 1)
            if phone:
                items.append(stack(muted(purpose, 12), memo, muted(f'From {frm} · waiting {wait.lower() if wait == "Today" else wait}', 12), f'<span style="display: flex; flex-wrap: wrap; gap: 6px">{badge(sl, stn)}{" ".join(badge(t, tone) for t, tone in flags)}</span>') + tri)
            else:
                trs.append([purpose, memo, frm, wait, fl, badge(sl, stn), tri])
        if phone: body = plist('Papers sent to Management Credit Committee', items)
        else: body = table('Papers sent to Management Credit Committee', [('Purpose', '130px', False), ('Memo', '', False), ('From', '140px', False), ('Waiting', '90px', False), ('Flags', '180px', False), ('Status', '150px', False), ('Actions', '120px', True)], trs, 980)
        out += sec('pf.' + k, sec('hasPapers', body) + empty(PAPER_EMPTY[k], phone, 'noPapers'))
    return out
def t_resolutions(phone):
    ctrls = (f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px"><div style="display: flex; flex-direction: column; gap: 6px; width: 120px"><label style="font-size: 13px; font-weight: 500">Year</label>{sel(["2026", "2025"], phone)}</div>'
             + btn('Check the register', 'checkReg', phone) + sec('v.admin', btn('Set the starting resolution number…', 'op.setStart', phone)) + '</div>')
    head = (f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px"><div style="display: flex; flex-direction: column; gap: 2px"><h2 style="margin: 0; font-size: 16px; font-weight: 600">Management Credit Committee — Resolutions</h2>'
            f'{muted("Every resolution of this committee in number order, the latest first. A void number is never given again.")}</div>{ctrls}</div>')
    chk = sec('checked', f'<div role="status" style="padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle); font-size: 13px">MCC/2026/001 to MCC/2026/030 are all accounted for (29 in force, 1 void).</div>')
    items, trs = [], []
    for num, meet, item, outc, memo in RESOLUTIONS:
        n = f'<a href="Resolution{PH_SUFFIX(phone)}.dc.html" style="{MONO}; font-size: 13px; font-weight: 600; color: var(--fg); text-decoration: none">{num}</a>'
        o = (f'<span style="display: flex; flex-direction: column; gap: 4px; align-items: flex-start">{badge("Void", "neutral")}{muted("Void: numbered twice by mistake", 12)}</span>' if outc == 'void'
             else (muted('Restricted', 14) if outc == 'restricted' else outc))
        mm = muted('Restricted', 14) if memo == 'restricted' else (memo if memo == '—' else f'<a href="Approved{PH_SUFFIX(phone)}.dc.html" style="{MONO}; font-size: 13px; color: var(--fg)">{memo}</a>')
        mt = a(meet, 'Meeting' + PH_SUFFIX(phone) + '.dc.html', weight=400)
        if phone: items.append(stack(n, f'<span style="font-size: 14px">{item.replace("2. Restricted", "2 · Restricted")}</span>', muted(f'{meet}', 12), f'<span style="font-size: 13px">{o if outc not in ("void",) else ""}</span>' if outc not in ('void',) else o))
        else: trs.append([n, mt, item.replace('2. Restricted', '2. ' + muted('Restricted', 14)), o, mm])
    lst = plist('Resolutions of Management Credit Committee', items) if phone else table('Resolutions of Management Credit Committee', [('Number', '150px', False), ('Meeting', '130px', False), ('Item', '', False), ('Outcome', '220px', False), ('Memo', '140px', False)], trs, 860)
    return head + chk + lst + f'<div style="display: flex; justify-content: {"center" if phone else "flex-end"}">{btn("Show more", "noop", phone)}</div>'
def t_actions(phone):
    head = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px"><h2 style="margin: 0; font-size: 16px; font-weight: 600">Management Credit Committee — Actions</h2>'
            + sec('v.officer', f'<span style="display: flex; gap: 8px">{btn("New action", "op.newAction", phone, "primary", "plus")}{btn("Export", "noop", phone, "outline", "download")}</span>') + '</div>')
    lab = lambda l, c, w='': f'<div style="display: flex; flex-direction: column; gap: 6px; min-width: 0{"; width: " + w if w and not phone else ""}"><label style="font-size: 13px; font-weight: 500">{l}</label>{c}</div>'
    filt = (f'<fieldset style="margin: 0; padding: 0; border: 0; display: {"grid; grid-template-columns: 1fr 1fr" if phone else "flex; flex-wrap: wrap; align-items: flex-end"}; gap: 10px"><legend style="{SR}">Filters</legend>'
            + lab('Status', sel(['Open', 'All', 'Drafts', 'Done, to be verified', 'Closed', 'Cancelled'], phone), '150px') + lab('Colour', sel(['All', 'Overdue', 'Red', 'Amber', 'Green', 'To verify'], phone), '130px')
            + lab('Owner', sel(['Anyone', 'A person', 'A position'], phone), '140px') + lab('Meeting', sel(['Any', 'MCC 11/2026', 'MCC 10/2026'], phone), '150px')
            + lab('Search actions', inp('', phone, typ='search', ph='Words in the action…'), '220px') + lab('Sort by', sel(['Due date', 'Latest update', 'Reference'], phone), '140px') + '</fieldset>')
    pill = lambda t, colour: f'<button type="button" aria-pressed="false" style="display: inline-flex; align-items: center; gap: 6px; height: {"40px" if phone else "30px"}; padding: 0 12px; border-radius: 15px; {TONES[RAG[colour][0]]}; font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer">{svg(I[RAG[colour][1]], 12)}{t}</button>'
    totals = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px"><div role="group" aria-label="Totals" style="display: flex; flex-wrap: wrap; gap: 8px">'
              + pill('Overdue or off track: 1', 'red') + pill('Due soon or at risk: 2', 'amber') + pill('On track: 2', 'green') + pill('To verify: 1', 'blue') + '</div>'
              + sec('v.officer', sec('notAsked', btn('Ask owners for an update', 'askOwners', phone)) + sec('asked', muted('Owners were asked for an update today. You can ask again tomorrow.'))) + '</div>'
              + f'<div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px">{muted("Closed or cancelled: 14 · Drafts: 1")}<span role="status" style="font-size: 13px; color: var(--muted-fg)">6 actions match.</span></div>')
    items, trs = [], []
    for ref, title, src, owner, due, colour, word in ACTIONS:
        r = f'<a href="Action{PH_SUFFIX(phone)}.dc.html" style="{MONO}; font-size: 13px; font-weight: 600; color: var(--fg); text-decoration: none">{ref}</a>'
        if phone: items.append(stack(f'<span>{rag(word, colour)}</span>', f'<span>{r} <span style="font-weight: 500">{title}</span></span>', muted(f'{owner} · due {due}', 12), muted(src, 12)))
        else: trs.append([r, f'<span style="display: flex; flex-direction: column; gap: 2px"><span>{title}</span>{muted(src, 12)}</span>', owner, due, rag(word, colour)])
    lst = plist('Actions of Management Credit Committee', items) if phone else table('Actions of Management Credit Committee', [('Ref', '130px', False), ('Action', '', False), ('Owner', '220px', False), ('Due', '150px', False), ('Status', '190px', False)], trs, 900)
    key = (f'<div style="display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--muted-fg)"><span style="font-weight: 600; color: var(--text-2)">Key</span><span style="display: flex; flex-wrap: wrap; gap: 6px 16px">'
           + ''.join(f'<span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="{CHIP}{TONES[RAG[c][0]]}; padding: 0 5px">{svg(I[RAG[c][1]], 12)}</span>{t}</span>' for c, w, t in (('red', 'Overdue', 'Overdue or off track'), ('amber', 'Due soon', 'Due within 3 working days, at risk, or no recent update'), ('green', 'On track', 'On track'), ('blue', 'To verify', 'Done, to be verified')))
           + '</span><span>This committee: amber when due within 3 working days, at risk, or with no update for 10 working days.</span></div>')
    return head + filt + totals + lst + f'<div style="display: flex; justify-content: {"center" if phone else "flex-end"}">{btn("Show more", "noop", phone)}</div>' + key
def t_history(phone):
    top = muted('Every term of office, newest first. Renewing a term or changing a role adds a row; ending a membership keeps its row. Nothing is deleted.', 14)
    items, trs = [], []
    for i, n, pos, role, term, frm, until, state, tone, nt, auth, menu in HISTORY:
        now = f'<span style="display: flex; flex-direction: column; gap: 3px; align-items: flex-start">{badge(state, tone)}' + (muted(nt, 12) if nt else '') + '</span>'
        m = sec('v.officer', row_menu('h_' + i, f'Actions for {pos or n}', menu, phone)) if menu else ''
        if phone: items.append(stack(name_cell(n, pos), muted(f'{role} · {term} · {frm} – {until}', 12), f'<span>{now}</span>', muted(auth, 12)) + m)
        else: trs.append([name_cell(n, pos), role, term, frm, until, now, muted(auth, 13), m])
    lst = plist('Every term of office of Management Credit Committee', items) if phone else table('Every term of office of Management Credit Committee', [('Name', '', False), ('Role', '110px', False), ('Term', '80px', False), ('From', '110px', False), ('Until', '170px', False), ('Now', '190px', False), ('Authority', '200px', False), ('Actions', '48px', True)], trs, 1040)
    return top + lst
def t_policy(phone):
    hh = lambda t: f'<h2 style="margin: 8px 0 0; font-size: 15px; font-weight: 600">{t}</h2>'
    ul = lambda items: '<ul style="margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 14px; color: var(--text-2)">' + ''.join(f'<li>{x}</li>' for x in items) + '</ul>'
    return (f'<div style="display: flex; flex-direction: column; gap: 10px; max-width: 760px">'
            + f'<p style="margin: 0; font-size: 13px; color: var(--muted-fg)">The policy of the type “Management committee”, version 3. It is shown here to read only. ' + sec('v.admin', f'<a href="CommitteeType{PH_SUFFIX(phone)}.dc.html" style="color: var(--fg)">Open the committee type</a>') + '</p>'
            + '<p style="margin: 0; font-size: 14px">Committees of senior management that decide within the limits the Board delegates to them.</p>'
            + hh('Quorum') + f'<div style="{CARD}; padding: 12px 14px; font-size: 14px">More than half of the voting members in office, and never fewer than 3, including the chair or a vice-chair.</div>'
            + ul(['Alternates count for the member they replace, for the number of members only.', 'Members attending remotely count.', 'Members with a conflict on an item do not count for that item.'])
            + hh('Outcomes') + ul([f'{l} ({m})' + (' ' + muted('Numbered as a resolution', 13) if r else '') for l, m, r in (('Sanctioned', 'Approved', True), ('Sanctioned with conditions', 'Approved with conditions', True), ('Declined', 'Rejected', True), ('Deferred', 'Deferred', False), ('Sent back', 'Returned for more information', False), ('Noted', 'Noted', False))])
            + hh('Terms') + ul(['A term usually lasts 12 months.', 'At most 3 terms in a row; renewing beyond it warns, never blocks.', 'The secretary is reminded 60 and 30 days before a term ends.'])
            + hh('Papers for meetings') + '<p style="margin: 0; font-size: 14px; color: var(--text-2)">Papers are due 5 working days before it. Late: the chair’s approval will be needed when it goes on the agenda.</p></div>')

def d_schedule(phone):
    times = (f'<div style="display: grid; grid-template-columns: {"1fr 1fr" if phone else "1.4fr 1fr 1fr"}; gap: 12px">' + F('Date', DATE('2026-12-16', phone), phone, req=True, err=('scheduleMeeting_date', 'Fill this in.'))
             + F('From', inp('09:00', phone, typ='time'), phone, req=True) + F('To', inp('10:30', phone, typ='time'), phone, req=True) + '</div>')
    tz = F('Time zone', picker('Your organisation’s time zone', phone, ''), phone, hint='Search by city. Without a choice, your organisation’s time zone is used.')
    return '\n'.join([radios('Kind of meeting', 'sm-kind', ['Ordinary', 'Special'], 0, phone),
        F('Title', inp('', phone), phone, opt=True, hint='For example “Strategy day”. Without a title, the committee’s name is shown.'), times, check('Ends on another day', False, phone), tz,
        radios('How', 'sm-how', ['In person', 'Online', 'Both (hybrid)'], 0, phone),
        F('Where', inp('Board room, 7th floor, Head Office', phone), phone, req=True, hint='For example “Board Room, Level 12, Head Office”.'),
        F('Classification', sel(['The committee’s level (Confidential)', 'Strictly confidential'], phone, 0), phone, req=True, hint='Not lower than the committee’s level, and not higher than your own clearance.'),
        F('Guests', picker('', phone), phone, opt=True, hint='In attendance for the whole meeting, for example the Chief Financial Officer.')])
def d_new_action(phone):
    owner = ('<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; font-size: 14px; font-weight: 500">Owner</legend>'
             + radios('', 'na-kind', ['A person', 'A position'], 1, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '')
             + F('Who', picker('', phone, 'Type at least two letters of a name or title.'), phone, hint='Anyone in the organisation cleared for the action’s level. A position follows whoever holds it.') + '</fieldset>')
    due = ('<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; font-size: 14px; font-weight: 500">Due</legend>'
           + radios('', 'na-due', ['By the next meeting (18 Nov 2026)', 'On a date'], 0, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '') + muted('Due 18 Nov 2026.', 12) + '</fieldset>')
    return '\n'.join([F('What is to be done', inp('', phone), phone, req=True, err=('newAction_title', 'Say what is to be done.')), F('Details', area('', phone, rows=3), phone, opt=True),
        F('What the owner is told', area('', phone, rows=3), phone, opt=True, hint='The owner will see this text. They will not see the item’s papers or the discussion.'),
        F('Where it comes from', inp('', phone), phone, opt=True, hint='For example: Chair’s instruction of 3 December.'), owner,
        F('Also involved', picker('', phone, 'Find a person to add'), phone, opt=True, hint='Up to 5 people. They can post updates; only the owner marks it as done.'),
        due, radios('Priority', 'na-pri', ['Normal', 'High'], 0, phone),
        F('Level', sel(['As its source (the item or the meeting)', 'Confidential', 'Strictly confidential'], phone, 0), phone, hint='An action is never below its source’s level. A higher level keeps it from people not cleared for it.')])
OFFICER_DIALOGS = {
    'scheduleMeeting': dict(title='New meeting of Management Credit Committee', lead='Save as draft: only the secretaries and the chair see it. Schedule: the members see the date, the place and the link.', body=d_schedule, ok='Schedule', second=('Save as draft', 'savedDraft'), wide=True, req=['date'],
                            refuse='The committee’s type has no published version yet. Ask an administrator to publish it.', toast='Meeting scheduled. The members can see it now.'),
    'newAction': dict(title='New action for the Management Credit Committee', lead='', body=d_new_action, ok='Save and send to the owner', second=('Save as draft', 'savedDraft'), wide=True, req=['title'],
                      refuse='Someone changed this action meanwhile. It has been reloaded: check it and try again.', toast='MCC A15/2026 was sent to its owner.'),
}
# the Meetings tab's row menus open the meeting's own dialogs (tools/meetings.py): MCC 12/2026 is scheduled, MCC 13/2026 a draft
from meetings import MEETING_DIALOGS as _MD
def _for13(spec): return dict(spec, title=spec['title'].replace('MCC 12/2026', 'MCC 13/2026'))
MEETING_ROW_DIALOGS = {'editSettings': _MD['editSettings'], 'reschedule': _MD['reschedule'], 'start': _MD['start'], 'cancel': _MD['cancel'],
                       'editSettings13': _for13(_MD['editSettings']), 'changeDate13': _for13(_MD['changeDate']), 'schedule13': _for13(_MD['schedule']), 'discard': _MD['discard']}
ROW_OPS = {('MCC 12/2026', 'Edit settings…'): 'op.editSettings', ('MCC 12/2026', 'Reschedule…'): 'op.reschedule', ('MCC 12/2026', 'Start the meeting…'): 'op.start', ('MCC 12/2026', 'Cancel the meeting…'): 'op.cancel',
           ('MCC 13/2026', 'Edit settings…'): 'op.editSettings13', ('MCC 13/2026', 'Change the date and time…'): 'op.changeDate13', ('MCC 13/2026', 'Schedule…'): 'op.schedule13', ('MCC 13/2026', 'Discard the draft…'): 'op.discard'}
PAGE_DIALOGS = dict(COMMITTEE_DIALOGS, **TRIAGE_DIALOGS, **OFFICER_DIALOGS, **MEETING_ROW_DIALOGS)
MENU_IDS = (['more'] + ['m_' + m[0] for m in MEMBERS] + ['h_' + x[0] for x in HISTORY] + ['mt_' + r[2].replace(' ', '').replace('/', '') for rows in MEETINGS.values() for r in rows if r[9]]
            + ['p_' + p[0] for rows in PAPERS.values() for p in rows])
PAGE_JS = r"""
    const viewer = st.viewer || this.props.viewer || 'member';
    const v = { member: viewer === 'member', secretary: viewer === 'secretary', admin: viewer === 'admin' }; v.officer = v.secretary || v.admin;
    const TABDEFS = [['members', 'Members'], ['meetings', 'Meetings']].concat(v.officer ? [['submissions', 'Submissions (4)'], ['resolutions', 'Resolutions']] : []).concat([['actions', 'Actions'], ['history', 'History'], ['policy', 'Policy']]);
    let tab = st.tab || this.props.tab || 'members'; if (!TABDEFS.some((x) => x[0] === tab)) tab = 'members';
    const t = {}; ['members', 'meetings', 'submissions', 'resolutions', 'actions', 'history', 'policy'].forEach((id) => { t[id] = id === tab && TABDEFS.some((x) => x[0] === id); });
    const pfk = st.pf || this.props.papers || 'waiting'; const pf = { waiting: pfk === 'waiting', accepted: pfk === 'accepted', deferred: pfk === 'deferred', closed: pfk === 'closed' };
    const mfk = st.mf || this.props.meetings || 'upcoming'; const mf = { upcoming: mfk === 'upcoming', past: mfk === 'past', cancelled: mfk === 'cancelled' };
    const noPapers = !!this.props.empty;
""" + menus_js(MENU_IDS) + dialogs_js(PAGE_DIALOGS) + r"""    const noop = () => this.setState({ menu: '' });
    const vals = Object.assign(base, { v: v, t: t, tabs: mkTabs(TABDEFS, tab, 'tab'), pf: pf, mf: mf,
      paperTabs: mkToggles([['waiting', 'Waiting (2)'], ['accepted', 'Accepted (1)'], ['deferred', 'Deferred (1)'], ['closed', 'Closed']], pfk, 'pf'),
      meetTabs: mkToggles([['upcoming', 'Upcoming'], ['past', 'Past'], ['cancelled', 'Cancelled']], mfk, 'mf'),
      hasPapers: !noPapers, noPapers: noPapers, checked: !!st.checked, checkReg: () => this.setState({ checked: true }),
      asked: !!st.asked, notAsked: !st.asked, askOwners: () => this.setState({ asked: true, toast: '3 owners were asked for an update.' }),
      savedDraft: () => this.setState({ dlg: '', toast: 'Saved as a draft.' }), mo: mo, mt: mt, dg: dg, op: op, sb: sb, al: al, fe: fe, noop: noop, goPaper: noop, ro: false });
"""
PAGE_PROPS = ('"viewer":{"editor":"enum","options":["member","secretary","admin"],"default":"member"},"tab":{"editor":"enum","options":["members","meetings","submissions","resolutions","actions","history","policy"],"default":"members"},'
              '"papers":{"editor":"enum","options":["waiting","accepted","deferred","closed"],"default":"waiting"},"meetings":{"editor":"enum","options":["upcoming","past","cancelled"],"default":"upcoming"},"empty":{"editor":"boolean","default":false},' + dlg_props(PAGE_DIALOGS))

# ================================================================ a paper
EVENTS = {
    'sent': ('11 Nov 2026', 'Sent to the Management Credit Committee', ''),
    'accepted': ('12 Nov 2026', 'Accepted for the meeting of 18 Nov 2026', 'by Nasrin Akter'),
    'deferred': ('12 Nov 2026', 'Deferred to 16 Dec 2026: The valuation report on the new warehouse is not ready yet.', 'by Nasrin Akter'),
    'returned': ('12 Nov 2026', 'Returned: Add the cash-flow projection for the next 12 months.', 'by Nasrin Akter'),
    'decided': ('18 Nov 2026', 'Decided: approved with conditions', ''),
}
TIMELINES = {'queued': ['sent'], 'accepted': ['sent', 'accepted'], 'deferred': ['sent', 'deferred'], 'decided': ['sent', 'accepted', 'decided'], 'returned': ['sent', 'returned']}
NEXT = {'queued': 'Next: the secretary looks at the paper', 'accepted': 'Next: decided at a meeting', 'deferred': 'Next: considered at a later meeting'}
STATUS_OF = {'queued': 'QUEUED', 'accepted': 'ACCEPTED', 'deferred': 'DEFERRED', 'decided': 'DECIDED', 'returned': 'RETURNED'}
def paper_page(phone):
    badges = ''.join(sec('s.' + k, badge(*PAPER_STATUS[STATUS_OF[k]])) for k in TIMELINES)
    head = title_block('Paper for Management Credit Committee', lead('CR/2026/0158 Limit increase for Rupali Foods', phone), phone, '', badges)
    back = sec('v.officer', f'<a href="Committee{PH_SUFFIX(phone)}.dc.html" style="align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; {"min-height: 44px; margin: -12px 0 -8px; " if phone else ""}font-size: 13px; color: var(--muted-fg); text-decoration: none">{svg(I["back"], 14)}All papers of the committee</a>')
    row = lambda k, vv, first=False: f'<div style="display: {"flex; flex-direction: column; gap: 2px" if phone else "grid; grid-template-columns: 200px 1fr; gap: 12px"}; padding: 10px 14px; {"" if first else "border-top: 1px solid var(--hover)"}"><dt style="font-size: 13px; color: var(--muted-fg)">{k}</dt><dd style="margin: 0; font-size: 14px">{vv}</dd></div>'
    dl = (f'<dl style="margin: 0; {CARD}">' + row('Memo', f'<a href="Memo{PH_SUFFIX(phone)}.dc.html" style="color: var(--fg)">Open the memo</a>', True) + row('Purpose', 'For decision') + row('Sent by', 'Tanvir Ahmed')
          + row('Presenter', 'Tanvir Ahmed') + row('Target meeting date', '18 Nov 2026') + row('Resolution sought', 'Approve the increase of the working capital limit from BDT 80,000,000 to BDT 120,000,000 for 12 months.') + '</dl>')
    dot = lambda done: f'<span aria-hidden="true" style="flex-shrink: 0; width: 9px; height: 9px; margin-top: 6px; border-radius: 50%; {"background: var(--primary)" if done else "border: 1.5px solid var(--border-strong); box-sizing: border-box"}"></span>'
    ev = lambda k: f'<li style="display: flex; gap: 10px">{dot(True)}<span style="display: flex; flex-direction: column; gap: 2px"><strong style="font-weight: 600; font-size: 13px">{EVENTS[k][0]}</strong><span style="font-size: 14px">{EVENTS[k][1]}</span>' + (muted(EVENTS[k][2], 12) if EVENTS[k][2] else '') + '</span></li>'
    tl = ''.join(sec('s.' + k, ''.join(ev(e) for e in seq) + (f'<li style="display: flex; gap: 10px">{dot(False)}<span style="font-size: 14px; color: var(--muted-fg)">{NEXT[k]}</span></li>' if k in NEXT else '')) for k, seq in TIMELINES.items())
    timeline = f'<ol aria-label="What has happened to the paper" style="list-style: none; margin: 0; padding: 14px 16px; {CARD}; display: flex; flex-direction: column; gap: 12px">{tl}</ol>'
    def toolbar(status):
        items = triage_items(STATUS_OF[status])[:-1]
        bs = [btn(l.replace('…', '') + '…', hk, phone, 'primary' if l == 'Accept…' else ('danger' if l == 'Decline…' else 'outline')) for l, hk, d in items]
        return f'<div role="toolbar" aria-label="Actions" style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "flex-wrap: wrap"}; gap: 8px">{"".join(bs)}</div>'
    tb = sec('v.officer', ''.join(sec('s.' + k, toolbar(k)) for k in ('queued', 'accepted', 'deferred')))
    return f'<div style="display: flex; flex-direction: column; gap: 14px; max-width: 760px">{back}{head}{tb}{dl}{timeline}</div>'
PAPER_JS = r"""
    const viewer = st.viewer || this.props.viewer || 'secretary';
    const v = { officer: viewer === 'secretary' };
    const sk = this.props.status || 'queued'; const s = {}; ['queued', 'accepted', 'deferred', 'decided', 'returned'].forEach((k) => { s[k] = k === sk; });
""" + dialogs_js(TRIAGE_DIALOGS) + """    const vals = Object.assign(base, { v: v, s: s, dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false });
"""
PAPER_PROPS = ('"viewer":{"editor":"enum","options":["secretary","author"],"default":"secretary"},"status":{"editor":"enum","options":["queued","accepted","deferred","decided","returned"],"default":"queued"},' + dlg_props(TRIAGE_DIALOGS))

# ================================================================ My committees
MINE = [('Management Credit Committee', '', 'Member · votes', 'Term 2 ends on 30 Jun 2027', 'Chair: Abdul Kader  Secretary: Nasrin Akter  8 members', 'Next meeting: Wed, 18 Nov 2026 · 09:00–10:30 Dhaka time', True),
        ('Asset Liability Committee', '', 'Standing invitee · does not vote', 'Term 1 ends on 31 Dec 2026', 'Chair: Abdul Kader  Secretary: Karim Reza  9 members', 'Next meeting: Tue, 24 Nov 2026 · 15:00–16:30 Dhaka time', True),
        ('Retail Credit Committee', 'Ended', 'Member · votes', 'Ended on 30 Jun 2026', 'Chair: Mahmud Karim  Secretary: Sadia Islam  6 members', '', False)]
def my_committees(phone):
    head = title_block('My committees', lead('Each committee you sit on, will sit on or sat on, with your role and term.', phone), phone)
    cards = ''
    for n, b, role, term, facts, nxt, can in MINE:
        cards += (f'<li style="{CARD}; padding: {"14px" if phone else "16px 18px"}; display: flex; flex-direction: column; gap: 6px">'
                  f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px"><h2 style="margin: 0; font-size: 16px; font-weight: 600">{n}</h2>{badge(b, "neutral") if b else ""}</div>'
                  f'<span style="font-weight: 500">{role}</span><span style="font-size: 13px">{term}</span>' + muted(facts.replace('  ', '&nbsp;&nbsp;&nbsp;'), 13)
                  + (f'<a href="Meeting{PH_SUFFIX(phone)}.dc.html" style="font-size: 13px; color: var(--fg)">{nxt}</a>' if nxt else '')
                  + (f'<div style="margin-top: 4px">{btn("Open", None, phone, href="Committee" + PH_SUFFIX(phone) + ".dc.html", aria="Open " + n)}</div>' if can else muted('You no longer sit on it, so only your own membership is shown.', 13)) + '</li>')
    lst = f'<ul style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px">{cards}</ul>'
    return f'<div style="display: flex; flex-direction: column; gap: 16px; max-width: 760px">{head}' + sec('hasRows', lst) + empty('You do not sit on any committee.', phone, 'noRows') + '</div>'
MINE_JS = r"""
    const none = !!this.props.empty;
    const vals = Object.assign(base, { hasRows: !none, noRows: none, ro: false });
"""
MINE_PROPS = '"empty":{"editor":"boolean","default":false},'

# ================================================================ build
for phone in (False, True):
    sfx = PH_SUFFIX(phone)
    page(f'Committees{sfx}.dc.html', 'Committees', 'Committees', f'Committees{sfx}.dc.html', phone, committees_list(phone), all_dialogs(LIST_DIALOGS, phone), LIST_PROPS, LIST_JS, 900)
    page(f'Committee{sfx}.dc.html', 'Management Credit Committee', 'Committees', f'Committees{sfx}.dc.html', phone, committee_page(phone), all_dialogs(PAGE_DIALOGS, phone), PAGE_PROPS, PAGE_JS, 1100)
    page(f'Paper{sfx}.dc.html', 'Paper for Management Credit Committee', 'Committees', f'Committees{sfx}.dc.html', phone, paper_page(phone), all_dialogs(TRIAGE_DIALOGS, phone), PAPER_PROPS, PAPER_JS, 1000)
    page(f'MyCommittees{sfx}.dc.html', 'My committees', None, None, phone, my_committees(phone), '', MINE_PROPS, MINE_JS, 900)

# canvas: the Committees page
c = proj / 'canvas.json'; d = json.loads(c.read_text())
if not any(p['id'] == 'committees' for p in d['pages']):
    i = next(k for k, p in enumerate(d['pages']) if p['id'] == 'operator')
    d['pages'].insert(i, {'id': 'committees', 'name': 'Committees'})
ROWS = [('Committees', 'Committees', 900, 'cmListTitle'), ('Committee', 'A committee: Management Credit Committee', 1100, 'cmPageTitle'), ('Paper', 'A paper, and triage', 1000, 'cmPaperTitle'), ('MyCommittees', 'My committees', 900, 'cmMineTitle')]
y = 260
for n, t2, hgt, key in ROWS:
    for k, v in ((n + '.dc.html', {'x': 0, 'y': y, 'w': 1440, 'h': hgt, 'title': t2 + ' — Desktop', 'expand': 'fill', 'is_interactive': True, 'page': 'committees'}),
                 (n + 'Phone.dc.html', {'x': 1520, 'y': y, 'w': 390, 'h': 844, 'title': t2 + ' — Phone', 'is_interactive': True, 'page': 'committees'})):
        d['boards'].setdefault(k, v)
        if k not in d['order']: d['order'].append(k)
    d['notes'].setdefault(key, {'page': 'committees', 'x': 0, 'y': y - 260, 'text': t2, 'kind': 'title1', 'maxW': 1910})
    if 'noteOrder' in d and key not in d['noteOrder']: d['noteOrder'].append(key)
    y += hgt + 360
d['notes'].setdefault('committeesPageNote', {'page': 'committees', 'x': 2030, 'y': 260, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
d['notes']['committeesPageNote']['text'] = (
    'Committees: what is designed here\n\n'
    '• Committees, a committee’s page (Members, Meetings, Submissions, Resolutions, Actions, History, Policy), a paper with its triage, and My committees. My meetings, a meeting, the agenda builder and the minutes are below, with their own note. So are the outcomes (a resolution, the decisions register, the declarations register, the action taken report, an action), committee analytics and committee types.\n'
    '• The `viewer` tweak on the committee page shows it as the app does for a member (Farhana Rahman), the secretary (Nasrin Akter) and an administrator (forums.manage): Submissions and Resolutions are for officers; Add member for the secretary and administrators; Clone, Edit and Dissolve for administrators. A secretary cannot act on the chair, a secretary or their own row. The boards keep Farhana’s sidebar whichever viewer is chosen.\n'
    '• `dialog` and `error` show every dialog with its field errors and its refusal, which shows inside the dialog. Long forms are a side sheet on desktop and a tall bottom sheet on phones.\n'
    '• Wording, rules and vocabularies are the app’s (features/forums, meetings, resolutions, actions). Exceptions, on purpose: required fields carry the star like every other board (the app marks optional ones only); back links say “Back to Committees”.\n'
    '• API: nothing new.')
c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('ok', y)
