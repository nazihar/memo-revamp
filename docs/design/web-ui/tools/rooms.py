"""Review rooms (Phase 5 E09): boards R1–R6 of docs/plan/phase-5-board-governance/epic-09-review-rooms/design.md §6.

On the Committees canvas page, under the director boards; desktop and phone, light and dark (the `theme` tweak every
board has). A review room is a meeting of kind REVIEW (ADR-0083): a time-boxed space where invited people read a
committee's papers in the secure viewer and sign off on each matter (Approve, Comment or Decline). A sign-off is advice
to the committee, not a vote: a room never yields a decision.

  ReviewRooms     R1      the committee's Review rooms tab (Open, Drafts, Closed; New review room); a member sees
                          only the open rooms they are invited to
  ReviewRoom      R2–R4   one room: the secretary's set-up (draft: matters, invitees, Open the room), the invitee's page
                          (read in the viewer, sign off with step-up, closed and withdrawn), the officers' tracker
  RoomsToReview   R5      Home's "To review" card and the room notices (in-app and the email)
  RoomPolicy      R6      the committee type's Review rooms tab (administrator's shell)

tasks.md T1 named additions to the Committee, Home and CommitteeType boards. The boards lane leaves existing boards
unchanged (as E08 did), so R1, R5 and R6 are boards of their own drawn from the same pieces. The reading screens are
E03/E04's book viewer boards (BookNotes), linked, not redrawn. The sample: MCC R2/2026 "Year-end credit proposals" of
the Management Credit Committee, opened Mon 23 Nov 2026, closing Thu 26 Nov 2026, 17:00 Dhaka time; "today" is Tue 24
Nov. The invitee is Farhana Rahman (the shell's user); the secretary Nasrin Akter. Run from docs/design/web-ui after
the other generators; rewrites only its own boards and canvas entries; safe to rerun.
"""
import json
from cm_kit import *
from mt_data import *
from voting import (h2, h3, pill, callout, t, strong, frow, fcol, panel, ok_line, scard, STEP_UP, static_tabs, details,
                    REASON_F, num, pselect, rcheck, echo, vsection, VSTATES, rule_row, rule_row_phone, new_line as _nl)

P = PH_SUFFIX
I.update({
    'bell': '<path d="M10.268 21a2 2 0 0 0 3.464 0"></path><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"></path>',
    'booko': '<path d="M12 7v14"></path><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"></path>',
    'mail': '<rect width="20" height="16" x="2" y="4" rx="2"></rect><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"></path>',
    'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>',
})
def new_line(board): return _nl(board, 'E09')
LABEL, TITLE = 'MCC R2/2026', 'Year-end credit proposals'
MATTERS = [  # number, title, papers [(name, pages)], revision line
    ('1', 'Term loan for Karnaphuli Shipping', [('Credit memo CR/2026/0161', 18), ('Valuation report: two bulk carriers', 6)], 'Changed in revision 2 (24 Nov, 11:00): the credit memo was replaced.'),
    ('2', 'Guarantee limit for Sonali Cement', [('Credit memo CR/2026/0163', 9)], ''),
]
INVITEES = [  # key, name, what, member, added
    ('ak', 'Abdul Kader', 'Chair', 'Yes', '20 Nov 2026'), ('fr', 'Farhana Rahman', 'Member', 'Yes', '20 Nov 2026'),
    ('sa', 'Shirin Akter', 'Member', 'Yes', '20 Nov 2026'), ('ta', 'Tanvir Ahmed', 'Head of Credit Risk', 'No', '20 Nov 2026')]
# the tracker: (state, revision, when, comment)
TRACK = {
    'ak': {'1': ('APPROVE', 1, '23 Nov, 16:40', ''), '2': ('PENDING', 0, '', '')},
    'fr': {'1': ('PENDING', 0, '', ''), '2': ('APPROVE', 2, '24 Nov, 16:05', '')},
    'sa': {'1': ('COMMENT', 2, '24 Nov, 14:30', 'Ask for the insurance cover note on the two older vessels.'), '2': ('RECUSED', 0, '', '')},
    'ta': {'1': ('APPROVE', 2, '25 Nov, 09:15', ''), '2': ('DECLINE', 2, '25 Nov, 09:20', 'The guarantee tenor is beyond our policy for cement.')},
}
HISTORY = {'1': [('Shirin Akter', 'Commented on revision 1, 23 Nov, 15:10', 'What is the age of the two older vessels?'), ('Shirin Akter', 'Commented on revision 2, 24 Nov, 14:30', 'Ask for the insurance cover note on the two older vessels.')],
           '2': [('Tanvir Ahmed', 'Declined on revision 2, 25 Nov, 09:20', 'The guarantee tenor is beyond our policy for cement.')]}
STATE_PILL = {'APPROVE': ('Approved', 'ok', 'check'), 'COMMENT': ('Commented', 'info', None), 'DECLINE': ('Declined', 'danger', 'x'),
              'PENDING': ('Pending', 'neutral', 'clock'), 'RECUSED': ('Declared an interest', 'neutral', None)}
COUNTS = {'1': 'Matter 1: 2 approved, 1 commented, 1 pending.', '2': 'Matter 2: 1 approved, 1 declined, 1 pending; 1 declared an interest.'}

def link_btn(label, href, phone, kind='outline', icon=None, aria=''):
    return btn(label, None, phone, kind, icon, href=href, aria=aria)
def mono(x): return f'<span style="{MONO}">{x}</span>'
def dot(): return '<span aria-hidden="true">·</span>'

# ================================================================ R1: the committee's Review rooms tab
LISTS = {  # key: rows (label, title, state, tone, when, invitees, sign-offs)
    'open': [(LABEL, TITLE, 'Open', 'warn', 'Closes Thu 26 Nov 2026, 17:00', '4', '5 of 7 sign-offs')],
    'drafts': [('', 'Guarantee renewals, first quarter', 'Draft', 'neutral', 'Not numbered until it opens', '3', '—')],
    'closed': [('MCC R1/2026', 'Sanction review: Padma Textiles', 'Closed', 'neutral', 'Closed 12 Nov 2026, at the deadline', '5', '5 of 5 sign-offs')],
}
def committee_head(phone):
    meta = (f'<div style="display: flex; flex-direction: column; gap: 2px; font-size: {"13px" if phone else "14px"}; color: var(--muted-fg)"><span>Management committee · Confidential · Reports to: Executive Committee</span><span>Secretary: Nasrin Akter</span></div>')
    acts = btn('Decisions of this committee', None, phone, 'outline', 'scroll', href='Decisions' + P(phone) + '.dc.html')
    return title_block('Management Credit Committee (MCC)', meta, phone, acts, badge('Active', 'ok'), back=('Back to Committees', 'Committees' + P(phone) + '.dc.html'))
