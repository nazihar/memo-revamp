"""Committee types (Committees canvas page): the list and a type's editor. Desktop and phone, in the administrator's shell
(Arif Rahman; Administration > Committee types).

Copy, rules and vocabularies from web/src/features/forum-types (ForumTypesPage, ForumTypePage and its Policy, Quorum,
Outcomes, Terms, Meetings, Minutes, Actions and Changes tabs) and meetings/agenda/TemplateTab (master, 2026-11-29).

The type shown is "Management committee" (MGMT), whose version 3 is the policy the Management Credit Committee shows on its
Policy tab. Draft v4 adds the "Independent" member attribute and a quorum condition on it, the Withdrawn outcome, papers due
7 working days before (was 5) and evidence when an action is marked as done: the Changes tab lists exactly these.

Tweaks: `viewer` (manager: forum.types.manage, who edits and submits; approver: forum.types.approve, who approves or sends
back), `version` (draft v4, review v4, published v3, retired v2), `tab`, `unsaved`, `problems` (the "Fix these before
saving" box), `sentBack` (the reviewer's remark on a draft), `dialog`, `error`. Read-only versions show the same controls,
disabled, without the add and remove buttons, as in the app. Safe to rerun.
"""
import json
from cm_kit import *

def h2(t, extra=''): return f'<h2 style="margin: 0; font-size: 16px; font-weight: 600{extra}">{t}</h2>'
def h3(t): return f'<h3 style="margin: 0; font-size: 15px; font-weight: 600">{t}</h3>'
P = PH_SUFFIX
def apage(name, title, phone, body, dialogs, props, js, hgt):
    """A page in the administrator's shell (kit.desk_pre / kit.phone_parts), Committee types marked."""
    return admin_page(name, title, 'Committee types', 'CommitteeTypes' + ('Phone' if phone else '') + '.dc.html', phone, body, dialogs, props, js, hgt)
def num(v, phone, aria='', w='96px'): return f'<input type="number" value="{v}"{f" aria-label=\"{aria}\"" if aria else ""} style="width: {w}; height: {"44px" if phone else "36px"}; padding: 0 10px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: {"16px" if phone else "14px"}; font-variant-numeric: tabular-nums">'
def iconbtn(icon, aria, phone):
    return f'<button type="button" class="ghost" aria-label="{aria}" style="display: inline-flex; align-items: center; justify-content: center; width: {"44px" if phone else "32px"}; height: {"44px" if phone else "32px"}; flex-shrink: 0; border: 0; border-radius: 6px; background: transparent; color: var(--muted-fg); cursor: pointer">{svg(I[icon], 15)}</button>'
TRASH = '<path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>'
I.update({'trash': TRASH, 'up': '<path d="m18 15-6-6-6 6"></path>', 'downc': '<path d="m6 9 6 6 6-6"></path>'})
ED = lambda html: sec('c.editable', html)   # add and remove controls exist only on an editable draft
V4 = lambda new, old: sec('c.v4', new) + sec('c.old', old)
def section(title, body, first=False, lead_=''):
    return (f'<section style="display: flex; flex-direction: column; gap: 12px; {"" if first else "padding-top: 16px; border-top: 1px solid var(--border)"}">{h3(title)}'
            + (muted(lead_, 13) if lead_ else '') + body + '</section>')
def col(html, w='720px'): return f'<div style="display: flex; flex-direction: column; gap: 16px; max-width: {w}">{html}</div>'

# ================================================================ the list
TYPES = [('Board', 'BOARD', 'v2', 'None', True, 'None'), ('Board audit committee', 'BAUD', 'v1', 'None', True, 'None'), ('Board committee', 'BCOM', 'v3', 'In review v4 · Nusrat Jahan', True, '2'),
         ('Management committee', 'MGMT', 'v3', 'Draft v4', True, '4'), ('Working group', 'WG', 'Not yet', 'Draft v1', False, 'None')]
def list_page(phone):
    act = sec('v.manager', btn('New committee type', 'op.newType', phone, 'primary', 'plus'))
    head = title_block('Committee types', lead('The policy of each kind of committee: who makes a quorum, the decisions it records and how long members serve. Every change is reviewed by a second administrator before it applies.', phone), phone, act)
    st = lambda on: badge('Active', 'ok') if on else badge('Switched off', 'neutral')
    href = 'CommitteeType' + P(phone) + '.dc.html'
    if phone:
        items = [stack(f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px"><a href="{href}" style="font-weight: 500; color: var(--fg)">{n}</a>{st(on)}</span>', muted(f'<span style="{MONO}">{c}</span> · Published: {pb} · Committees: {cm}', 12), muted(f'Changes: {ch}', 12)) for n, c, pb, ch, on, cm in TYPES]
        lst = plist('Committee types of the organisation', items)
    else:
        rows = [[f'<a href="{href}" style="font-weight: 500; color: var(--fg)">{n}</a>', f'<span style="{MONO}; font-size: 13px">{c}</span>', pb, cm, ch, st(on)] for n, c, pb, ch, on, cm in TYPES]
        lst = table('Committee types of the organisation', [('Name', '', False), ('Code', '110px', False), ('Published', '110px', False), ('Committees', '120px', False), ('Changes', '260px', False), ('Status', '130px', False)], rows, 900)
    return head + lst
def d_new(phone):
    return '\n'.join([F('Name', inp('', phone), phone, req=True, err=('newType_name', 'Required.')),
                      F('Code', inp('', phone, mono=True).replace('width: 100%', 'width: 160px'), phone, req=True, hint='Up to 10 capital letters, digits or hyphens. It cannot be changed later.', err=('newType_code', 'Use 1 to 10 capital letters, digits or hyphens.')),
                      radios('Start from', 'nt-from', ['Blank', 'Board', 'Board committee', 'Board audit committee', 'Management committee'], 0, phone)
                      + muted('An example to edit, taken from published charters. Nothing applies until it is reviewed.', 12)])
LIST_DIALOGS = {'newType': dict(title='New committee type', lead='', body=d_new, ok='Create draft', req=['name', 'code'], refuse='Another committee type has this code.', toast='Draft v1 created.')}
LIST_JS = r"""
    const viewer = this.props.viewer || 'manager';
    const v = { manager: viewer === 'manager', approver: viewer === 'approver' };
""" + dialogs_js(LIST_DIALOGS) + """    const vals = Object.assign(base, { v: v, dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false });
"""
LIST_PROPS = '"viewer":{"editor":"enum","options":["manager","approver"],"default":"manager"},' + dlg_props(LIST_DIALOGS)

# ================================================================ the editor: tabs
def t_policy(phone):
    attr_row = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px"><input type="checkbox" checked aria-label="Use Independent" style="width: 16px; height: 16px; margin: 0; accent-color: var(--primary)">'
                f'{inp("Independent", phone).replace("width: 100%", "width: 220px").replace("<input", "<input aria-label=\"Label of the attribute independent\"", 1)}<span style="{MONO}; font-size: 12px; color: var(--muted-fg)">key: independent</span></div>')
    sug = lambda l, k: f'<div style="display: flex; align-items: center; gap: 10px">{check(l, False, phone)}<span style="{MONO}; font-size: 12px; color: var(--muted-fg)">key: {k}</span></div>'
    attrs = ('<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 4px; font-size: 14px; font-weight: 500">Member attributes</legend>'
             + muted('Used in quorum rules and shown on the roster.', 12) + V4(attr_row, sug('Independent', 'independent')) + sug('Non-executive', 'nonExecutive') + sug('Management', 'management')
             + ED(f'<div>{btn("Add attribute", "noop", phone, "outline", "plus")}</div>') + '</fieldset>')
    return col('\n'.join([F('Name', inp('Management committee', phone), phone), F('Description', area('Committees of senior management that decide within the limits the Board delegates to them.', phone, rows=2), phone, opt=True),
                          F('Default classification', sel(['Lowest level', 'Internal', 'Restricted', 'Confidential', 'Strictly confidential'], phone, 3).replace('width: 100%', 'width: 240px'), phone),
                          F('Keep records for (years after the meeting)', num(10, phone), phone, hint='Kept now, acted on later by records management. Leave it empty for no policy yet.'), attrs]))
Q_NEW = 'More than half of the voting members in office, and never fewer than 3, including the chair or a vice-chair, with at least 1 of them independent.'
Q_OLD = 'More than half of the voting members in office, and never fewer than 3, including the chair or a vice-chair.'
def t_quorum(phone):
    rowq = lambda label, ctl, hint='': (f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "160px 1fr"}; gap: 8px 12px; padding: 12px 0; border-top: 1px solid var(--hover)"><span style="font-size: 14px; font-weight: 500">{label}</span>'
                                       f'<div style="display: flex; flex-direction: column; gap: 6px">{ctl}' + (muted(hint, 12) if hint else '') + '</div></div>')
    r = lambda name, opts, s: ''.join(f'<label style="display: flex; align-items: center; gap: 8px; font-size: 14px; {"min-height: 40px" if phone else ""}"><input type="radio" name="{name}"{" checked" if i == s else ""} style="margin: 0; accent-color: var(--primary)">{o}</label>' for i, o in enumerate(opts))
    chip = lambda n: f'<button type="button" aria-label="Remove {n}" style="display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 8px 0 10px; border: 1px solid var(--border); border-radius: 15px; background: var(--bg); color: var(--fg); font-size: 13px">{n}{svg(I["x"], 12)}</button>'
    req = (f'<div role="group" aria-label="Requirement 1" style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{chip("Chair")}{chip("Vice-chair")}'
           + f'<span style="width: 150px">{sel(["Add a role…", "Secretary", "Member"], phone)}</span>' + muted('(any one of them)', 13) + iconbtn('trash', 'Remove requirement 1', phone) + '</div>'
           + ED(f'<div>{btn("Add another requirement", "noop", phone, "outline", "plus")}</div>'))
    cond = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px"><span style="width: 120px">{sel(["at least", "a majority"], phone)}</span>{num(1, phone, "Condition 1: number", "72px")}'
            + '<span style="font-size: 14px">must be</span>' + f'<span style="width: 160px">{sel(["Independent"], phone)}</span>' + iconbtn('trash', 'Remove condition 1', phone) + '</div>')
    present = (V4(cond, muted('No condition on who they are.', 13)) + ED(f'<div>{btn("Add condition", "noop", phone, "outline", "plus")}</div>')
               + check('Alternates count for the member they replace', True, phone) + check('Members attending remotely count', True, phone) + check('Members who declared a conflict on an item count for that item', False, phone))
    builder = ('<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column"><legend style="' + SR + '">Quorum rule</legend>'
               + rowq('Who counts', r('q-who', ['Voting members', 'All members'], 0), 'Observers and standing invitees never count.')
               + rowq('Out of', r('q-of', ['Members in office on the day', 'A fixed number of seats'], 0))
               + rowq('How many', r('q-how', ['More than half', 'A fraction', 'A fixed number'], 0))
               + rowq('Never fewer than', num(3, phone, 'Never fewer than')) + rowq('Must include', req) + rowq('Of those present', present) + '</fieldset>')
    words = (f'<div style="display: flex; flex-direction: column; gap: 6px"><h3 style="margin: 0; font-size: 13px; font-weight: 600">In words</h3><p aria-live="polite" style="margin: 0; font-size: 14px">' + V4(Q_NEW, Q_OLD) + '</p>'
             + f'<ul style="margin: 0; padding-left: 18px; font-size: 13px; color: var(--muted-fg)"><li>Alternates count for the member they replace, for the number of members only.</li><li>Members attending remotely count.</li><li>Members with a conflict on an item do not count for that item.</li></ul></div>')
    example = '<div style="display: flex; flex-direction: column; gap: 4px"><h3 style="margin: 0; font-size: 13px; font-weight: 600">Example</h3><span style="font-size: 14px">With 5 voting members in office, 3 must attend.</span></div>'
    verdict_bad = (f'<div role="status" style="display: flex; gap: 8px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--danger-border, var(--border)); background: var(--danger-bg, var(--subtle)); color: var(--danger-fg); font-size: 13px">{svg(I["x"], 15, " style=\"flex-shrink: 0; margin-top: 1px\"")}'
                   '<span style="display: flex; flex-direction: column; gap: 2px"><strong style="font-weight: 600">Not quorate</strong><span>• Needs 1 independent members, has 0.</span></span></div>')
    verdict_ok = f'<div role="status" style="display: flex; gap: 8px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ok-border); background: var(--ok-bg); color: var(--ok-fg); font-size: 13px">{svg(I["check"], 15)}Quorate: 3 present; 3 needed.</div>'
    tryit = ('<div style="display: flex; flex-direction: column; gap: 8px"><h3 style="margin: 0; font-size: 13px; font-weight: 600">Try it</h3>' + muted('Sample numbers only; nothing is saved.', 12)
             + f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">{F("Voting members in office", num(5, phone, w="100%"), phone)}{F("Present", num(3, phone, w="100%"), phone)}</div>'
             + check('The chair or a vice-chair present', True, phone) + V4(F('Independent among those present', num(0, phone), phone) + verdict_bad, verdict_ok) + '</div>')
    side = f'<aside style="display: flex; flex-direction: column; gap: 16px; padding: 14px 16px; border-radius: 10px; background: var(--subtle); {"" if phone else "position: sticky; top: 16px"}">{words}{example}{tryit}</aside>'
    return f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "minmax(0, 1fr) 360px"}; gap: 20px; align-items: start">{builder}{side}</div>'