def r1_rows(k, phone):
    out = []
    for label, title, state, tone, when, inv, so in LISTS[k]:
        name = f'<span style="display: flex; flex-direction: column; gap: 2px">{a(label or "Draft", "ReviewRoom" + P(phone) + ".dc.html", mono=bool(label))}{muted(title, 12)}</span>'
        if phone:
            out.append(stack(name, muted(when, 12), f'<span style="display: flex; gap: 6px; align-items: center">{badge(state, tone)}{muted(inv + " invitees · " + so, 12)}</span>'))
        else:
            out.append([name, badge(state, tone), when, inv, so])
    return out
def r1_page(phone):
    officer_tabs = static_tabs(['Members', 'Meetings', 'Submissions (4)', 'Resolutions', 'Review rooms', 'Actions', 'History', 'Policy'], 'Review rooms', phone, 'Parts of the committee page')
    member_tabs = static_tabs(['Members', 'Meetings', 'Review rooms', 'Actions', 'History', 'Policy'], 'Review rooms', phone, 'Parts of the committee page')
    top = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px">{toggles("Which review rooms", "listTabs", phone)}'
           + btn('New review room', 'op.create', phone, 'primary', 'plus') + '</div>')
    lists = ''
    for k in LISTS:
        rows = r1_rows(k, phone)
        body = (plist('Review rooms of Management Credit Committee', rows) if phone else
                table('Review rooms of Management Credit Committee', [('Room', '', False), ('State', '110px', False), ('When', '260px', False), ('Invitees', '90px', False), ('Sign-offs', '150px', False)], rows, 820))
        lists += sec('lf.' + k, body)
    officer = (top + muted('A review room lets invited people read the papers in the secure viewer and sign off on each matter by a deadline. A sign-off is advice to the committee, not a vote.', 13)
               + sec('oHas', lists) + sec('oEmpty', empty(h('emptyLine'), phone)))
    m_row = (f'<li style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 12px; padding: 14px 16px; {CARD}">'
             + stack(f'<span style="font-size: 13px; color: var(--muted-fg)">{mono(LABEL)} · Management Credit Committee</span>', f'<span style="font-size: 15px; font-weight: 600">{TITLE}</span>',
                     muted('1 matter waiting for your sign-off · Closes Thu 26 Nov, 17:00 (in 2 days)', 13))
             + link_btn('Review', 'ReviewRoom' + P(phone) + '.dc.html', phone, 'primary') + '</li>')
    member = (sec('mHas', f'<ul aria-label="Review rooms for you" style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px">{m_row}</ul>')
              + sec('mEmpty', empty('No review rooms for you. When the secretary asks you to review papers, the room shows here.', phone)))
    return fcol(committee_head(phone), new_line('R1'), sec('v.secretary', officer_tabs) + sec('v.member', member_tabs), sec('v.secretary', officer), sec('v.member', member), gap=16)
def d_create(phone):
    dl = f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "1.4fr 1fr"}; gap: 12px">' + F('Closes on', inp('2026-11-26', phone, typ='date'), phone, req=True) + F('At', inp('17:00', phone, typ='time'), phone, req=True) + '</div>'
    return '\n'.join([F('Title', inp('', phone), phone, req=True, hint='For example “Year-end credit proposals”. Only the invitees and the officers see it.', err=('create_title', 'Give it a title.')),
                      F('Classification', sel(['Confidential', 'Strictly confidential'], phone, 0), phone, req=True, hint='Not lower than the committee’s level, and not higher than your own clearance.'),
                      dl + muted('Dhaka time. From 1 to 30 days after it opens; the committee type sets the longest. You can change it when you open the room.', 12)])
R1_DIALOGS = {'create': dict(title='New review room', lead='Invited people read the papers and sign off on each matter by a deadline. It starts as a draft only the officers see.', body=d_create, ok='Create the draft', wide=True,
                             req=['title'], refuse='You are not a secretary of this committee in office.', toast='Draft created. Add its matters and invitees, then open it.')}
R1_JS = r"""
    const vk = this.props.viewer || 'secretary'; const v = { secretary: vk === 'secretary', member: vk === 'member' };
    const lk = st.lf || this.props.list || 'open'; const lf = { open: lk === 'open', drafts: lk === 'drafts', closed: lk === 'closed' };
    const none = !!this.props.empty;
    const EMPTY = { open: 'No open review rooms.', drafts: 'No drafts. Start one with New review room.', closed: 'No closed review rooms yet.' };
""" + dialogs_js(R1_DIALOGS) + r"""    const vals = Object.assign(base, { v: v, lf: lf, listTabs: mkToggles([['open', 'Open (1)'], ['drafts', 'Drafts (1)'], ['closed', 'Closed (1)']], lk, 'lf'),
      oHas: v.secretary && !none, oEmpty: v.secretary && none, mHas: v.member && !none, mEmpty: v.member && none, emptyLine: EMPTY[lk] || EMPTY.open,
      dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => {}, ro: false });
"""
R1_PROPS = ('"viewer":{"editor":"enum","options":["secretary","member"],"default":"secretary"},"list":{"editor":"enum","options":["open","drafts","closed"],"default":"open"},'
            '"empty":{"editor":"boolean","default":false},' + dlg_props(R1_DIALOGS))

# ================================================================ R2–R4: one room
def room_header(phone):
    badge_html = ''.join(sec('s.' + k, pill(l, tone)) for k, l, tone in (('draft', 'Draft', 'neutral'), ('open', 'Open', 'warn'), ('closed', 'Closed', 'neutral'), ('withdrawn', 'Withdrawn', 'danger')))
    sub = (f'<p style="margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: {"13px" if phone else "15px"}; color: var(--text-2)">'
           + sec('s.numbered', mono(LABEL) + dot()) + sec('s.draft', '<span>Not numbered until it opens</span>' + dot())
           + f'<span>Review room</span>{dot()}<span>Management Credit Committee</span>{dot()}<span>{h("g.closesLine")}</span></p>')
    acts = (sec('of.draft', btn('Open the room', 'op.open', phone, 'primary', 'send')
                + row_menu('rm_draft', f'Actions for the draft', [('Edit settings', 'noop', False), ('Discard the draft', 'op.withdraw', True)], phone))
            + sec('of.open', btn('Remind those pending', 'op.remind', phone, 'outline', 'bell') + btn('Extend', 'op.extend', phone)
                  + row_menu('rm_open', f'Actions for {LABEL}', [('Close now', 'op.close', False), ('Withdraw', 'op.withdraw', True)], phone)))
    return title_block(TITLE, sub, phone, acts, badge_html, back=('Back to Review rooms', 'ReviewRooms' + P(phone) + '.dc.html'))