OUTS = [('Approved', 'Sanctioned', True, True), ('Approved with conditions', 'Sanctioned with conditions', True, True), ('Rejected', 'Declined', True, True), ('Deferred', 'Deferred', True, False),
        ('Returned for more information', 'Sent back', True, False), ('Referred to another committee', 'Referred to another committee', False, False), ('Noted', 'Noted', True, False), ('Withdrawn', 'Withdrawn', None, False)]
def t_outcomes(phone):
    def cb(on, aria): return f'<input type="checkbox"{" checked" if on else ""} aria-label="{aria}" style="width: 16px; height: 16px; margin: 0; accent-color: var(--primary)">'
    rows = []
    for m, l, on, numd in OUTS:
        onc = V4(cb(True, f'Use {m}'), cb(False, f'Use {m}')) if on is None else cb(on, f'Use {m}')
        lab = inp(l, phone).replace('<input', f'<input aria-label="Label for {m}"' + ('' if on else ' disabled'), 1)
        rows.append([m, onc, lab, cb(numd, f'Number {m} decisions as resolutions')])
    if phone:
        items = ''.join(f'<li style="display: flex; flex-direction: column; gap: 6px; padding: 12px 0; border-top: 1px solid var(--hover)"><span style="display: flex; align-items: center; gap: 10px; font-weight: 500">{o}{m}</span>{l}<label style="display: flex; align-items: center; gap: 8px; font-size: 13px">{n}Numbered as a resolution</label></li>' for m, o, l, n in rows)
        tbl = f'<ul aria-label="Outcomes and their labels" style="list-style: none; margin: 0; padding: 0">{items}</ul>'
    else:
        th = ''.join(f'<th scope="col" style="height: 36px; {TH}">{x}</th>' for x in ('On', 'Meaning (fixed)', 'Label', 'Numbered as a resolution'))
        body = ''.join(f'<tr style="border-top: 1px solid var(--hover)"><td style="padding: 8px 12px; width: 50px">{o}</td><th scope="row" style="padding: 8px 12px; text-align: left; font-weight: 500">{m}</th><td style="padding: 8px 12px; width: 320px">{l}</td><td style="padding: 8px 12px; width: 190px; text-align: center">{n}</td></tr>' for m, o, l, n in rows)
        tbl = f'<div style="{CARD}; padding: 4px 8px"><table style="width: 100%; border-collapse: collapse; font-size: 14px"><caption style="{SR}">Outcomes and their labels</caption><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table></div>'
    effects = [('Approved', 'The memo continues on its route.'), ('Approved with conditions', 'The memo continues on its route; the conditions are recorded with the decision.'), ('Rejected', 'The memo is rejected and its route ends.'),
               ('Deferred', 'The memo keeps waiting for a later meeting.'), ('Returned for more information', 'The memo goes back to the person who raised it.'), ('Referred to another committee', 'The memo keeps waiting while the other committee considers it.'),
               ('Noted', 'The memo continues on its route.'), ('Withdrawn', 'The item is taken off the agenda; the memo stays with the committee until the secretary returns it or places it again.')]
    det = ('<details style="font-size: 14px"><summary style="cursor: pointer; font-weight: 500">What each meaning does to a memo waiting for the decision</summary><dl style="margin: 8px 0 0; display: flex; flex-direction: column; gap: 6px">'
           + ''.join(f'<div><dt style="font-weight: 500">{m}</dt><dd style="margin: 0; color: var(--text-2)">{e}</dd></div>' for m, e in effects) + '</dl></details>')
    return col(muted('The decisions this committee records. The labels are yours; the meanings are fixed.', 14) + tbl + det, '900px')
def t_terms(phone):
    rem = lambda n, v: f'<div style="display: flex; align-items: center; gap: 8px">{num(v, phone, f"Reminder {n}, days before a term ends")}<span style="font-size: 14px">days before a term ends</span>' + ED(iconbtn('trash', f'Remove reminder {n}', phone)) + '</div>'
    reminders = ('<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 4px; font-size: 14px; font-weight: 500">Remind the secretary</legend>'
                 + muted('Days before a term ends; up to three reminders.', 12) + rem(1, 60) + rem(2, 30) + ED(f'<div>{btn("Add a reminder", "noop", phone, "outline", "plus")}</div>') + '</fieldset>')
    papers = section('Papers for meetings', '\n'.join([
        F('Papers due (working days before a meeting)', V4(num(7, phone), num(5, phone)), phone, hint='From 0 (the day of the meeting) to 30. A paper aimed at a closer meeting is late.'),
        F('Late papers', sel(['Allowed only if the chair agrees', 'Allowed, marked late', 'Held for the next meeting'], phone, 0).replace('width: 100%', 'width: 300px'), phone, hint='Applies when a paper goes on an agenda after the deadline.'),
        F('Remind the secretaries after (working days)', num(5, phone), phone, hint='From 1 to 30. One reminder when a paper has waited this long without being triaged.')]), lead_='Working days follow the organisation’s business calendar.')
    return col('\n'.join([F('Usual term of office (months)', num(12, phone), phone, hint='Filled in when a member is added; it can be changed for each member.'),
                          F('Most consecutive terms', num(3, phone), phone, hint='A warning on renewal, never a block.'), reminders, papers]))
AGENDA_T = [('Opening', False, False, False, [('Welcome and apologies', 'Welcome and apologies', 'For noting', 5), ('Declarations of interest', 'Declarations of interest', 'For noting', 5),
                                             ('Minutes of the last meeting', 'Minutes of the last meeting', 'For noting', 5), ('Matters arising and actions', 'Matters arising and actions', 'For discussion', 10)]),
            ('Credit proposals', False, False, True, []), ('For noting', True, False, False, []), ('Close', False, False, False, [('Any other business', 'Any other business', 'For discussion', 10)])]
KINDS = ['Other', 'Welcome and apologies', 'Declarations of interest', 'Minutes of the last meeting', 'Matters arising and actions', 'Any other business']
def t_agenda(phone):
    chair = check('<strong style="font-weight: 600">The chair agrees the agenda before it is first published</strong>', True, phone, 'The secretary can record an agreement the chair gave by email or in person.')
    cards = ''
    for i, (t, consent, members, lands, items) in enumerate(AGENDA_T):
        menu = row_menu(f'as{i}', f'Actions for the section {t}', [('Move section up', 'noop', False), ('Move section down', 'noop', False), ('Remove section', 'noop', True)], phone)
        irows = ''.join(f'<li style="display: grid; grid-template-columns: {"1fr" if phone else "1.4fr 1.2fr 0.9fr 80px 32px"}; gap: 8px; align-items: end; padding: 8px 0; border-top: 1px solid var(--hover)">'
                        + F('Standing item', inp(title, phone), phone) + F('Kind', sel(KINDS, phone, KINDS.index(kind)), phone) + F('Purpose', sel(['For decision', 'For discussion', 'For noting'], phone, ['For decision', 'For discussion', 'For noting'].index(pur)), phone)
                        + F('Minutes', num(mins, phone, w='100%'), phone) + ED(row_menu(f'ai{i}{j}', f'Actions for {title}', [('Move up', 'noop', False), ('Move down', 'noop', False), ('Remove standing item', 'noop', True)], phone)) + '</li>' for j, (title, kind, pur, mins) in enumerate(items))
        cards += (f'<section style="{CARD}; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px">'
                  + f'<div style="display: flex; align-items: flex-end; gap: 8px"><div style="flex: 1">{F("Section title", inp(t, phone), phone)}</div>{ED(menu)}</div>'
                  + f'<div style="display: flex; flex-wrap: wrap; gap: 6px 18px">{check("Consent section", consent, phone)}{check("Members only", members, phone)}{check("New items land here", lands, phone)}</div>'
                  + (f'<ul aria-label="Standing items of {t}" style="list-style: none; margin: 0; padding: 0">{irows}</ul>' if items else '')
                  + ED(f'<div>{btn("Add standing item", "noop", phone, "ghost", "plus", aria=f"Add standing item to {t}")}</div>') + '</section>')
    return col(chair + h3('Standard agenda') + muted('New meetings start from this; meetings already started keep theirs.', 13) + cards + ED(f'<div>{btn("Add section", "noop", phone, "outline", "plus")}</div>'), '900px')
def t_meetings(phone):
    return col('\n'.join([
        section('Calendar invitations', radios('Title in the calendar', 'mt-title', ['The meeting\'s title or the committee\'s name', 'A neutral title'], 0, phone), True, 'Use a neutral title for committees whose name should not appear in people’s calendars.'),
        section('Replies', F('Ask for replies by (working days before the meeting)', num(2, phone), phone, hint='From 0 (no deadline) to 10.')
                + check('Remind those who have not replied, on the deadline day', True, phone) + check('Remind everyone attending the working day before the meeting', True, phone)),
        section('Decisions without a quorum', radios('', 'mt-q', ['Never allowed', 'Allowed with a reason, to be ratified at a later quorate meeting'], 1, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '')
                + muted('The secretary gives the reason when recording the decision, and the chair and the other secretaries are told.', 12))]))