def paper_rows(papers, phone, read=True, viewer='BookNotes'):
    li = ''
    for i, (name, pages) in enumerate(papers):
        rd = link_btn('Read', viewer + P(phone) + '.dc.html', phone, 'outline', 'booko', aria=f'Read {name}') if read else ''
        li += (f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 8px 12px{"; border-top: 1px solid var(--hover)" if i else ""}">{svg(I["file"], 16, " style=\"color: var(--text-2); flex-shrink: 0\"")}'
               f'<span style="flex: 1; min-width: 0; font-size: 14px">{name}</span><span style="font-size: 12px; color: var(--muted-fg)">{pages} pages</span>{rd}</li>')
    return f'<ul aria-label="Papers" style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: 8px; background: var(--bg)">{li}</ul>'
def matter_title(n, title):
    return f'<h3 style="margin: 0; font-size: 15px; line-height: 22px; font-weight: 600"><span style="display: inline-block; min-width: 20px; color: var(--muted-fg); font-weight: 500">{n}</span>{title}</h3>'

# ---------------------------------------------------------------- R3: the invitee's page
def inv_matter(i, phone):
    n, title, papers, rev = MATTERS[i]
    k = 'm' + n
    col = 'flex-direction: column; align-items: stretch' if phone else 'flex-wrap: wrap; align-items: center'
    none = sec(f'{k}.none', f'<div style="display: flex; {col}; gap: 8px 12px">{t("You have not signed off on this matter yet.", 14, "var(--text-2)")}'
                            + btn('Sign off', f'sign{n}', phone, 'primary', 'check', aria=f'Sign off on matter {n}') + '</div>')
    done = sec(f'{k}.done', f'<div style="display: flex; {col}; gap: 8px 12px"><span role="status" style="flex: 1">{t(ok_line(h(k + ".doneLine")))}</span>'
                            + btn('Change', f'sign{n}', phone, aria=f'Change your sign-off on matter {n}') + '</div>')
    changed = sec(f'{k}.changed', callout(strong('You approved on revision 1. The documents changed since: read them again before you confirm.')
                                          + f'<div>{btn("Change", f"sign{n}", phone, aria=f"Change your sign-off on matter {n}")}</div>', 'warn', 'tri'))
    others = sec('oth.everyone', muted(h(k + '.others'), 13))
    inner = fcol(matter_title(n, title), (muted(rev, 13) if rev else ''), paper_rows(papers, phone), none + done + changed, others, gap=10)
    return f'<li style="padding: 16px{"; border-top: 1px solid var(--border)" if i else ""}">{inner}</li>'
def inv_open(phone):
    intro = callout(t('Read each matter and sign off: Approve, Comment or Decline. A sign-off is advice to the committee, not a vote. You can change it until the room closes.')
                    + sec('oth.officersOnly', t('Only the committee’s secretaries and chair see your sign-offs.', 13, 'var(--text-2)'))
                    + sec('oth.everyone', t('Other invitees see your name and choice; only the secretaries and chair see your comment.', 13, 'var(--text-2)')), 'info', 'info')
    left = sec('g.leftSome', t(ok_line(h('g.leftLine'), 'clock', 'warn'), 14)) + sec('g.leftNone', t(ok_line('You have signed off on every matter.'), 14))
    items = scard('For review', f'<ol style="list-style: none; margin: 0; padding: 0">{inv_matter(0, phone)}{inv_matter(1, phone)}</ol>', phone, muted('2 matters · revision 2', 13), pad=False)
    return fcol(intro, left, items, muted('Your copy of the papers carries your name on every page. Notes you make in the viewer are yours, as in a board book.', 13), gap=14)
def inv_closed(phone):
    mine = ('<ul aria-label="Your sign-offs" style="list-style: none; margin: 0; padding: 0">'
            + ''.join(f'<li style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; padding: 10px 0; border-top: 1px solid var(--hover); font-size: 14px"><span>Matter {n}</span>{x}</li>'
                      for n, x in (('1', pill('Approved on revision 2, 25 Nov, 10:12', 'ok', 'check')), ('2', pill('Approved on revision 2, 24 Nov, 16:05', 'ok', 'check')))) + '</ul>')
    return fcol(callout(strong('This room closed on Thu 26 Nov 2026, 17:00. Its documents are no longer available to you.') + t('Your sign-offs stay on the record.', 13, 'var(--text-2)'), 'muted', 'lock'),
                panel(h2('Your sign-offs') + mine, phone, 6), gap=14)
def inv_withdrawn(phone):
    return callout(strong('The secretary withdrew this room on 25 Nov 2026. Its documents are no longer available to you.') + t('Any sign-offs you gave stay on the record.', 13, 'var(--text-2)'), 'danger', 'x')
def inv_draft(phone):
    return fcol(empty('Page not found. The page you are looking for does not exist, or you do not have access to it.', phone),
                muted('Board note: a draft room answers 404 to its invitees, as any page they may not see. Nothing on the page says a room exists.', 12), gap=10)

# ---------------------------------------------------------------- R2: the secretary's set-up (matters, invitees)
def matters_panel(phone):
    rows = ''
    for i, (n, title, papers, rev) in enumerate(MATTERS):
        menu = sec('canEdit', row_menu(f'mm{n}', f'Actions for matter {n}', [('Edit', 'noop', False), ('Remove', 'noop', True)], phone))
        rows += (f'<li style="padding: 14px 16px{"; border-top: 1px solid var(--border)" if i else ""}">'
                 + fcol(frow(matter_title(n, title), menu, between=True, align='flex-start'), sec('s.notDraft', muted(rev, 13)) if rev else '', paper_rows(papers, phone, viewer='DocViewer'), gap=8) + '</li>')
    add = sec('canEdit', f'<div style="display: flex; {"flex-direction: column" if phone else "flex-wrap: wrap"}; gap: 8px">{btn("Add a matter", "noop", phone, "outline", "plus")}{btn("Upload a paper", "noop", phone, "outline", "file")}{btn("From the tray", "noop", phone, "outline", "inbox")}</div>')
    card = scard('For review', f'<ol style="list-style: none; margin: 0; padding: 0">{rows}</ol>', phone, muted('2 matters', 13), pad=False)
    notes = (sec('s.draft', muted('One section, For review: no members-only items, standing items or breaks. At most 20 matters. A submission placed here goes back to the tray if the room is withdrawn or closes.', 12))
             + sec('s.open', muted('Adding or replacing a paper while the room is open makes a new revision. Invitees are told what changed; sign-offs on the earlier revision stay and are marked.', 12)))
    return fcol(card, add, notes, gap=10)