def t_minutes(phone):
    part = lambda name, ctl='': (f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px"><span style="width: 130px; font-size: 14px; font-weight: 500">{name}</span>{ctl}'
                                 + f'<span style="margin-left: auto; display: inline-flex">' + ED(iconbtn('up', f'Move {name} earlier', phone) + iconbtn('downc', f'Move {name} later', phone) + iconbtn('trash', f'Remove {name}', phone)) + '</span></li>')
    txt = lambda v: inp(v, phone, mono=True).replace('width: 100%', 'width: 90px')
    parts = ('<ol style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px">' + part('Committee code') + part('Text', txt('/')) + part('Year', f'<span style="width: 110px">{sel(["2026", "26"], phone)}</span>')
             + part('Text', txt('/')) + part('Sequence', f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px">Digits {txt("3").replace("width: 90px", "width: 60px")}</span>') + '</ol>'
             + ED('<div style="display: flex; flex-wrap: wrap; gap: 6px">' + ''.join(btn(n, 'noop', phone, 'outline', 'plus', aria=f'Add {n}') for n in ('Text', 'Committee code', 'Year', 'Financial year', 'Meeting number', 'Sequence')) + '</div>'))
    example = f'<div aria-live="polite" style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 8px; background: var(--subtle)"><strong style="font-size: 13px; font-weight: 600">Example</strong><span style="{MONO}; font-size: 13px">MCC/2026/031 — the first of the next period: MCC/2027/001</span></div>'
    probs = (f'<div role="alert" style="display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--danger-border); border-radius: 8px; background: var(--danger-bg); color: var(--danger-fg); font-size: 13px"><strong style="font-weight: 600">Problems to fix in Word before the version is submitted</strong>'
             + '<span style="display: flex; flex-direction: column; gap: 2px"><span>&#123;&#123;meeting.venue&#125;&#125; is not a known tag</span><span style="color: var(--text-2)">Body, paragraph 4: “Venue: &#123;&#123;meeting.venue&#125;&#125;” Did you mean &#123;&#123;meeting.place&#125;&#125;?</span></span>'
             + '<span style="display: flex; flex-direction: column; gap: 2px"><span>A section is opened and not closed, or closed and not opened</span><span style="color: var(--text-2)">Body, paragraph 18: “&#123;&#123;#items&#125;&#125; Item &#123;&#123;item.number&#125;&#125;”</span></span></div>'
             + f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--warn-border); border-radius: 8px; background: var(--warn-bg); color: var(--warn-fg); font-size: 13px"><strong style="font-weight: 600">Worth changing</strong>'
             + '<span style="display: flex; flex-direction: column; gap: 2px"><span>&#123;&#123;committee&#125;&#125; still works but has a newer name</span><span style="color: var(--text-2)">Header, paragraph 1: “&#123;&#123;committee&#125;&#125; minutes” Did you mean &#123;&#123;committee.name&#125;&#125;?</span></span></div>')
    uploaded = (f'<span style="font-size: 14px">MCC minutes template.docx (34 KB)</span>' + ED(f'<div style="opacity: 0.5">{btn("Preview with a sample meeting", "noop", phone)}</div>') + probs
                + ED(F('Replace the template…', '<input type="file" accept=".docx" style="font-size: 14px">', phone, hint='A .docx file, at most 10 MB. Macros, embedded objects, links to other files and field codes are refused.')))
    template = (sec('tpl.problems', uploaded) + sec('tpl.builtin', f'<span style="font-size: 14px">Built-in template</span>' + ED(f'<div>{btn("Preview with a sample meeting", None, phone, href="DocViewer" + P(phone) + ".dc.html")}</div>')
                + ED(F('Upload a Word template…', '<input type="file" accept=".docx" style="font-size: 14px">', phone, hint='A .docx file, at most 10 MB. Macros, embedded objects, links to other files and field codes are refused.')))
                + '<div style="display: flex; flex-direction: column; gap: 4px"><span style="font-size: 13px; font-weight: 500">Tags it uses</span>'
                + f'<span style="{MONO}; font-size: 12px; color: var(--text-2)">&#123;&#123;committee.name&#125;&#125; &#123;&#123;meeting.number&#125;&#125; &#123;&#123;meeting.date&#125;&#125; &#123;&#123;attendance.present&#125;&#125; &#123;&#123;#items&#125;&#125; &#123;&#123;item.title&#125;&#125; &#123;&#123;item.decision&#125;&#125; &#123;&#123;/items&#125;&#125;</span></div>'
                + '<details><summary style="font-size: 14px; cursor: pointer">List of tags</summary></details>')
    return col('\n'.join([
        section('How minutes are approved', radios('', 'mn-how', ['At the next meeting (as “Minutes of the previous meeting”)', 'By circulation, then noted at the next meeting'], 1, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '')
                + f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "1fr 1fr"}; gap: 12px">' + F('Working days members have to comment', num(5, phone), phone, hint='1 to 20. No answer counts as “no comments”.')
                + F('Remind the secretary after this many working days', num(10, phone), phone, hint='1 to 30: when the minutes are not circulated this long after the meeting.') + '</div>', True,
                'Every committee of this type follows the same path: the chair reviews the draft, members comment, then the chair approves.'),
        section('When a memo moves on after the committee decides', radios('', 'mn-memo', ['When the meeting is marked as held', 'When the minutes are approved'], 0, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '')
                + muted('Choose “When the minutes are approved” only when the committee’s charter requires it.', 12)),
        section('Resolution numbers', parts + radios('Start again', 'mn-reset', ['Every calendar year', 'Every financial year', 'Never'], 0, phone) + example,
                lead_='The parts of the number in order. Numbers are given when the meeting is marked as held, in agenda order, and at once for a decision recorded later.'),
        section('Minutes template', template)]), '820px')
def t_actions(phone):
    preset = ED(f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; padding: 12px; border-radius: 8px; background: var(--subtle)">'
                + f'<div style="flex: 1; min-width: 220px">{F("Start from an example", sel(["Choose an example", "Board", "Board committee", "Board audit committee", "Management committee"], phone), phone, hint="Copies only the actions settings of the example. Nothing applies until the version is published.")}</div>'
                + btn('Use these values', 'noop', phone) + '</div>')
    wd = lambda v, aria: f'<span style="display: inline-flex; align-items: center; gap: 8px">{num(v, phone, aria)}<span style="font-size: 14px">working days</span></span>'
    body = '\n'.join([
        F('Amber when due within', wd(3, 'Amber when due within'), phone, hint='Working days, 1 to 60.'),
        section('“No recent update” after', check('Use the “no recent update” rule', True, phone) + F('“No recent update” after', num(10, phone), phone, hint='Working days without an update, 5 to 120, after which an action shows as amber.')),
        section('A new due date needs', radios('', 'ac-date', ['The secretary’s agreement', 'The chair’s agreement', 'Only a reason: the owner changes it, and the secretaries are told'], 0, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '') + muted('The original date is always shown beside the new one.', 12)),
        section('Actions are verified by', radios('', 'ac-ver', ['A secretary', 'The chair'], 0, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '') + muted('Never the owner or someone involved in the action: another secretary, or the vice-chair, does it.', 12)
                + V4(check('Evidence is required when an action is marked as done', True, phone), check('Evidence is required when an action is marked as done', False, phone))),
        section('Default due date', radios('', 'ac-due', ['The next meeting', 'A number of working days'], 0, phone).replace('<legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500"></legend>', '') + F('Working days', num(20, phone), phone, hint='1 to 120. Also used when no next meeting is scheduled.')),
        section('Ask owners for an update', check('Ask owners for an update before the papers are due', True, phone) + F('Working days before the papers are due', num(5, phone), phone, hint='1 to 20. Owners of open actions with no update since the last meeting are asked once.')),
        F('Reminders and escalation follow the workflow', sel(['Action item', 'Action item for board committees'], phone).replace('width: 100%', 'width: 320px'), phone, hint='A published workflow for action items. Running actions keep the version they started on.')
        + f'<a href="WorkflowBuilder{P(phone)}.dc.html" style="font-size: 14px; color: var(--fg)">Open in the builder</a>'])
    return col(muted('How this type’s committees track their actions. Changes are reviewed by a second administrator, and apply to open actions from their next change.', 14) + preset + body, '760px')
CHANGES = [('Member attribute “Independent”', None, 'Independent'), ('Quorum', Q_OLD, Q_NEW), ('Outcome “Withdrawn”', None, 'Withdrawn'),
           ('Papers due (working days before a meeting)', '5', '7'), ('Actions: evidence required when marked as done', 'No', 'Yes')]
IMPACT = [('Asset Liability Committee', 'ALCO 12/2026, 22 Dec', '11 Dec (was 15 Dec)', False), ('Executive Committee', 'EXCO 12/2026, 9 Dec', '30 Nov (was 2 Dec)', True),
          ('Management Credit Committee', 'MCC 13/2026, 16 Dec', '7 Dec (was 9 Dec)', False), ('Retail Credit Committee', 'RCC 12/2026, 10 Dec', '1 Dec (was 3 Dec)', False)]
def impact(phone):
    q = lambda ok: ('2 members are marked Independent: quorate as now' if ok else f'<span style="color: var(--warn-fg)">No member is marked Independent: not quorate under the new rule</span>')
    if phone:
        lst = plist('Committees this version applies to', [stack(f'<span style="font-weight: 500">{n}</span>', muted(f'Next meeting {m}', 12), f'<span style="font-size: 13px">Papers due {pd}</span>', f'<span style="font-size: 13px">{q(ok)}</span>') for n, m, pd, ok in IMPACT])
    else:
        lst = table('Committees this version applies to', [('Committee', '', False), ('Next meeting', '190px', False), ('Papers due', '170px', False), ('Quorum', '', False)],
                    [[f'<span style="font-weight: 500">{n}</span>', m, pd, f'<span style="font-size: 13px">{q(ok)}</span>'] for n, m, pd, ok in IMPACT], 760)
    warn = (f'<div role="note" style="display: flex; gap: 8px; padding: 10px 12px; border: 1px solid var(--warn-border); border-radius: 8px; background: var(--warn-bg); color: var(--warn-fg); font-size: 14px">{svg(I["tri"], 16, " style=\"flex-shrink: 0; margin-top: 2px\"")}'
            '<span>3 of 4 committees have no member marked Independent. From their next meeting they would not be quorate under this rule. Mark their independent members first, or drop the condition.</span></div>')
    more = '<ul style="margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 14px"><li>Evidence: 31 open actions will need a file when they are marked as done.</li><li>Withdrawn: a new outcome on the decision form from each committee’s next meeting.</li></ul>'
    return (f'<section id="impact" style="display: flex; flex-direction: column; gap: 10px">' + h3('Who this affects')
            + muted('From each committee’s next meeting. A meeting already started keeps the policy it started with. New, not in the app yet (IMPROVEMENTS 33).', 13) + warn + lst + more + '</section>')
def t_changes(phone):
    arrow = f'<span aria-hidden="true" style="color: var(--muted-fg)"> → </span><span style="{SR}">changes to</span>'
    li = ''.join(f'<li style="padding: 10px 14px; border-top: 1px solid var(--hover); font-size: 14px; line-height: 1.5"><strong style="font-weight: 600">{w}:</strong> '
                 + (f'{badge("Added", "ok")} {a}' if b is None else f'<span style="color: var(--muted-fg)">{b}</span>{arrow}{a}') + '</li>' for w, b, a in CHANGES)
    lst = f'<ul aria-label="Changes" style="list-style: none; margin: 0; padding: 0; {CARD}">{li.replace("border-top: 1px solid var(--hover); ", "", 1)}</ul>'
    return col(sec('c.v4', impact(phone) + h3('What changes') + muted('What this version changes compared with the published one.', 14) + lst) + sec('c.old', '<p style="margin: 0; font-size: 14px">No changes.</p>'), '900px')