def invitees_panel(phone):
    menu = lambda k, name: sec('canEdit', row_menu(f'iv_{k}', f'Actions for {name}', [('Remove', 'noop', True)], phone))
    if phone:
        items = [stack(f'<span style="font-weight: 500">{name}</span>', muted(f'{what} · {"committee member" if mem == "Yes" else "not a committee member"}', 12), muted('Added ' + added, 12)) + menu(k, name) for k, name, what, mem, added in INVITEES]
        lst = plist('Invitees', items)
    else:
        rows = [[f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 500">{name}</span>{muted(what, 12)}</span>', mem, added, menu(k, name)] for k, name, what, mem, added in INVITEES]
        lst = table('Invitees', [('Name', '', False), ('Committee member', '170px', False), ('Added', '150px', False), ('Actions', '48px', True)], rows, 700)
    top = frow(muted('4 invitees. Each sees the room while it is open and signs off on each matter they may see.', 13), sec('canEdit', btn('Invite people', 'op.invite', phone, 'primary', 'userplus')), between=True)
    return fcol(top, lst, muted('Removing someone ends their access at once; their sign-offs stay on the record.', 12), gap=10)

# ---------------------------------------------------------------- R4: the officers' tracker
def state_cell(state, rev, when, matter):
    label, tone, icon = STATE_PILL[state]
    sub = ''
    if rev: sub = muted(f'revision {rev} · {when}', 12)
    if state == 'APPROVE' and rev == 1: sub += f'<span style="font-size: 12px; color: var(--warn-fg)">the documents changed since</span>'
    return f'<span style="display: flex; flex-direction: column; align-items: flex-start; gap: 3px">{pill(label, tone, icon)}{sub}</span>'
def tracker_table(both, phone):
    ms = ['1', '2'] if both else ['1']
    if phone:
        items = []
        for k, name, what, mem, added in INVITEES:
            lines = ''.join(f'<span style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px 10px"><span style="width: 70px; font-size: 13px; color: var(--muted-fg)">Matter {m}</span>{state_cell(*TRACK[k][m][:3], m)}</span>' for m in ms)
            items.append(stack(f'<span style="font-weight: 500">{name}</span>', muted(what, 12), f'<span style="display: flex; flex-direction: column; gap: 8px; margin-top: 6px">{lines}</span>'))
        return plist('Sign-offs by invitee', items)
    rows = [[f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 500">{name}</span>{muted(what, 12)}</span>'] + [state_cell(*TRACK[k][m][:3], m) for m in ms] for k, name, what, mem, added in INVITEES]
    heads = [('Invitee', '230px', False)] + [(f'Matter {m} — {MATTERS[int(m) - 1][1]}', '', False) for m in ms]
    return table('Sign-offs by invitee and matter', heads, rows, 760)
def comments(m):
    li = ''.join(f'<li style="display: flex; flex-direction: column; gap: 2px; padding: 8px 0; border-top: 1px solid var(--hover)"><span style="font-size: 14px; font-weight: 500">{who}</span>{muted(when, 12)}<span style="font-size: 14px">“{c}”</span></li>' for who, when, c in HISTORY[m])
    return details(f'Matter {m}: comments and history', f'<ul style="list-style: none; margin: 0; padding: 0">{li}</ul>' + muted('Each sign-off is kept; the latest one stands. Comments are seen only by the secretaries and chair not recused from the matter.', 12))
def tracker_panel(phone):
    counts = fcol(t(COUNTS['1'], 14, 'var(--fg)', 500), sec('rc.no', t(COUNTS['2'], 14, 'var(--fg)', 500)), gap=2)
    rec = sec('rc.yes', callout(t('You declared an interest in matter 2, so its sign-offs are not shown to you.'), 'muted', 'info'))
    live = sec('s.open', muted('The tracker updates by itself. Pending means the invitee may sign off and has not yet.', 12)) + sec('s.closed', muted('Final: the room has closed.', 12))
    return fcol(counts, rec, sec('rc.no', tracker_table(True, phone)) + sec('rc.yes', tracker_table(False, phone)), live, comments('1'), sec('rc.no', comments('2')), gap=12)

def officer_body(phone):
    check = sec('of.draft', panel(h3('Before it opens') + fcol(
        t(ok_line('2 matters, each with its papers.')), t(ok_line('4 invitees: 3 committee members and Tanvir Ahmed (Credit Risk).')),
        t(ok_line('Closes Thu 26 Nov 2026, 17:00 Dhaka time: 3 days after it opens; the committee type allows at most 30.', 'clock', 'info')),
        muted('No chair’s agreement is needed. Invitees are asked to declare any interest when it opens.', 12), gap=6), phone))
    remind = sec('of.open', panel(frow(h3('Reminders'), muted('A reminder goes by itself 24 hours before it closes to those with a matter pending. Remind those pending works at most once an hour.', 13), between=True)
                                  + sec('reminded', t(ok_line('2 people were reminded at 11:05.'), 13)) + sec('notReminded', muted('Nobody has been reminded by hand yet.', 13)), phone, 8))
    closed = sec('of.closed', callout(strong('Closed on Thu 26 Nov 2026, 17:00, at the deadline. Sign-offs are final.')
                                      + t('Invitees no longer see the documents; placed submissions went back to the tray. 3 approved, 1 commented, 1 declined, 2 pending.', 13, 'var(--text-2)'), 'ok', 'check'))
    withdrawn = sec('of.withdrawn', callout(strong('Withdrawn on 25 Nov 2026, 16:40: “The borrower withdrew the request.”') + t('Invitees were told; their sign-offs stay on the record.', 13, 'var(--text-2)'), 'danger', 'x'))
    tabs = tab_strip('Parts of the room', phone, 'ptabs')
    panels = sec('pn.matters', matters_panel(phone)) + sec('pn.invitees', invitees_panel(phone)) + sec('pn.tracker', tracker_panel(phone))
    return fcol(check, remind, closed, withdrawn, tabs, panels, gap=14)
def r2_page(phone):
    return fcol(room_header(phone), new_line('R2, R3, R4'),
                sec('iv.open', inv_open(phone)) + sec('iv.closed', inv_closed(phone)) + sec('iv.withdrawn', inv_withdrawn(phone)) + sec('iv.draft', inv_draft(phone)),
                sec('r.off', officer_body(phone)), gap=16)

# ---------------------------------------------------------------- dialogs
def d_sign(phone):
    opts = [('Approve', 'You support the matter as it stands. A comment is optional.'), ('Comment', 'You have a question or a condition to raise.'), ('Decline', 'You do not support it. Say why.')]
    rows = ''.join(f'<label style="display: flex; align-items: flex-start; gap: 10px; font-size: 14px; {"min-height: 44px; " if phone else ""}cursor: pointer"><input type="radio" name="so-choice"{" checked" if i == 0 else ""} style="margin: 3px 0 0; width: 16px; height: 16px; accent-color: var(--primary)">'
                   f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 500">{l}</span>{muted(hn, 12)}</span></label>' for i, (l, hn) in enumerate(opts))
    choice = f'<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 10px"><legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500">Your sign-off</legend>{rows}</fieldset>'
    return '\n'.join([choice, F('Comment', area('', phone, rows=3), phone, hint='Required for Comment and Decline. At most 4,000 characters.', err=('signOff_comment', 'Write a comment.')),
                      sec('oth.officersOnly', muted('Only the committee’s secretaries and chair see your comment.', 12)) + sec('oth.everyone', muted('Other invitees see your choice, not your comment.', 12)),
                      muted('Next, confirm it is you. You can change your sign-off until the room closes; each one is kept.', 12)])
def date_time(phone, d, tm):
    return f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "1.4fr 1fr"}; gap: 12px">' + F('Closes on', inp(d, phone, typ='date'), phone, req=True, err=None) + F('At', inp(tm, phone, typ='time'), phone, req=True) + '</div>'
def d_extend(phone):
    return '\n'.join([t('Now: closes Thu 26 Nov 2026, 17:00 Dhaka time.', 14, 'var(--text-2)'), date_time(phone, '2026-11-27', '17:00'),
                      muted('Dhaka time. Later than now and at most 30 days after it opened: by Wed 23 Dec 2026. The invitees are told.', 12)])
def d_open(phone):
    return '\n'.join([date_time(phone, '2026-11-26', '17:00'), muted('Dhaka time. From 1 to 30 days from now.', 12),
                      '<ul style="margin: 0; padding-inline-start: 18px; font-size: 14px; line-height: 21px; display: flex; flex-direction: column; gap: 4px">'
                      f'<li>Revision 1 of the 2 matters and their papers is published as {LABEL}.</li><li>Each of the 4 invitees gets their own watermarked copy and is asked to declare any interest first.</li>'
                      '<li>They are told by email and in memo, and asked to sign off by the deadline.</li><li>You can still add papers, invite people, extend or close it.</li></ul>'])
def d_invite(phone):
    people = ''.join(check(f'{n} <span style="color: var(--muted-fg)">· {w}</span>', on, phone) for n, w, on in (('Mahmud Karim', 'Member', False), ('Rafiq Chowdhury', 'Member', False)))
    return '\n'.join([F('People', picker('', phone), phone, req=True, hint='Search anyone in the organisation. At most 100 invitees.', err=('invite_people', 'Choose at least one person.')),
                      f'<div style="display: flex; flex-direction: column; gap: 8px"><span style="font-size: 13px; font-weight: 500; color: var(--text-2)">Committee members in office not yet invited</span>{people}</div>',
                      muted('Committee members in office are offered first. Anyone in the organisation cleared for Confidential can be invited.', 12)])
ROOM_DIALOGS = {
    'signOff': dict(title='{{so.title}}', lead='{{so.lead}}', body=d_sign, ok='Continue', wide=True, req=['comment'], refuse='The room has closed. Your sign-off was not recorded.'),
    'stepUp': dict(STEP_UP, toast='Your sign-off is recorded.'),
    'extend': dict(title=f'Extend {LABEL}?', lead='', body=d_extend, ok='Extend', refuse='Choose a time later than now and at most 30 days after it opened.', toast=f'{LABEL} now closes on Fri 27 Nov 2026, 17:00. The invitees were told.'),
    'close': dict(title='Close the room now?', lead='Sign-offs become final and invitees no longer see the documents. 2 invitees have a matter pending.', body=lambda phone: '', ok='Close the room', cancel='Keep it open', danger=True,
                  refuse='The room has already closed.', toast=f'{LABEL} is closed. Sign-offs are final.'),
    'withdraw': dict(title=f'Withdraw {LABEL}?', lead='Invitees lose access at once and are told. Their sign-offs stay on the record; placed submissions go back to the tray.',
                     body=REASON_F('withdraw', 'For example “The borrower withdrew the request”. Only the officers see it. At most 500 characters.'), ok='Withdraw', cancel='Keep it', danger=True, req=['reason'],
                     toast=f'{LABEL} is withdrawn. The invitees were told.'),
    'open': dict(title='Open the room?', lead='', body=d_open, ok='Open the room', wide=True, refuse='Matter 2 has no paper. Add one, or remove the matter.', toast=f'{LABEL} is open. The 4 invitees were told.'),
    'invite': dict(title='Invite people', lead='They read the papers and sign off on each matter they may see.', body=d_invite, ok='Invite', wide=True, req=['people'], refuse='Rashed Khan is not cleared for Confidential.', toast='Invited.'),
    'remind': dict(title='Remind those pending?', lead='2 people have a matter pending: Abdul Kader and Farhana Rahman. Each is sent one reminder, by email and in memo.', body=lambda phone: '', ok='Remind them',
                   refuse='You reminded them less than an hour ago. You can remind them again after 12:05.', toast='2 people were reminded.'),
}
ROOM_MENUS = ['rm_draft', 'rm_open', 'mm1', 'mm2'] + ['iv_' + k for k, *_ in INVITEES]
ROOM_JS = r"""
    const rk = this.props.role || 'invitee'; const sk = this.props.state || 'open';
    const r = { inv: rk === 'invitee', off: rk === 'officer' };
    const s = { draft: sk === 'draft', open: sk === 'open', closed: sk === 'closed', withdrawn: sk === 'withdrawn' }; s.notDraft = !s.draft; s.numbered = !s.draft;
    const iv = {}, of = {}; ['draft', 'open', 'closed', 'withdrawn'].forEach((k) => { iv[k] = r.inv && s[k]; of[k] = r.off && s[k]; });
    const canEdit = r.off && (s.draft || s.open);
    const PDEFS = s.draft ? [['matters', 'Matters (2)'], ['invitees', 'Invitees (4)']] : [['matters', 'Matters (2)'], ['invitees', 'Invitees (4)'], ['tracker', 'Sign-offs']];
    let pk = st.panel || this.props.panel || 'tracker'; if (!PDEFS.some((x) => x[0] === pk)) pk = 'matters';
    const pn = { matters: pk === 'matters', invitees: pk === 'invitees', tracker: pk === 'tracker' };
    const ok_ = this.props.others || 'officersOnly'; const oth = { everyone: ok_ === 'everyone', officersOnly: ok_ !== 'everyone' };
    const rc = { yes: r.off && !!this.props.recusedOfficer }; rc.no = !rc.yes;
    const sok = this.props.signOff || 'none'; const mine = st.mine || {};
    const WORD = { APPROVE: 'approved', COMMENT: 'commented', DECLINE: 'declined' };
    const m1 = mine['1'] ? { none: false, done: true, changed: false, doneLine: 'You ' + WORD[mine['1']] + ' on revision 2, just now.' }
      : { none: sok === 'none', done: sok === 'approved', changed: sok === 'changedSince', doneLine: 'You approved on revision 2, 25 Nov, 10:12.' };
    m1.others = 'Others: Abdul Kader approved (on revision 1), Shirin Akter commented, Tanvir Ahmed approved.';
    const m2 = { none: false, done: true, changed: false, doneLine: mine['2'] ? 'You ' + WORD[mine['2']] + ' on revision 2, just now.' : 'You approved on revision 2, 24 Nov, 16:05.',
      others: 'Others: Tanvir Ahmed declined. Abdul Kader has not signed off yet.' };
    const left = m1.none || m1.changed ? 1 : 0;
    const g = { closesLine: s.draft ? 'Closes 3 days after it opens' : (s.open ? 'Closes in 2 days (Thu 26 Nov, 17:00 Dhaka time)' : (s.closed ? 'Closed Thu 26 Nov 2026, 17:00 Dhaka time' : 'Withdrawn 25 Nov 2026, 16:40')),
      leftSome: left > 0, leftNone: left === 0, leftLine: m1.changed ? 'Matter 1 changed since you signed off. Read it again and confirm or change your sign-off, by Thu 26 Nov, 17:00.' : 'You have 1 matter to sign off on, by Thu 26 Nov, 17:00.' };
    const pend = st.pend || '1';
    const TITLES = { '1': 'Term loan for Karnaphuli Shipping', '2': 'Guarantee limit for Sonali Cement' };
""" + menus_js(ROOM_MENUS) + dialogs_js(ROOM_DIALOGS) + r"""    const openSign = (n) => () => this.setState({ dlg: 'signOff', err: 'none', pend: n, menu: '' });
    sb.signOff = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: 'stepUp', err: 'none' }); };
    sb.stepUp = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; }
      const m = Object.assign({}, mine); m[pend] = 'APPROVE'; this.setState({ dlg: '', err: 'none', mine: m, toast: 'Your sign-off on matter ' + pend + ' is recorded.' }); };
    sb.remind = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', reminded: true, toast: '2 people were reminded.' }); };
    const vals = Object.assign(base, { r: r, s: s, iv: iv, of: of, canEdit: canEdit, pn: pn, ptabs: mkTabs(PDEFS, pk, 'panel'), oth: oth, rc: rc, m1: m1, m2: m2, g: g,
      so: { title: 'Sign off on matter ' + pend, lead: TITLES[pend] + ' · revision 2' }, sign1: openSign('1'), sign2: openSign('2'),
      reminded: !!st.reminded, notReminded: !st.reminded,
      mo: mo, mt: mt, dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => this.setState({ menu: '' }), ro: false });
"""
ROOM_PROPS = ('"role":{"editor":"enum","options":["invitee","officer"],"default":"invitee"},"state":{"editor":"enum","options":["draft","open","closed","withdrawn"],"default":"open"},'
              '"panel":{"editor":"enum","options":["matters","invitees","tracker"],"default":"tracker"},"signOff":{"editor":"enum","options":["none","approved","changedSince"],"default":"none"},'
              '"others":{"editor":"enum","options":["officersOnly","everyone"],"default":"officersOnly"},"recusedOfficer":{"editor":"boolean","default":false},' + dlg_props(ROOM_DIALOGS))

# ================================================================ R5: To review on Home, and the notices
NOTICES = {  # viewer: (icon, text, when)
    'invitee': [('send', f'Management Credit Committee opened review room {LABEL}. It closes Thu 26 Nov, 17:00.', '23 Nov, 10:00'),
                ('clock', f'{LABEL} now closes Fri 27 Nov, 17:00.', '25 Nov, 12:30'),
                ('bell', f'Reminder: you have a matter to sign off on in {LABEL}, which closes Thu 26 Nov, 17:00.', '25 Nov, 17:00'),
                ('x', f'The secretary withdrew review room {LABEL}.', '25 Nov, 16:40')],
    'secretary': [('check', f'Tanvir Ahmed signed off on matter 2 of {LABEL}: Declined.', '25 Nov, 09:20'),
                  ('check', f'Shirin Akter signed off on matter 1 of {LABEL}: Commented.', '24 Nov, 14:30'),
                  ('users', f'{LABEL} closed: 3 approved, 1 commented, 1 declined, 2 pending.', '26 Nov, 17:00')],
}
def notice_list(k, phone):
    li = ''.join(f'<li style="display: flex; gap: 10px; padding: 10px 0; border-top: 1px solid var(--hover)">{svg(I[ic], 16, " style=\"flex-shrink: 0; margin-top: 2px; color: var(--text-2)\"")}'
                 f'<span style="display: flex; flex-direction: column; gap: 2px; min-width: 0"><a href="ReviewRoom{P(phone)}.dc.html" style="font-size: 14px; color: var(--fg); text-decoration: none">{tx}</a>{muted(w, 12)}</span></li>' for ic, tx, w in NOTICES[k])
    return f'<ul aria-label="Notices" style="list-style: none; margin: 0; padding: 0">{li}</ul>'
def email_card(k, phone):
    if k == 'invitee':
        subj, body = f'Management Credit Committee: review room {LABEL} is open', f'You are invited to review papers in {LABEL}. It closes on Thu 26 Nov 2026, 17:00 Dhaka time. Open memo to read them.'
    else:
        subj, body = f'Management Credit Committee: a sign-off in {LABEL}', f'An invitee signed off on a matter in {LABEL}. Open memo to see the tracker.'
    return (f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px dashed var(--border); border-radius: 8px; background: var(--subtle)">'
            + frow(svg(I['mail'], 15, ' style="color: var(--text-2)"'), t('The email', 13, 'var(--text-2)', 600), gap=6)
            + t(f'Subject: {subj}', 14, 'var(--fg)', 500) + t(body, 14) + muted('Emails and push name the committee, the room and the times only: never its title, a choice or a comment.', 12) + '</div>')
def r5_page(phone):
    head = title_block('Good morning, Farhana', lead('Tuesday, 24 November 2026', phone), phone)
    row = (f'<li style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 12px; padding: 12px 0; border-top: 1px solid var(--hover)">'
           + stack(f'<span style="font-size: 13px; color: var(--muted-fg)">{mono(LABEL)} · Management Credit Committee</span>', f'<span style="font-size: 15px; font-weight: 600">{TITLE}</span>',
                   muted('1 matter waiting for your sign-off · Closes Thu 26 Nov, 17:00 (in 2 days)', 13))
           + link_btn('Review', 'ReviewRoom' + P(phone) + '.dc.html', phone, 'primary', aria=f'Review {LABEL}') + '</li>')
    card = sec('hasRooms', panel(frow(h2('To review'), muted('Review rooms you are invited to, closing soonest first', 13), between=True)
                                 + f'<ul aria-label="To review" style="list-style: none; margin: 0; padding: 0">{row}</ul>', phone, 4))
    none = sec('noRooms', callout(t('Nothing to review. The To review card is not shown when there is nothing in it (this line is a board note).'), 'muted', 'info'))
    rest = callout(t('My meetings, My committees and the rest of Home follow here, as on the Home board.'), 'muted', 'list')
    notices = panel(h2('Notices') + muted('One of each kind, as they appear in Notifications. Each opens the room.', 13)
                    + sec('v.invitee', notice_list('invitee', phone) + email_card('invitee', phone)) + sec('v.secretary', notice_list('secretary', phone) + email_card('secretary', phone)), phone, 8)
    return fcol(head, new_line('R5'), sec('v.invitee', card + none), rest, notices, gap=16)
R5_JS = r"""
    const vk = this.props.viewer || 'invitee'; const v = { invitee: vk === 'invitee', secretary: vk === 'secretary' };
    const none = !!this.props.empty;
    const vals = Object.assign(base, { v: v, hasRooms: !none, noRooms: none, noop: () => {}, ro: false });
"""
R5_PROPS = '"viewer":{"editor":"enum","options":["invitee","secretary"],"default":"invitee"},"empty":{"editor":"boolean","default":false},'

# ================================================================ R6: the committee type's Review rooms tab
def t_rooms(phone):
    rr = rule_row_phone if phone else rule_row
    err = lambda m: sec('problems', f'<span style="font-size: 12px; color: var(--danger-fg)">{m}</span>')
    body = vsection('Review rooms', 'Invited people read papers and sign off on each matter by a deadline. A sign-off is advice to the committee, not a vote.',
        rr('Longest a room stays open', f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{num(30, phone, "Days", "72px")}<span style="font-size: 14px">days after it opens</span></div>' + err('Between 1 and 90 days.'), '1 to 90 days. Extending a room cannot go beyond it.')
        + rr('Reminder', f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{num(24, phone, "Hours before it closes", "72px")}<span style="font-size: 14px">hours before it closes</span></div>' + err('Between 0 and 168 hours.'),
             '0 to 168; 0 sends no reminder. It goes to invitees with a matter pending. The secretary can also remind by hand, at most once an hour.')
        + rr('Confirming it is you', rcheck('Signing off needs a fresh second factor', True, phone, 'Invitees enter their authenticator code if they have not in the last 30 minutes.'))
        + echo('A room stays open for at most 30 days. Invitees with a matter pending are reminded 24 hours before it closes. Signing off asks for a fresh second factor.',
               'Opened Mon 23 Nov at 10:00 to close Thu 26 Nov at 17:00 → reminders on Wed 25 Nov at 17:00; it can be extended up to Wed 23 Dec, 10:00.'), first=True)
    return fcol(body, muted('A room keeps the rules it opened with.', 12), gap=10, extra='; max-width: 900px')
def r6_page(phone):
    head = title_block('Management committee <span style="font-weight: 400; color: var(--muted-fg)">MGMT</span>', '', phone, sec('v.manager', sec('s.published', btn('New draft', 'noop', phone))), pill('Active', 'ok'), back=('Back to Committee types', 'CommitteeTypes' + P(phone) + '.dc.html'))
    picker_ = ''.join(sec('s.' + k, f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px"><span style="{"width: 100%" if phone else "width: 230px"}">{pselect([l, "Version 4 · Published", "Version 3 · Retired"] if k != "published" else [l, "Version 3 · Retired"], phone, 0, "230px", "Version")}</span>'
                      f'{pill(b, tone)}{muted(line_, 13)}</div>') for k, (l, b, tone, line_) in VSTATES.items())
    lines = (sec('c.open', t('Changes apply to every committee of this type from its next room: a room keeps the rules it opened with.', 13, 'var(--text-2)'))
             + sec('c.readOnly', callout(t('Only a draft can be changed. Start a new draft to change this type.'), 'muted', 'lock')))
    problems = sec('problems', '<div role="alert" style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--danger-border); border-radius: 8px; background: var(--danger-bg); color: var(--danger-fg); font-size: 13px"><strong style="font-weight: 600">Fix these before saving:</strong>'
                   '<ul style="margin: 0; padding-left: 18px"><li>Longest a room stays open: between 1 and 90 days.</li><li>Reminder: between 0 and 168 hours.</li></ul></div>')
    body = sec('t.rooms', f'<div style="{h("fsStyle")}">{t_rooms(phone)}</div>') + sec('t.changes', fcol(h3('What changes'), t('Review rooms: new; at most 30 days, a reminder 24 hours before, a fresh second factor to sign off.', 14), gap=6)) + sec('t.other', callout(t('This tab is as on the committee type board.'), 'muted', 'info'))
    bar_ = (f'<div style="position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; padding: 12px {"0" if phone else "16px"}; border-top: 1px solid var(--border); background: var(--bg)">'
            + sec('c.editable', btn('Save', 'saved', phone) + btn('Submit for review', 'op.submit', phone, 'primary'))
            + sec('c.reviewer', f'<span style="flex: 1; min-width: 220px">{area("", phone, rows=1, ph="Remark (required to send it back)")}</span>' + btn('Send back', 'noop', phone) + btn('Approve and publish', 'op.stepUp', phone, 'primary'))
            + '</div>')
    return fcol(head, new_line('R6'), picker_, lines, problems, tab_strip('Parts of the committee type', phone), body, bar_, gap=14)
R6_DIALOGS = {'submit': dict(title='Submit version 5 for review?', lead='A second administrator reviews it. It applies from each committee’s next room once it is published.', body=lambda phone: '', ok='Submit for review', refuse='Save your changes first.', toast='Submitted for review.'),
              'stepUp': dict(STEP_UP, refuse='Someone other than the submitter has to review it.', toast='Version 5 is published.')}
R6_JS = r"""
    const viewer = this.props.viewer || 'manager'; const v = { manager: viewer === 'manager', approver: viewer === 'approver' };
    const vk = this.props.version || 'draft'; const s = {}; ['draft', 'review', 'published'].forEach((k) => { s[k] = k === vk; });
    const editable = s.draft && v.manager, reviewer = s.review && v.approver;
    const c = { editable: editable, reviewer: reviewer, readOnly: !editable && !reviewer, open: s.draft || s.review };
    const TABDEFS = [['policy', 'Policy'], ['quorum', 'Quorum'], ['outcomes', 'Outcomes'], ['voting', 'Voting'], ['rooms', 'Review rooms'], ['terms', 'Terms'], ['agenda', 'Agenda'], ['meetings', 'Meetings'], ['minutes', 'Minutes'], ['actions', 'Actions'], ['changes', c.open ? 'Changes (1)' : 'Changes']];
    const tab = st.tab || (reviewer ? 'changes' : 'rooms');
    const t = { rooms: tab === 'rooms', changes: tab === 'changes' }; t.other = !t.rooms && !t.changes;
""" + dialogs_js(R6_DIALOGS) + r"""    const vals = Object.assign(base, { v: v, s: s, c: c, t: t, tabs: mkTabs(TABDEFS, tab, 'tab'), problems: editable && !!this.props.problems,
      saved: () => this.setState({ toast: 'Saved.' }), fsStyle: editable ? '' : 'pointer-events: none; opacity: 0.75', ro: !editable,
      dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => {} });
"""
R6_PROPS = ('"viewer":{"editor":"enum","options":["manager","approver"],"default":"manager"},"version":{"editor":"enum","options":["draft","review","published"],"default":"draft"},'
            '"problems":{"editor":"boolean","default":false},' + dlg_props(R6_DIALOGS))

# ================================================================ build
BOARDS = [  # name, title on the canvas, desktop height, title note key
    ('ReviewRooms', 'Review rooms: the committee’s Review rooms tab (R1)', 1000, 'rmListTitle'),
    ('ReviewRoom', 'Review rooms: the room — set-up, reading and signing off, tracker (R2–R4)', 1500, 'rmRoomTitle'),
    ('RoomsToReview', 'Review rooms: To review on Home and the notices (R5)', 1100, 'rmHomeTitle'),
    ('RoomPolicy', 'Review rooms: the committee type’s Review rooms tab (R6)', 1300, 'rmPolicyTitle'),
]
NOTE = (
    'Review rooms (Phase 5 E09): what is designed here, for the owner’s review before E09 T6 and T7 are built\n\n'
    '• A review room is a meeting of kind REVIEW (ADR-0083): invited people read a committee’s papers in the secure viewer (E03, with E04’s notes) and sign off on each matter, Approve, Comment or Decline, by a deadline. A sign-off is advice, not a vote.\n'
    '• R1 ReviewRooms: the committee’s Review rooms tab (Open, Drafts, Closed; New review room). Tweaks: `viewer` (secretary, member), `list`, `empty`; dialog create.\n'
    '• R2–R4 ReviewRoom: MCC R2/2026. Tweaks: `role` (invitee, officer), `state` (draft, open, closed, withdrawn), `panel` (matters, invitees, tracker), `signOff` (none, approved, changedSince), `others` (officersOnly, everyone: the owner’s question 1), `recusedOfficer`; dialogs signOff, stepUp, extend, close, withdraw, open, invite, remind.\n'
    '• R5 RoomsToReview: Home’s To review card and the notices, in memo and by email. Tweaks: `viewer` (invitee, secretary), `empty`.\n'
    '• R6 RoomPolicy: the committee type’s Review rooms tab (longest open, reminder, fresh second factor). Tweaks: `viewer`, `version`, `problems`.\n'
    '• Existing boards are unchanged; these are boards of their own drawn from the same pieces. Questions for the owner are in NOTES.md, “Review rooms (Phase 5 E09)”.')

if __name__ == '__main__':
    for phone in (False, True):
        sfx = P(phone)
        page(f'ReviewRooms{sfx}.dc.html', 'Management Credit Committee · Review rooms', 'Committees', f'Committees{sfx}.dc.html', phone, r1_page(phone), all_dialogs(R1_DIALOGS, phone), R1_PROPS, R1_JS, 1000)
        page(f'ReviewRoom{sfx}.dc.html', f'{LABEL} · Review room', 'Committees', f'Committees{sfx}.dc.html', phone, r2_page(phone), all_dialogs(ROOM_DIALOGS, phone), ROOM_PROPS, ROOM_JS, 1500)
        page(f'RoomsToReview{sfx}.dc.html', 'Home · To review', 'Home', f'Home{sfx}.dc.html', phone, r5_page(phone), '', R5_PROPS, R5_JS, 1100)
        admin_page(f'RoomPolicy{sfx}.dc.html', 'Management committee · Review rooms', 'Committee types', f'CommitteeTypes{sfx}.dc.html', phone, r6_page(phone), all_dialogs(R6_DIALOGS, phone), R6_PROPS, R6_JS, 1300)

    c = proj / 'canvas.json'; d = json.loads(c.read_text())
    mine = tuple(b for b, *_ in BOARDS)
    for k in [k for k in d['boards'] if k.split('.')[0].replace('Phone', '') in mine]: del d['boards'][k]  # placed afresh below
    d['order'] = [k for k in d['order'] if k.split('.')[0].replace('Phone', '') not in mine]
    for *_, key in BOARDS: d['notes'].pop(key, None)
    last = max(v['y'] + v.get('h', 900) for k, v in d['boards'].items() if v.get('page') == 'committees')
    y0 = last + 360  # rows are 360 apart; a row's title note sits 260 above its boards
    y = canvas_rows(d, 'committees', BOARDS, y0)
    d['notes'].setdefault('roomsNote', {'page': 'committees', 'x': 2030, 'y': y0, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
    d['notes']['roomsNote']['y'] = y0
    d['notes']['roomsNote']['text'] = NOTE
    if 'noteOrder' in d and 'roomsNote' not in d['noteOrder']: d['noteOrder'].append('roomsNote')
    c.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
    print('ok', y0, y)