# ================================================================ the editor: page
TABS = [('policy', 'Policy', t_policy), ('quorum', 'Quorum', t_quorum), ('outcomes', 'Outcomes', t_outcomes), ('terms', 'Terms', t_terms), ('agenda', 'Agenda', t_agenda),
        ('meetings', 'Meetings', t_meetings), ('minutes', 'Minutes', t_minutes), ('actions', 'Actions', t_actions), ('changes', 'Changes', t_changes)]
VSTATES = {'draft': ('v4 · Draft', 'Draft', 'neutral'), 'review': ('v4 · In review', 'In review', 'warn'), 'published': ('v3 · Published', 'Published', 'ok'), 'retired': ('v2 · Retired', 'Retired', 'neutral')}
def editor_page(phone):
    acts = sec('v.manager', sec('c.canNewDraft', btn('New draft', 'noop', phone)) + btn('Switch off', 'noop', phone))
    head = title_block('Management committee (MGMT)', f'<a href="CommitteeTypes{P(phone)}.dc.html" style="font-size: 14px; color: var(--fg)">All committee types</a>', phone, acts, badge('Active', 'ok'))
    opts = lambda k: {'draft': ['v4 · Draft', 'v3 · Published', 'v2 · Retired', 'v1 · Retired'], 'review': ['v4 · In review', 'v3 · Published', 'v2 · Retired', 'v1 · Retired'],
                      'published': ['v3 · Published', 'v2 · Retired', 'v1 · Retired'], 'retired': ['v2 · Retired', 'v3 · Published', 'v1 · Retired']}[k]
    picker_ = ''.join(sec('s.' + k, f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px"><div style="display: flex; flex-direction: column; gap: 6px; {"width: 100%" if phone else "width: 230px"}"><label style="font-size: 13px; font-weight: 500">Version</label>{sel(opts(k), phone)}</div>{muted("Published: v3", 13)}</div>') for k in VSTATES)
    vhead = ''.join(sec('s.' + k, f'<div style="display: flex; align-items: center; gap: 8px">{h2(l)}{badge(st_, tone)}</div>') for k, (l, st_, tone) in VSTATES.items())
    lines = (sec('s.review', muted('Submitted by Nusrat Jahan, 16 Nov 2026, 14:20', 13)) + sec('c.open', '<span style="font-size: 14px">Changes apply to every committee of this type from its next meeting.</span>')
             + '<span style="font-size: 14px">Used by 4 committees: Asset Liability Committee, Executive Committee, Management Credit Committee, Retail Credit Committee.</span>'
             + sec('c.v4', f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 14px; color: var(--warn-fg)">{svg(I["tri"], 14)}Impact: 4 committees from their next meeting · 1 warning<button type="button" class="ghost" onClick="{{{{goImpact}}}}" style="padding: 0; border: 0; background: transparent; color: var(--fg); font-size: 14px; font-weight: 500; text-decoration: underline; cursor: pointer">See the impact</button></span>')
             + sec('c.remark', '<span style="font-size: 14px">Reviewer’s remark: Keep the papers deadline at 5 days; 7 is too long for monthly meetings.</span>')
             + sec('c.readOnly', muted('Only a draft can be changed. Start a new draft to change this type.', 13)))
    draft_acts = sec('c.editable', f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">' + sec('unsaved', muted('Unsaved changes. Save before submitting.', 13))
                     + sec('unsaved', btn('Save', 'saved', phone)) + sec('saved_', f'<span style="opacity: 0.5">{btn("Save", "noop", phone)}</span>')
                     + sec('unsaved', f'<span style="opacity: 0.5">{btn("Submit for review", "noop", phone, "primary")}</span>') + sec('saved_', btn('Submit for review', 'submitted', phone, 'primary')) + '</div>')
    panel = (f'<section style="{CARD}; padding: {"14px" if phone else "14px 18px"}; display: flex; {"flex-direction: column" if phone else "align-items: flex-start; justify-content: space-between"}; gap: 12px">'
             f'<div style="display: flex; flex-direction: column; gap: 4px">{vhead}{lines}</div>{draft_acts}</section>')
    reviewer = sec('c.reviewer', f'<section style="display: flex; flex-direction: column; gap: 8px; padding: 14px; border-radius: 10px; background: var(--subtle)">'
                   + F('Remark', area('', phone, rows=2), phone, hint='Required to send it back; optional when approving.')
                   + f'<div style="display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end">{btn("Send back", "noop", phone)}{btn("Approve and publish", "op.stepUp", phone, "primary")}</div></section>')
    problems = sec('problems', f'<div role="alert" style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--danger-border); border-radius: 8px; background: var(--danger-bg); color: var(--danger-fg); font-size: 13px"><strong style="font-weight: 600">Fix these before saving:</strong>'
                   '<ul style="margin: 0; padding-left: 18px"><li>1 to 30 working days.</li><li>Not an attribute of this type.</li></ul></div>')
    tabs = tab_strip('Parts of the committee type', phone)
    body = ''.join(sec('t.' + k, f'<div style="{{{{fsStyle}}}}">{fn(phone)}</div>') for k, _, fn in TABS)
    return f'<div style="display: flex; flex-direction: column; gap: 14px">{head}{picker_}{panel}{reviewer}{problems}{tabs}{body}</div>'
def d_step(phone): return F('Code', inp('', phone, mono=True, ph='123456'), phone, req=True, err=('stepUp_code', 'That did not match. Try again.'))
ED_DIALOGS = {'stepUp': dict(title='Confirm it is you', lead='Enter the 6-digit code from your authenticator app to continue.', body=d_step, ok='Confirm', req=['code'], refuse='Someone other than the submitter has to review it.', toast='Saved.')}
MENU_IDS = [f'as{i}' for i in range(len(AGENDA_T))] + [f'ai{i}{j}' for i, s in enumerate(AGENDA_T) for j in range(len(s[4]))]
ED_JS = r"""
    const viewer = this.props.viewer || 'manager';
    const v = { manager: viewer === 'manager', approver: viewer === 'approver' };
    const vk = this.props.version || 'draft'; const s = {}; ['draft', 'review', 'published', 'retired'].forEach((k) => { s[k] = k === vk; });
    const editable = s.draft && v.manager; const reviewer = s.review && v.approver;
    const c = { editable: editable, reviewer: reviewer, readOnly: !editable && !reviewer, open: s.draft || s.review, remark: s.draft && !!this.props.sentBack,
      v4: s.draft || s.review, old: s.published || s.retired, canNewDraft: s.published || s.retired };
    const TABDEFS = [['policy', 'Policy'], ['quorum', 'Quorum'], ['outcomes', 'Outcomes'], ['terms', 'Terms'], ['agenda', 'Agenda'], ['meetings', 'Meetings'], ['minutes', 'Minutes'], ['actions', 'Actions'], ['changes', c.v4 ? 'Changes (5)' : 'Changes']];
    const tp = this.props.tab && this.props.tab !== 'auto' ? this.props.tab : ''; const tab = st.tab || tp || (reviewer ? 'changes' : 'policy');
    const t = {}; TABDEFS.forEach((x) => { t[x[0]] = x[0] === tab; });
    const unsaved = editable && (st.unsaved !== undefined ? st.unsaved : !!this.props.unsaved);
""" + menus_js(MENU_IDS) + dialogs_js(ED_DIALOGS) + r"""    const vals = Object.assign(base, { v: v, s: s, c: c, t: t, tabs: mkTabs(TABDEFS, tab, 'tab'), unsaved: unsaved, saved_: !unsaved,
      saved: () => this.setState({ unsaved: false, toast: 'Saved.' }), goImpact: () => this.setState({ tab: 'changes' }), submitted: () => this.setState({ toast: 'Saved.' }), problems: editable && !!this.props.problems,
      tpl: { problems: !!this.props.templateProblems, builtin: !this.props.templateProblems },
      fsStyle: c.editable ? '' : 'pointer-events: none; opacity: 0.75', mo: mo, mt: mt, dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => this.setState({ menu: '' }), ro: false });
"""
ED_PROPS = ('"viewer":{"editor":"enum","options":["manager","approver"],"default":"manager"},"version":{"editor":"enum","options":["draft","review","published","retired"],"default":"draft"},'
            '"tab":{"editor":"enum","options":["auto","policy","quorum","outcomes","terms","agenda","meetings","minutes","actions","changes"],"default":"auto"},'
            '"unsaved":{"editor":"boolean","default":false},"templateProblems":{"editor":"boolean","default":false},"problems":{"editor":"boolean","default":false},"sentBack":{"editor":"boolean","default":false},' + dlg_props(ED_DIALOGS))

for phone in (False, True):
    sfx = P(phone)
    apage(f'CommitteeTypes{sfx}.dc.html', 'Committee types', phone, list_page(phone), all_dialogs(LIST_DIALOGS, phone), LIST_PROPS, LIST_JS, 800)
    apage(f'CommitteeType{sfx}.dc.html', 'Management committee · Committee type', phone, editor_page(phone), all_dialogs(ED_DIALOGS, phone), ED_PROPS, ED_JS, 1800)

c = proj / 'canvas.json'; d = json.loads(c.read_text())
ROWS = [('CommitteeTypes', 'Committee types', 800, 'ctListTitle'), ('CommitteeType', 'A committee type: Management committee', 1800, 'ctEditorTitle')]
y = canvas_rows(d, 'committees', ROWS, 30740)
d['notes'].setdefault('ctypesNote', {'page': 'committees', 'x': 2030, 'y': 30740, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
d['notes']['ctypesNote']['text'] = (
    'Committee types: what is designed here\n\n'
    '• The list (name, code, published version, the version open for change or review, status) with New committee type, and a type’s editor in the administrator’s shell: the version picker, the version panel (Save and Submit for review on a draft; Remark, Send back and Approve and publish for a second administrator), and nine tabs: Policy, Quorum, Outcomes, Terms, Agenda, Meetings, Minutes, Actions, Changes.\n'
    '• The type is Management committee: v3 is what the Management Credit Committee shows on its Policy tab; draft v4 adds the Independent attribute and a quorum condition on it, the Withdrawn outcome, papers due 7 working days before, and evidence for done actions. Changes (5) lists exactly these.\n'
    '• Quorum: the rule builder, “In words” as it is typed, the server’s example and “Try it” with sample numbers (not quorate without an independent member).\n'
    '• Tweaks: `viewer` (manager, approver), `version` (draft, review, published, retired), `tab`, `unsaved`, `problems`, `sentBack`, `templateProblems` (an uploaded minutes template with problems to fix in Word). Read-only versions keep the controls, disabled, without add and remove buttons.\n'
    '• Who this affects (IMPROVEMENTS 33, new): the version panel names the committees using the type and gives the impact in one line; the Changes tab lists each committee’s next meeting, new papers deadline and quorum under the new rule, with a warning when some would not be quorate. The list has a Committees column (IMPROVEMENTS 56).\n'
    '• No autosave, as in the app: Save, then Submit for review. Only Approve and publish asks for the authenticator. Four-eyes is the server’s: the submitter cannot review.\n'
    '• API: nothing new.')
c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('ok', y)
