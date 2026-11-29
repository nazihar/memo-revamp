"""Outcome pages (Committees canvas page): a resolution, the decisions register, the declarations register, the action
taken report of a meeting and an action. Desktop and phone.

Copy, rules and vocabularies from web/src/features/resolutions (ResolutionPage), decision-register/*,
meetings/declarations/RegisterPage, actions/* (ActionReportPage, ActionPage, ActionDialogs, Evidence, FollowUpMemos,
officer/*) (master, 2026-11-29). The story continues from the meeting boards: MCC 12/2026 sanctioned the Meghna Agro
renewal with conditions (MCC/2026/031); Shirin Akter's declaration on item 6 is in the register; the action taken report is
the one built when the agenda of MCC 12/2026 was published.

The registers use no colours, as in the app: states are words. Tweaks per board are in each board's data-props.
Run after cm_kit and mt_data changes; rewrites the boards it owns; safe to rerun.
"""
import json
from cm_kit import *
from mt_data import *

def h2(t, extra=''): return f'<h2 style="margin: 0; font-size: 16px; font-weight: 600{extra}">{t}</h2>'
def card(html, phone, pad=None):
    return f'<section style="{CARD}; padding: {pad or ("14px" if phone else "16px 18px")}; display: flex; flex-direction: column; gap: 10px">{html}</section>'
def status(t, tone='ok'): return f'<span role="status" style="font-size: 14px; color: var(--{tone}-fg)">{t}</span>'
def alert_box(t): return f'<div role="alert" style="padding: 10px 12px; border-radius: 8px; border: 1px solid var(--danger-border, var(--border)); background: var(--danger-bg, var(--subtle)); color: var(--danger-fg); font-size: 14px">{t}</div>'
def dl(rows, phone):
    r = lambda k, v, first: f'<div style="display: {"flex; flex-direction: column; gap: 2px" if phone else "grid; grid-template-columns: 140px 1fr; gap: 12px"}; padding: 8px 0; {"" if first else "border-top: 1px solid var(--hover)"}"><dt style="font-size: 14px; color: var(--muted-fg)">{k}</dt><dd style="margin: 0; font-size: 15px">{v}</dd></div>'
    return '<dl style="margin: 0">' + ''.join(r(k, v, i == 0) for i, (k, v) in enumerate(rows)) + '</dl>'
def field(label, control, phone, w='', hint=''):
    return (f'<div style="display: flex; flex-direction: column; gap: 6px; min-width: 0{"; width: " + w if w and not phone else ""}"><label style="font-size: 13px; font-weight: 500">{label}</label>{control}'
            + (f'<span style="font-size: 12px; color: var(--muted-fg)">{hint}</span>' if hint else '') + '</div>')
LINK = lambda t, href, mono=False: f'<a href="{href}" style="{MONO + "; font-size: 13px; " if mono else ""}color: var(--fg)">{t}</a>'
P = PH_SUFFIX
RAG2 = {'red': ('danger', 'tri'), 'amber': ('warn', 'dot'), 'green': ('ok', 'check'), 'blue': ('neutral', 'half'), 'grey': ('neutral', 'check'), 'cancel': ('neutral', 'x'), 'draft': ('neutral', 'dot')}
def rag(word, colour):
    tone, icon = RAG2[colour]
    extra = '; border-style: dashed' if colour == 'draft' else ''
    return f'<span style="{CHIP}{TONES[tone]}{extra}; gap: 5px">{svg(I[icon], 12)}{word}</span>'

# ================================================================ a resolution
CONDS = ['The security cover is restored to 120% before the first drawdown.', 'Quarterly stock reports to the Credit Risk unit.']
def resolution_page(phone):
    badges = sec('s.inForce', badge('In force', 'ok')) + sec('s.void', badge('Void', 'neutral'))
    head = title_block('Resolution MCC/2026/031', '', phone, '', badges)
    line = f'<span style="font-size: {"16px" if phone else "17px"}">Management Credit Committee · MCC 12/2026 · 18 November 2026 · item 5, Credit line renewal for Meghna Agro</span>'
    void = sec('s.void', f'<div role="status" style="padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; font-size: 14px">Void since 20 November 2026: Numbered twice by mistake; the decision stands as MCC/2026/033.</div>')
    body = ('<strong style="font-size: 20px; font-weight: 600; letter-spacing: 0.02em">SANCTIONED WITH CONDITIONS</strong>'
            + '<p style="margin: 0; font-size: 15px; line-height: 22px">The working capital line of BDT 250,000,000 to Meghna Agro Industries Ltd is renewed for 12 months.</p>'
            + '<div style="display: flex; flex-direction: column; gap: 4px"><span style="font-size: 15px; font-weight: 500">Conditions</span><ol style="margin: 0; padding-left: 22px; font-size: 15px; display: flex; flex-direction: column; gap: 2px">' + ''.join(f'<li>{c}</li>' for c in CONDS) + '</ol></div>'
            + '<span style="font-size: 15px">Valid until 17 November 2027</span>')
    facts = dl([('Memo', LINK('CR/2026/0142 (moved on 18 November 2026)', 'Approved' + P(phone) + '.dc.html')), ('Minutes', 'not yet approved')], phone)
    links = (f'<div style="display: flex; flex-wrap: wrap; gap: 8px 20px; font-size: 14px">' + sec('v.full', LINK('Back to the meeting', 'Meeting' + P(phone) + '.dc.html'))
             + sec('v.full', f'<a href="Decisions{P(phone)}.dc.html" style="display: inline-flex; align-items: center; gap: 6px; color: var(--fg)">{svg(I["scroll"], 14)}In the register</a>') + '</div>')
    ext_item = (f'<li style="display: flex; flex-direction: column; gap: 4px; padding: 12px 14px">'
                + '<span style="font-size: 14px; font-weight: 500">Issued 18 Nov 2026, 14:10 by Nasrin Akter</span>' + muted('says the minutes are not yet approved', 13)
                + f'<span style="{MONO}; font-size: 11px; color: var(--muted-fg); word-break: break-all">Fingerprint (SHA-256): 9c2e7f41d0a35b8e6c1f02d94ab7e3c58f60d1b2a7c49e05f3d8b61a2c4e7f90</span>'
                + sec('x.ready', f'<div>{btn("Open the extract (PDF)", "noop", phone, "outline", "download")}</div>')
                + sec('x.pending', muted('Being made…', 13)) + sec('x.failed', alert_box('The resolution was corrected while the extract was made. Issue a new one.')) + '</li>')
    extracts = sec('v.secretary', '<section style="display: flex; flex-direction: column; gap: 10px; padding-top: 16px; border-top: 1px solid var(--border)">'
                   + f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px">{h2("Certified extracts")}' + sec('s.inForce', btn('Issue a certified extract', 'op.extract', phone, 'primary')) + '</div>'
                   + sec('x.issuing', status('The extract is being made. It opens from here when ready.', 'muted'))
                   + sec('x.none', muted('Extracts issued: none.', 14)) + sec('x.some', f'<ul style="list-style: none; margin: 0; padding: 0; {CARD}">{ext_item}</ul>') + '</section>')
    recused = sec('v.recused', '<span style="font-size: 15px; font-weight: 500">You declared an interest in this item and took no part.</span>')
    return f'<div style="display: flex; flex-direction: column; gap: 14px; max-width: 760px">{head}{line}{recused}{void}{body}{facts}{links}{extracts}</div>'
def d_extract(phone):
    return ('<p style="margin: 0; font-size: 14px">It will say that the minutes have not yet been approved.</p>'
            + muted('One page with the number, the outcome, the text and the conditions; never the vote, names or discussion.', 13))
RES_DIALOGS = {'extract': dict(title='Issue a certified extract', lead='You will certify this extract as a secretary of the Management Credit Committee.', body=d_extract, ok='Confirm with your authenticator',
                               refuse='An extract can be issued once the memo has moved on with this decision.', toast='The extract is being made. It opens from here when ready.')}
RES_JS = r"""
    const viewer = this.props.viewer || 'member';
    const v = { member: viewer === 'member', secretary: viewer === 'secretary', recused: viewer === 'recused' }; v.full = !v.recused;
    const sk = this.props.state || 'inForce'; const s = { inForce: sk === 'inForce', void: sk === 'void' };
    const xk = this.props.extract || 'ready'; const x = { none: xk === 'none', some: xk !== 'none', ready: xk === 'ready', pending: xk === 'pending', failed: xk === 'failed', issuing: xk === 'pending' };
""" + dialogs_js(RES_DIALOGS) + r"""    const vals = Object.assign(base, { v: v, s: s, x: x, noop: () => {}, dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false });
"""
RES_PROPS = ('"viewer":{"editor":"enum","options":["member","secretary","recused"],"default":"member"},"state":{"editor":"enum","options":["inForce","void"],"default":"inForce"},'
             '"extract":{"editor":"enum","options":["none","pending","ready","failed"],"default":"ready"},' + dlg_props(RES_DIALOGS))

# ================================================================ the decisions register
REG = [  # title, number, in force, outcome, exceptions, meta, links (meeting, memo), restricted reason
    ('Credit line renewal for Meghna Agro', 'MCC/2026/031', 'In force', 'SANCTIONED WITH CONDITIONS', '2 conditions · valid until 17 Nov 2027', '18 Nov 2026 · MCC 12/2026, item 5 · Management Credit Committee · Sent to the memo', ('MCC 12/2026', 'CR/2026/0142'), None),
    (None, 'MCC/2026/032', 'In force', '', '', '18 Nov 2026 · MCC 12/2026, item 6 · Management Credit Committee · Numbered', None, 'This item is restricted to named members.'),
    ('Watch list movements, October', None, '', 'NOTED', '', '18 Nov 2026 · MCC 12/2026, item 7 · Management Credit Committee · Recorded at the meeting', (None, 'RSK/2026/0044'), None),
    ('Limit renewal: Surma Tea Estates', 'MCC/2026/030', 'In force', 'SANCTIONED', '', '5 Nov 2026 · MCC 11/2026, item 3 · Management Credit Committee · Sent to the memo', ('MCC 11/2026', 'CR/2026/0133'), None),
    (None, 'MCC/2026/029', 'In force', '', '', '5 Nov 2026 · MCC 11/2026, item 2 · Management Credit Committee · Sent to the memo', None, 'This item is restricted to named members.'),
    ('Interest rate on fixed deposits', 'ALCO/2026/022', 'In force', 'APPROVED', 'with dissent', '27 Oct 2026 · ALCO 10/2026, item 2 · Asset Liability Committee · Minutes approved 10 Nov 2026', ('ALCO 10/2026', None), None),
    ('Working capital line: Karnaphuli Traders', 'MCC/2026/028', 'Void', 'SANCTIONED', 'corrected', '8 Oct 2026 · MCC 10/2026, item 4 · Management Credit Committee · Void', ('MCC 10/2026', 'CR/2026/0121'), None),
    ('Term loan: Rupsha Cold Storage', 'MCC/2026/026', 'In force', 'SANCTIONED WITH CONDITIONS', '3 conditions · ratified', '8 Oct 2026 · MCC 10/2026, item 1 · Management Credit Committee · Minutes approved 22 Oct 2026', ('MCC 10/2026', 'CR/2026/0118'), None),
]
def reg_row(r, phone):
    title, num, force, outc, exc, meta, links, restr = r
    right = (f'<span style="font-size: 13px; font-weight: 500; white-space: nowrap">' + (f'Resolution <span style="{MONO}">{num}</span>' if num else 'No resolution number') + (f' <span style="font-weight: 400; color: var(--muted-fg)">{force}</span>' if force else '') + '</span>')
    if restr:
        top = f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 500">{svg(I["lock"], 14)}Restricted item</span>'
        inner = f'<div style="display: flex; {"flex-direction: column; gap: 2px" if phone else "align-items: baseline; justify-content: space-between; gap: 12px"}">{top}{right}</div>' + muted(restr, 13) + muted(meta, 12)
    else:
        href = ('Resolution' if num else 'Meeting') + P(phone) + '.dc.html'
        top = f'<a href="{href}" style="font-size: 15px; font-weight: 500; color: var(--fg)">{title}</a>'
        lk = []
        if links and links[0] and num: lk.append(LINK(f'Meeting {links[0]}', 'Meeting' + P(phone) + '.dc.html'))
        if links and links[1]: lk.append(LINK(f'Memo {links[1]}', 'Approved' + P(phone) + '.dc.html'))
        inner = (f'<div style="display: flex; {"flex-direction: column; gap: 2px" if phone else "align-items: baseline; justify-content: space-between; gap: 12px"}">{top}{right}</div>'
                 + f'<span style="font-size: 12px; font-weight: 600; letter-spacing: 0.06em">{outc}</span>' + (f'<span style="font-size: 13px">{exc}</span>' if exc else '') + muted(meta, 12)
                 + (f'<span style="display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 13px">{"".join(lk)}</span>' if lk else ''))
    return f'<li style="display: flex; flex-direction: column; gap: 4px; padding: 12px {"0" if phone else "16px"}">{inner}</li>'
def decisions_page(phone):
    exp = sec('v.oversight', btn('Export…', 'op.export', phone, 'outline', 'download'))
    head = title_block('Decisions', lead('Search decisions and resolutions of the committees you can see.', phone), phone, exp)
    words = (f'<div style="display: flex; flex-direction: column; gap: 6px"><label style="font-size: 13px; font-weight: 500">Words, a resolution number or a memo number</label>'
             f'<div style="display: flex; gap: 8px"><div style="flex: 1">{inp("", phone, typ="search")}</div>{btn("Search", "noop", phone, "primary", "search")}</div>'
             + muted('For example: liquidity, BRC/2026/014, or 14 with one committee chosen.', 12) + '</div>')
    filters = (f'<fieldset style="margin: 0; padding: 0; border: 0; display: {"grid; grid-template-columns: 1fr 1fr" if phone else "flex; flex-wrap: wrap; align-items: flex-end"}; gap: 10px"><legend style="{SR}">Filters</legend>'
               + field('Committee', sel(['All my committees', 'Asset Liability Committee', 'Management Credit Committee', 'Retail Credit Committee (dissolved)'], phone), phone, '230px')
               + field('Type', sel(['Any', 'Board committee', 'Management committee'], phone), phone, '180px')
               + field('From', inp('', phone, typ='date'), phone, '150px') + field('To', inp('', phone, typ='date'), phone, '150px')
               + field('Outcome', sel(['Any', 'Approved', 'Approved with conditions', 'Rejected', 'Deferred', 'Referred', 'Returned for more information', 'Withdrawn', 'Noted'], phone), phone, '200px')
               + f'<div style="display: flex; align-items: center; height: {"44px" if phone else "36px"}">{check("Resolutions only", False, phone)}</div>'
               + f'<div>{btn("More filters", "toggleMore", phone, "ghost", "chev")}</div></fieldset>')
    more = sec('moreOpen', f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px; padding: 12px; border: 1px solid var(--border); border-radius: 8px">'
               + '<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-wrap: wrap; gap: 8px 16px"><legend style="margin-bottom: 8px; font-size: 13px; font-weight: 500">Exceptions</legend>'
               + ''.join(check(x, False, phone) for x in ('With conditions', 'With dissent', 'To be ratified', 'Corrected', 'Validity passed')) + '</fieldset>'
               + field('Memo type', sel(['Any', 'Credit memo', 'Policy memo', 'Risk report'], phone), phone, '180px')
               + field('State', sel(['Any', 'Recorded at the meeting', 'Numbered', 'Sent to the memo', 'Minutes approved', 'Void'], phone), phone, '200px') + '</div>')
    bar = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding-top: 12px; border-top: 1px solid var(--border)">'
           + sec('r.list', '<h2 aria-live="polite" style="margin: 0; font-size: 15px; font-weight: 600">Showing 8 decisions</h2>') + sec('r.noMatch', '<h2 style="margin: 0; font-size: 15px; font-weight: 600">No decisions</h2>') + sec('r.none', '<span></span>')
           + f'<div style="display: flex; align-items: flex-end; gap: 8px">{field("Order", sel(["Newest first", "Oldest first"], phone), phone, "160px")}</div></div>')
    facets = sec('r.list', '<div style="display: flex; flex-direction: column; gap: 4px; font-size: 13px">'
                 + '<span>By committee: <a href="#" style="color: var(--fg)">Management Credit Committee (7)</a> · <a href="#" style="color: var(--fg)">Asset Liability Committee (1)</a></span>'
                 + '<span>By outcome: <a href="#" style="color: var(--fg)">Sanctioned (2)</a> · <a href="#" style="color: var(--fg)">Sanctioned with conditions (2)</a> · <a href="#" style="color: var(--fg)">Approved (1)</a> · <a href="#" style="color: var(--fg)">Noted (1)</a></span>'
                 + muted('Outcome counts include only decisions you can see in full.', 12) + '</div>')
    lst = sec('r.list', f'<ul aria-label="Decisions" style="list-style: none; margin: 0 {"-16px" if phone else "0"}; padding: 0; {"border-top: 1px solid var(--hover)" if phone else CARD}">'
              + ''.join(reg_row(r, phone).replace('<li style="', '<li style="border-top: 1px solid var(--hover); ' if i else '<li style="', 1) for i, r in enumerate(REG)) + '</ul>'
              + f'<div style="display: flex; justify-content: center">{btn("Show more decisions", "noop", phone)}</div>')
    nomatch = sec('r.noMatch', f'<div style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 16px; border: 1px dashed var(--border); border-radius: 10px; text-align: center"><strong style="font-size: 15px; font-weight: 600">No decisions match.</strong>{muted("Try a wider date range or fewer filters.", 14)}{btn("Reset", "noop", phone)}</div>')
    none = sec('r.none', empty('No decision has been recorded in your committees yet.', phone))
    refused = (f'<div style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 48px 16px; border: 1px dashed var(--border); border-radius: 10px; text-align: center"><strong style="font-size: 15px; font-weight: 600">You are not a member or officer of any committee.</strong>{muted("The register is for committee members, officers and oversight.", 14)}</div>')
    return f'<div style="display: flex; flex-direction: column; gap: 14px">{head}' + sec('r.refused', refused) + sec('r.allowed', words + filters + more + bar + facets + lst + nomatch + none) + '</div>'
def d_export(phone):
    fmt = lambda t, d, on, icon: (f'<label style="display: flex; gap: 10px; padding: 12px; border: 1px solid {"var(--primary)" if on else "var(--border)"}; border-radius: 8px; cursor: pointer"><input type="radio" name="ex-fmt"{" checked" if on else ""} style="margin: 2px 0 0; accent-color: var(--primary)">'
                                  f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 500">{svg(I[icon], 14)}{t}</span>{muted(d, 12)}</span></label>')
    return '\n'.join(['<span style="font-size: 14px; font-weight: 500">8 decisions match your filters:</span>', muted('All your committees · All dates', 13),
                      f'<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; font-size: 14px; font-weight: 600">Format</legend>{fmt("Spreadsheet (.xlsx)", "For sorting and checking, up to 20,000 rows.", True, "list")}{fmt("PDF", "For filing, up to 2,000 rows.", False, "file")}</fieldset>',
                      muted('The export includes a page “About this export” with these filters, your name and the time, and a number check for each committee and year.', 13),
                      muted('Restricted items show their number only. Each export is recorded.', 13)])
DEC_DIALOGS = {'export': dict(title='Export decisions', lead='', body=d_export, ok='Download', refuse='You have exported 5 times in the last hour. Please try again at 15:40.', toast='The register has been downloaded.')}
DEC_JS = r"""
    const viewer = this.props.viewer || 'member';
    const v = { member: viewer === 'member', oversight: viewer === 'oversight' };
    const rk = this.props.results || 'list'; const r = { list: rk === 'list', noMatch: rk === 'noMatch', none: rk === 'none', refused: rk === 'refused' }; r.allowed = !r.refused;
""" + dialogs_js(DEC_DIALOGS) + r"""    const vals = Object.assign(base, { v: v, r: r, moreOpen: st.more !== undefined ? st.more : !!this.props.moreFilters, toggleMore: () => this.setState({ more: !(st.more !== undefined ? st.more : !!this.props.moreFilters) }),
      noop: () => {}, dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false });
"""
DEC_PROPS = ('"viewer":{"editor":"enum","options":["member","oversight"],"default":"member"},"results":{"editor":"enum","options":["list","noMatch","none","refused"],"default":"list"},'
             '"moreFilters":{"editor":"boolean","default":false},' + dlg_props(DEC_DIALOGS))

# ================================================================ the declarations register
DECL = [  # meeting, date, item, member, origin, what, interest, decision
    ('MCC 12/2026', '18 Nov 2026', '6 Restructuring: Jamuna Steel Mills', 'Shirin Akter', 'In the app, 13 Nov 2026, 10:12', 'Leaving the room', 'My brother-in-law is a director of Jamuna Steel Mills.', '—'),
    ('MCC 11/2026', '5 Nov 2026', '2 Restricted item', 'Rafiq Chowdhury', 'Carried over from the memo', 'Leaving the room', None, '—'),
    ('ALCO 10/2026', '27 Oct 2026', '3 Deposit pricing for agro exporters', 'Mahmud Karim', 'At the meeting, recorded by Karim Reza, 27 Oct 2026, 15:20', 'Taking part', 'I hold a fixed deposit with one of the exporters named in the paper.', 'Abdul Kader decided: may take part, 27 Oct 2026.'),
    ('MCC 10/2026', '8 Oct 2026', '4 Working capital line: Karnaphuli Traders', 'Karim Reza', 'By email, recorded by Nasrin Akter, 6 Oct 2026, 09:40 (email of 6 October)', 'Withdrawn', 'A cousin works in the finance team of Karnaphuli Traders.', '—'),
    ('MCC 10/2026', '8 Oct 2026', '1 Term loan: Rupsha Cold Storage', 'Abdul Kader', 'In the app, 2 Oct 2026, 18:05', 'Taking part', 'Rupsha Cold Storage is a tenant of a building my family owns.', 'Shirin Akter decided: may take part, 7 Oct 2026; recorded by Nasrin Akter (by email).'),
]
def declarations_page(phone):
    act = sec('a.allowed', btn('Export to Excel', 'exported', phone, 'primary', 'list'))
    head = title_block('Register of declarations of interest', lead('Declarations of interest in the committees you oversee, newest first. A row’s details say how it was made and decided.', phone), phone, act)
    sub = sec('a.allowed', muted('The export holds the rows under these filters, at most 20,000. It is recorded in the audit log.', 13))
    filters = (f'<form aria-label="Filters" style="display: grid; grid-template-columns: {"1fr 1fr" if phone else "repeat(5, minmax(0, 1fr))"}; gap: 10px">'
               + field('Committee', sel(['All', 'Asset Liability Committee', 'Management Credit Committee'], phone), phone)
               + field('From', inp('', phone, typ='date'), phone) + field('To', inp('', phone, typ='date'), phone)
               + field('Member', f'<span style="opacity: 0.5">{sel(["Any"], phone)}</span>', phone, hint='Choose a committee to pick one of its members.')
               + field('State', sel(['Any', 'Leaving the room', 'Waiting for a decision', 'Taking part', 'Withdrawn'], phone), phone) + '</form>')
    rows, items = [], []
    for mt, date, item, who, origin, what, nature, dec in DECL:
        nat = f'<span style="display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden">{nature}</span>' if nature else muted('(restricted item)', 13)
        det = f'<details><summary aria-label="Details: {who}, item {item.split()[0]}" style="font-size: 13px; cursor: pointer">Details</summary><span style="display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: var(--text-2); margin-top: 4px"><span>{origin}</span><span>{what}</span></span></details>'
        decc = f'<span style="display: flex; flex-direction: column; gap: 4px"><span>{dec}</span>{det}</span>'
        if phone:
            items.append(stack(f'<span style="font-weight: 500">{who} · {what}</span>', muted(f'{mt}, {date} · item {item}', 12), f'<span style="font-size: 13px">{nature or "(restricted item)"}</span>', muted(origin, 12), (f'<span style="font-size: 13px">{dec}</span>' if dec != '—' else '')))
        else:
            rows.append([f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 500">{mt}</span>{muted(date, 12)}</span>', item,
                         f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 500">{who}</span>{muted(origin, 12)}</span>', what, nat, decc])
    lst = plist('Declarations of interest, newest first', items) if phone else table('Declarations of interest, newest first', [('Meeting', '110px', False), ('Item', '170px', False), ('Member', '200px', False), ('What', '120px', False), ('Interest', '', False), ('Decision', '220px', False)], rows, 1080)
    refused = '<div role="alert" style="padding: 12px 14px; border: 1px solid var(--border); border-radius: 8px; font-size: 14px">This register is for auditors and administrators, and for the secretaries and chairs of each committee.</div>'
    return (f'<div style="display: flex; flex-direction: column; gap: 14px">{head}{sub}' + sec('a.refused', refused)
            + sec('a.allowed', filters + sec('a.rows', lst + f'<div style="display: flex; justify-content: center">{btn("Load more", "noop", phone)}</div>') + sec('a.empty', empty('No declarations match these filters.', phone))) + '</div>')
DECL_JS = r"""
    const viewer = this.props.viewer || 'admin';
    const none = !!this.props.empty;
    const a = { allowed: viewer !== 'member', refused: viewer === 'member' }; a.rows = a.allowed && !none; a.empty = a.allowed && none;
    const vals = Object.assign(base, { a: a, exported: () => this.setState({ toast: 'The workbook has been downloaded.' }), noop: () => {}, ro: false });
"""
DECL_PROPS = '"viewer":{"editor":"enum","options":["admin","member"],"default":"admin"},"empty":{"editor":"boolean","default":false},'

# ================================================================ the action taken report
REPORT = [  # heading, rows: ref, title, colour, word, facts, update, memos, cancel reason
    ('Proposed to close (1) — the committee is asked to agree', [('MCC A10/2026', 'Collect the missing guarantees for Padma Textiles', 'blue', 'Done, to be verified', 'Owner: Tanvir Ahmed · Done 13 Nov 2026 · MCC 10/2026, item 5', '13 Nov 2026: “All four guarantees are signed and in the credit file.”', [], '')]),
    ('Overdue (1)', [('MCC A12/2026', 'Report the security cover of Meghna Agro after the revaluation', 'red', 'Overdue', 'Owner: Farhana Rahman · due 12 Nov 2026 · MCC 11/2026, item 4', '10 Nov 2026: “The revaluer’s report is due on 20 November; the cover is 104% on the old values.”',
                      ['Memo CR/2026/0142: Credit line renewal for Meghna Agro (In approval)'], '')]),
    ('Open (4)', [('MCC A14/2026', 'Re-run the stress test on the agro portfolio', 'amber', 'Due soon', 'Owner: Farhana Rahman · due 19 Nov 2026 · Chair’s instruction of 6 November', '', [], ''),
                  ('MCC A13/2026', 'Confirm the funding plan for the cold-chain portfolio', 'amber', 'At risk', 'Owner: Chief Financial Officer (held by Rafiq Chowdhury) · due 24 Nov 2026 · MCC 11/2026, item 5', '16 Nov 2026: “Treasury needs one more week for the bond pricing.”', [], ''),
                  ('MCC A11/2026', 'Review the watch list for the jute sector', 'green', 'On track', 'Owner: Shirin Akter · due 4 Dec 2026 · MCC 11/2026, item 2', '', [], ''),
                  ('MCC A9/2026', 'Update the credit file checklist', 'green', 'On track', 'Owner: Mahmud Karim · due 10 Dec 2026 (originally 26 Nov 2026, revised once) · MCC 10/2026, item 3', '', [], '')]),
    ('Closed since the last meeting, for noting (1)', [('MCC A8/2026', 'Update the sector limits for agro processing', 'grey', 'Closed', 'Owner: Head of Credit (held by Farhana Rahman) · Closed 9 Nov 2026 · MCC 10/2026, item 2', '', [], '')]),
    ('Cancelled since the last meeting, for noting (1)', [('MCC A7/2026', 'Visit the Rupsha Cold Storage site', 'cancel', 'Cancelled', 'Owner: Tanvir Ahmed · Cancelled: no longer needed · MCC 10/2026, item 1', '', [], 'The loan was repaid early.')]),
]
def report_row(r, phone):
    ref, title, colour, word, facts, upd, memos, why = r
    top = (f'<div style="display: flex; {"flex-direction: column; gap: 4px" if phone else "align-items: flex-start; justify-content: space-between; gap: 12px"}"><span style="font-size: 15px"><a href="Action{P(phone)}.dc.html" style="font-weight: 600; font-variant-numeric: tabular-nums; color: var(--fg)">{ref}</a> {title}</span><span style="flex-shrink: 0">{rag(word, colour)}</span></div>')
    out = top + muted(facts, 13) + (f'<span style="font-size: 13px">“{why}”</span>' if why else '') + (f'<span style="font-size: 13px">{upd}</span>' if upd else '')
    if memos: out += '<span style="display: flex; flex-direction: column; gap: 2px">' + muted('Follow-up memos, as they stand now', 12) + ''.join(LINK(m, 'Memo' + P(phone) + '.dc.html') for m in memos) + '</span>'
    return f'<li style="display: flex; flex-direction: column; gap: 4px; padding: 12px 0; border-top: 1px solid var(--hover)">{out}</li>'
def report_page(phone):
    act = btn('Print', 'noop', phone, 'outline', 'printer')
    head = title_block('Action taken report — Management Credit Committee, MCC 12/2026', '', phone, act)
    built = f'<span style="font-size: {"15px" if phone else "16px"}">Built when the agenda was published on 17 November 2026 at 16:20. It does not change.</span>'
    since = muted('“Since the last meeting” means since MCC 11/2026 began.', 14)
    rev = f'<div style="display: flex; flex-direction: column; gap: 6px; {"" if phone else "width: 240px"}"><label style="font-size: 13px; font-weight: 500">Agenda revision</label>{sel(["Revision 2 (latest)", "Revision 1"], phone)}</div>'
    secs = ''.join(f'<section style="display: flex; flex-direction: column"><h2 style="margin: 0 0 4px; font-size: 16px; font-weight: 600">{i + 1}. {hd}</h2><ul style="list-style: none; margin: 0; padding: 0">' + ''.join(report_row(r, phone) for r in rows) + '</ul></section>' for i, (hd, rows) in enumerate(REPORT))
    close = sec('v.officer', card(h2('Close what the committee agreed') + muted('Tick the actions the committee agreed to close at this meeting.', 13)
                                  + check('<strong style="font-weight: 600">MCC A10/2026</strong> Collect the missing guarantees for Padma Textiles', True, phone)
                                  + F('Remark', area('', phone, rows=2), phone, opt=True, hint='Left empty, each action records that it was agreed at this meeting, under its item.')
                                  + f'<div>{btn("Close the actions the committee agreed (1)", "closedAgreed", phone, "primary")}</div>' + sec('closedOk', status('1 action was closed.')), phone))
    held = sec('v.officer', muted('1 action was held back by the secretary. Only officers see this line.', 13))
    key = ('<section style="display: flex; flex-direction: column; gap: 6px">' + h2('Key') + '<div style="display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 13px">'
           + ''.join(f'<span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="{CHIP}{TONES[RAG2[c][0]]}; padding: 0 5px">{svg(I[RAG2[c][1]], 12)}</span>{t}</span>'
                     for c, t in (('red', 'Overdue or off track'), ('amber', 'Due within 3 working days, at risk, or no recent update'), ('green', 'On track'), ('blue', 'Done, to be verified'))) + '</div></section>')
    back = LINK('Back to the meeting', 'Meeting' + P(phone) + '.dc.html')
    return f'<div style="display: flex; flex-direction: column; gap: 16px; max-width: 980px">{head}{built}{since}{rev}{secs}{close}{held}{key}<span style="font-size: 14px">{back}</span></div>'
REP_JS = r"""
    const viewer = this.props.viewer || 'member';
    const v = { member: viewer === 'member', officer: viewer === 'secretary' };
    const vals = Object.assign(base, { v: v, closedOk: !!st.closed, closedAgreed: () => this.setState({ closed: true }), noop: () => {}, ro: false });
"""
REP_PROPS = '"viewer":{"editor":"enum","options":["member","secretary"],"default":"member"},'

# ================================================================ build (the action page is added below)
BOARDS = [('Resolution', 'Resolution MCC/2026/031', resolution_page, RES_DIALOGS, RES_PROPS, RES_JS, 1000, 'Decisions', 'Decisions'),
          ('Decisions', 'Decisions', decisions_page, DEC_DIALOGS, DEC_PROPS, DEC_JS, 1300, 'Decisions', 'Decisions'),
          ('Declarations', 'Register of declarations of interest', declarations_page, {}, DECL_PROPS, DECL_JS, 900, None, None),
          ('ActionReport', 'Action taken report — MCC 12/2026', report_page, {}, REP_PROPS, REP_JS, 1700, 'Committees', 'Committees')]
def build(boards):
    for name, title, fn, dlgs, props, js, hgt, active, href in boards:
        for phone in (False, True):
            sfx = P(phone)
            if name == 'Declarations':  # Arif Rahman (forums.manage) reads it; Farhana's sidebar has no Declarations of interest
                admin_page(f'{name}{sfx}.dc.html', title, 'Declarations of interest', f'Declarations{sfx}.dc.html', phone, fn(phone), '', props, js, hgt); continue
            page(f'{name}{sfx}.dc.html', title, active, (href + sfx + '.dc.html') if href else None, phone, fn(phone), all_dialogs(dlgs, phone) if dlgs else '', props, js, hgt)

# ================================================================ an action
# MCC A14/2026: the chair's instruction of 6 November, sent to Farhana Rahman on 16 November, due 19 November.
def owner_picker(phone, kind=0):
    return ('<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; font-size: 14px; font-weight: 500">Owner</legend>'
            + f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">' + ''.join(f'<label style="display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px; border: 1px solid {"var(--primary)" if i == kind else "var(--border)"}; border-radius: 8px; font-size: 14px"><input type="radio" name="ow-kind"{" checked" if i == kind else ""} style="margin: 0; accent-color: var(--primary)">{l}</label>' for i, l in enumerate(('A person', 'A position'))) + '</div>'
            + F('Who', picker('', phone, 'Type at least two letters of a name or title.'), phone, hint='Anyone in the organisation cleared for the action’s level. A position follows whoever holds it.', err=('changeOwner_who', 'Choose who owns the action.')) + '</fieldset>')
def files(phone):
    return F('Attach files', f'<div style="display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 16px; border: 1px dashed var(--border); border-radius: 8px; font-size: 13px; color: var(--muted-fg)">{svg(I["download"], 16)}Choose a file, or drop it on this area.</div>', phone,
             hint='PDF, pictures, text, Word, Excel or PowerPoint, up to 25 MB each, at most 10.')
def conf(phone, name='af-conf', sel_=0, legend='How is it going?'):
    return radios(legend, name, ['On track', 'At risk', 'Off track'], sel_, phone)
WHY = lambda key, label='Why', rows=3: lambda phone: F(label, area('', phone, rows=rows), phone, req=True, err=(f'{key}_why', 'Give a reason.'))
def d_update(phone): return '\n'.join([F('What has happened?', area('', phone, rows=6), phone, req=True, err=('update_text', 'This is needed.')), conf(phone) + muted('Off track shows the action as red, at risk as amber, until the next update.', 12), files(phone)])
def d_new_date(phone): return '\n'.join([F('New date', inp('2026-11-26', phone, typ='date'), phone, req=True, err=('newDate_date', 'Choose today or a later date.')), WHY('newDate')(phone)])
def d_change_date(phone): return '\n'.join([F('New date', inp('2026-11-26', phone, typ='date'), phone, req=True, err=('changeDate_date', 'The action is due on that date already.')), WHY('changeDate')(phone)])
def d_done(phone): return '\n'.join([F('What was done', area('', phone, rows=5), phone, req=True, err=('done_text', 'This is needed.')), files(phone).replace('Attach files', 'Evidence')])
def d_verify(phone):
    summary = (f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle); font-size: 14px"><span>Done by Farhana Rahman on 19 Nov 2026:</span>'
               '<span>“The stress test is re-run with a 30% fall in rice and jute prices. The cover of three borrowers falls below 110%; the memo RSK/2026/0047 proposes the next steps.”</span>'
               f'<span style="font-weight: 500">Evidence</span><span style="display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; padding: 4px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); font-size: 13px">{svg(I["file"], 13)}stress-test-agro-nov-2026.pdf</span>'
               '<span style="font-weight: 500">Follow-up memos</span><span>RSK/2026/0047 — Agro portfolio stress test, November 2026 (Approved)</span></div>')
    return '\n'.join([summary, radios('Is it done?', 'vf-done', ['Yes: close the action', 'No: send it back to the owner'], 0, phone),
                      F('Remark', area('', phone, rows=3), phone, opt=True, hint='Needed to send it back: say what is missing.', err=('verify_remark', 'Say what is missing to send it back.'))])
def d_raise(phone):
    return '\n'.join([F('Memo type', sel(['Risk report', 'Credit memo', 'Policy memo'], phone, 0), phone, req=True),
                      F('Subject', inp('Re-run the stress test on the agro portfolio', phone), phone, req=True),
                      F('Level', f'<span style="display: flex; align-items: center; gap: 10px; font-size: 14px">Confidential (from the action){btn("Change", "noop", phone, "ghost")}</span>', phone)])
def d_link(phone):
    res = ''.join(f'<li style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 0; border-top: 1px solid var(--hover); font-size: 14px"><span>{n}</span>{btn("Link", "noop", phone, aria="Link " + n)}</li>'
                  for n in ('RSK/2026/0041 — Agro sector review, third quarter', 'RSK/2026/0039 — Annual credit risk appetite statement'))
    return '\n'.join([F('Find a memo by its number or subject', inp('agro', phone, typ='search'), phone, hint='Only memos you can open are found. Type at least two letters.'),
                      f'<ul aria-label="Memos found" style="list-style: none; margin: 0; padding: 0">{res}</ul>'])
def d_answer(phone):
    return '\n'.join(['<p style="margin: 0; font-size: 14px">Farhana Rahman asks for 26 November 2026 instead of 19 November 2026: “The October loan data closes on 23 November.”</p>',
                      radios('Your answer', 'an-ans', ['Agree to the new date', 'Decline: keep the date'], 0, phone), F('Note for the owner', area('', phone, rows=2), phone, opt=True)])
def d_record(phone):
    return '\n'.join([F('What has happened?', area('', phone, rows=5), phone, req=True, err=('record_text', 'Give a reason.')),
                      radios('How you heard', 'rc-how', ['By phone', 'By email', 'In person', 'At a meeting'], 0, phone), conf(phone, 'rc-conf', 0, 'How is it going? (optional)')])
def d_owner(phone): return '\n'.join([muted('Now: Farhana Rahman', 14), owner_picker(phone, 0), WHY('changeOwner', 'Why it changes')(phone)])
def d_colour(phone):
    return '\n'.join([radios('Colour', 'co-col', ['Red: off track', 'Amber: at risk', 'Green: on track'], 1, phone), WHY('colour', 'Why it changes')(phone),
                      F('Until', inp('', phone, typ='date'), phone, opt=True, hint='Leave it empty to keep the colour until the next update.')])
def d_cancel(phone):
    return '\n'.join([radios('Why it is cancelled', 'ca-kind', ['No longer needed', 'Replaced by another action', 'A duplicate', 'Risk accepted by the chair'], 0, phone), WHY('cancel', 'Reason')(phone)])
def d_reopen(phone): return '\n'.join([WHY('reopen', 'Why it is reopened')(phone), F('New due date', inp('', phone, typ='date'), phone, req=True, err=('reopen_date', 'Choose when it is due.'))])
def d_keep(phone): return WHY('keepOut')(phone)
def d_edit(phone):
    return '\n'.join([F('What is to be done', inp('Re-run the stress test on the agro portfolio', phone), phone, req=True, err=('edit_title', 'Say what is to be done.')),
                      F('Details', area('Use the October portfolio. Show the effect on the cover of the ten largest agro borrowers.', phone, rows=3), phone, opt=True),
                      F('What the owner is told', area('Re-run the stress test with a 30% fall in rice and jute prices and bring the result to MCC 13/2026.', phone, rows=3), phone, opt=True, hint='The owner will see this text. They will not see the item’s papers or the discussion.'),
                      muted('Now: Farhana Rahman', 14),
                      '<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; font-size: 14px; font-weight: 500">Also involved <span style="font-weight: 400; color: var(--muted-fg)">(optional)</span></legend>'
                      + f'<div style="display: flex; align-items: center; justify-content: space-between; min-height: 44px; padding: 0 4px 0 12px; border: 1px solid var(--border); border-radius: 8px; font-size: 14px">Tanvir Ahmed<button type="button" class="ghost" aria-label="Remove Tanvir Ahmed" style="width: 36px; height: 36px; border: 0; background: transparent; color: var(--muted-fg)">{svg(I["x"], 14)}</button></div>'
                      + f'<div style="display: flex; gap: 8px"><div style="flex: 1">{picker("", phone, "Find a person to add")}</div>{btn("Add this person", "noop", phone)}</div>' + muted('Up to 5 people. They can post updates; only the owner marks it as done.', 12) + '</fieldset>',
                      radios('Priority', 'ed-pri', ['Normal', 'High'], 1, phone),
                      F('Level', sel(['Confidential', 'Strictly confidential'], phone, 0), phone, hint='An action is never below its source’s level. A higher level keeps it from people not cleared for it.'),
                      F('Why it changes', area('', phone, rows=2), phone, req=True, hint='Kept on the action’s timeline. The owner and the people involved see it.', err=('edit_why', 'Give a reason.'))])
ACTION_DIALOGS = {
    'send': dict(title='Send the action to its owner', lead='It gets its reference, and Farhana Rahman is told by email, without its title.', body=lambda phone: '<strong style="font-size: 14px; font-weight: 600">Re-run the stress test on the agro portfolio</strong>', ok='Send',
                 refuse='Choose who owns the action. Choose when it is due.', toast='Sent to the owner as MCC A14/2026.'),
    'discard': dict(title='Discard the draft action', lead='A discarded draft is kept in the record, never numbered and never sent.', body=lambda phone: F('Why', area('', phone, rows=2), phone, opt=True), ok='Discard the draft', danger=True, toast='The draft was discarded.'),
    'update': dict(title='Post an update', lead='', body=d_update, ok='Post the update', wide=True, req=['text'], toast='Your update was posted.'),
    'newDate': dict(title='Ask for a new date', lead='The committee secretary will be asked to agree. Until then the date stays 19 November 2026.', body=d_new_date, ok='Ask for this date', req=['date', 'why'], refuse='A new date was asked for already. Wait for the answer.', toast='Your request was sent. The date stays the same until it is agreed.'),
    'changeDate': dict(title='Change the date', lead='The date changes at once. The owner and the people involved are told, and its reminders move with it.', body=d_change_date, ok='Change the date', req=['date', 'why'], toast='The due date was changed.'),
    'done': dict(title='Mark as done', lead='Someone other than you checks it and closes it. Until then it shows as done, to be verified.', body=d_done, ok='Mark as done', wide=True, req=['text'], refuse='Whoever holds the action now marks it as done. Someone is acting for you.', toast='Sent to the committee secretary to verify. You will be told when it is closed.'),
    'verify': dict(title='Verify the action', lead='', body=d_verify, ok='Confirm', wide=True, req=['remark'], refuse='Another verifier is checking this action already.', toast='The action is closed. The owner is told.'),
    'raise': dict(title='Raise a memo from MCC A14/2026', lead='The memo opens as your draft, from its type’s template. It says it was raised from this action. Raising it does not close the action.', body=d_raise, ok='Create the draft memo', refuse='You may not raise memos of this type.'),
    'link': dict(title='Link an existing memo', lead='', body=d_link, ok='Cancel', solo=True),
    'answer': dict(title='The owner asks for a new date', lead='', body=d_answer, ok='Answer', toast='The new date was agreed. The owner is told.'),
    'record': dict(title='Record an update for Farhana Rahman', lead='For what the owner told you. The timeline shows that you wrote it for them, and how you heard.', body=d_record, ok='Record the update', wide=True, req=['text'], toast='The update was recorded for the owner.'),
    'changeOwner': dict(title='Change the owner', lead='The open task moves to the new owner. Both the previous and the new owner are told.', body=d_owner, ok='Change the owner', wide=True, req=['who', 'why'], refuse='This person is not cleared for the action’s level, or is not active, and cannot own it.', toast='The owner was changed.'),
    'colour': dict(title='Set the colour by hand', lead='Everyone sees that it was set by hand, by whom and why.', body=d_colour, ok='Set the colour', req=['why'], toast='The colour was set by hand.'),
    'keepOut': dict(title='Keep it out of the next report', lead='It stays open on the tracker. The next meeting’s action taken report leaves it out, and tells the officers that one was held back.', body=d_keep, ok='Keep it out', req=['why'], refuse='This action is kept out of that meeting’s report already.', toast='It will be left out of the action taken report of MCC 13/2026.'),
    'cancel': dict(title='Cancel the action', lead='The owner and the people involved are told. It can be reopened within 90 days.', body=d_cancel, ok='Cancel the action', danger=True, req=['why'], toast='The action was cancelled.'),
    'reopen': dict(title='Reopen the action', lead='It starts again with the owner and the new date. The owner is told.', body=d_reopen, ok='Reopen', req=['why', 'date'], toast='The action was reopened.'),
    'edit': dict(title='Edit MCC A14/2026', lead='', body=d_edit, ok='Save the changes', wide=True, req=['title', 'why'], refuse='Someone changed this action meanwhile. It has been reloaded: check it and try again.', toast='The action was changed.'),
}
TL = [  # condition, date, headline, text, file
    ('s.closed', '23 Nov 2026', 'Verified and closed by Nasrin Akter', '', ''),
    ('s.doneOrLater', '19 Nov 2026', 'Farhana Rahman marked it as done', 'The stress test is re-run with a 30% fall in rice and jute prices. The cover of three borrowers falls below 110%; the memo RSK/2026/0047 proposes the next steps.', 'stress-test-agro-nov-2026.pdf'),
    ('c.request', '17 Nov 2026', 'Farhana Rahman asked for a new date: 26 Nov 2026', 'The October loan data closes on 23 November.', ''),
    ('s.started', '17 Nov 2026', 'Farhana Rahman raised a follow-up memo: memo RSK/2026/0047', '', ''),
    ('s.started', '17 Nov 2026', 'Update from Farhana Rahman · On track', 'The rice and jute scenarios are set up; the run finishes on Thursday.', ''),
    ('s.started', '17 Nov 2026', 'Farhana Rahman started work on it', '', ''),
    ('c.issued', '16 Nov 2026', 'Sent to its owner by Nasrin Akter, due 19 Nov 2026', '', ''),
    (None, '16 Nov 2026', 'Drafted by Nasrin Akter', '', ''),
]
def action_page(phone):
    rags = sec('s.draft', rag('Draft', 'draft')) + sec('r.amber', rag('Due soon', 'amber')) + sec('s.donePending', rag('Done, to be verified', 'blue')) + sec('s.closed', rag('Closed', 'grey'))
    top = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px"><span style="font-size: {"15px" if phone else "16px"}; color: var(--muted-fg)">' + sec('s.draft', 'Draft action') + sec('c.issued', 'MCC A14/2026') + ' · Management Credit Committee</span>{rags}</div>'
           + f'<h1 style="margin: 0; font-size: {"20px" if phone else "24px"}; line-height: 1.3; font-weight: 600">Re-run the stress test on the agro portfolio</h1>' + f'<span>{badge("High priority", "warn")}</span>')
    due = ('19 November 2026' + sec('c.request', '<span style="display: flex; flex-direction: column; gap: 2px; margin-top: 4px"><span>New date requested: 26 November 2026. Until it is agreed, the action stays due 19 November 2026.</span>'
                                    + muted('Asked by Farhana Rahman: “The October loan data closes on 23 November.”', 13) + '</span>'))
    where = (sec('s.draft', 'Draft') + sec('s.open', 'Not started') + sec('s.inProgress', 'In progress') + sec('s.donePending', 'Done, waiting to be verified') + sec('s.closed', 'Closed<br>Closed on 23 November 2026.'))
    facts = dl([('Owner', 'Farhana Rahman'), ('Also', 'Tanvir Ahmed'), ('Due', due), ('From', 'Chair’s instruction of 6 November'),
                ('What the committee asked', '“Re-run the stress test with a 30% fall in rice and jute prices and bring the result to MCC 13/2026.”'),
                ('Details', 'Use the October portfolio. Show the effect on the cover of the ten largest agro borrowers.'), ('Where it stands', where)], phone).replace('140px 1fr', '200px 1fr')
    ann = sec('announce', f'<p role="status" tabindex="-1" style="margin: 0; font-size: 16px; font-weight: 500">{{{{announceText}}}}</p>')
    B = lambda l, k, kind='outline': btn(l, k, phone, kind)
    owner_btns = (B('Post an update', 'op.update') + sec('s.open', B('I have started', 'started')) + sec('c.canAsk', B('Ask for a new date', 'op.newDate')) + B('Raise a memo', 'op.raise') + B('Link an existing memo', 'op.link') + B('Mark as done', 'op.done', 'primary'))
    can = sec('c.canSection', '<section aria-labelledby="ac-can" style="display: flex; flex-direction: column; gap: 10px; padding: 14px 0; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border)">'
           + f'<h2 id="ac-can" style="{SR}">What you can do</h2>'
           + sec('c.ownerUnderway', f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{owner_btns}</div>')
           + sec('c.ownerDone', f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{B("Link an existing memo", "op.link")}</div>')
           + sec('c.verifier', f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{B("Link an existing memo", "op.link")}{B("Verify", "op.verify", "primary")}</div>')
           + sec('c.nothing', '<span style="font-size: 15px">There is nothing for you to do on this action.</span>') + '</section>')
    officer_btns = (sec('s.draft', B('Send to the owner', 'op.send', 'primary') + B('Edit', 'op.edit') + B('Discard the draft', 'op.discard')) + sec('c.request', B('Answer the date request', 'op.answer')) + sec('c.underway', B('Edit', 'op.edit') + B('Record an update for the owner', 'op.record') + B('Change the owner', 'op.changeOwner') + B('Change the date', 'op.changeDate') + B('Set the colour', 'op.colour') + B('Keep out of the next report', 'op.keepOut') + B('Cancel the action', 'op.cancel'))
                    + sec('s.donePending', B('Change the owner', 'op.changeOwner') + B('Cancel the action', 'op.cancel')) + sec('s.closed', B('Reopen', 'op.reopen')))
    officers = sec('v.secretary', '<section style="display: flex; flex-direction: column; gap: 10px">' + h2('For the committee’s officers') + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{officer_btns}</div></section>')
    memo_row = (f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px">{svg(I["file"], 14)}'
                + f'<a href="Memo{P(phone)}.dc.html" style="font-size: 14px; font-weight: 500; color: var(--fg)">RSK/2026/0047 — Agro portfolio stress test, November 2026</a>'
                + sec('s.inProgress', badge('In review', 'warn')) + sec('s.doneOrLater', badge('Approved', 'ok')) + muted('Raised from this action', 12) + '</li>')
    memos = ('<section style="display: flex; flex-direction: column; gap: 8px">' + h2('Follow-up memos') + sec('c.noMemo', muted('No memo follows up this action yet.', 14))
             + sec('s.started', f'<ul style="list-style: none; margin: 0; padding: 0">{memo_row}</ul>') + '</section>')
    tl = ''
    for cond, date, head_, text, f in TL:
        li = (f'<li style="display: grid; grid-template-columns: {"1fr" if phone else "110px 1fr"}; gap: {"2px" if phone else "12px"}; padding: 10px 0; border-top: 1px solid var(--hover)">{muted(date, 13)}'
              + f'<span style="display: flex; flex-direction: column; gap: 4px"><span style="font-size: 14px; font-weight: 500">{head_}</span>' + (f'<span style="font-size: 14px">“{text}”</span>' if text else '')
              + (f'<span style="display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; padding: 4px 8px; border: 1px solid var(--border); border-radius: 6px; font-size: 13px">{svg(I["file"], 13)}{f}</span>' if f else '') + '</span></li>')
        tl += sec(cond, li) if cond else li
    timeline = '<section style="display: flex; flex-direction: column">' + h2('Timeline') + f'<ol style="list-style: none; margin: 8px 0 0; padding: 0">{tl}</ol></section>'
    gone = empty('This action is not there, or it is not yours to see.', phone)
    return f'<div style="display: flex; flex-direction: column; gap: 16px; max-width: 900px">' + sec('c.visible', f'{top}{facts}{ann}{can}{officers}{memos}{timeline}') + sec('c.gone', gone) + '</div>'
ACTION_JS = r"""
    const viewer = this.props.viewer || 'owner';
    const v = { owner: viewer === 'owner', secretary: viewer === 'secretary', member: viewer === 'member' };
    const sk = this.props.state || 'open'; const s = {}; ['draft', 'open', 'inProgress', 'donePending', 'closed'].forEach((k) => { s[k] = k === sk; });
    s.started = !s.open && !s.draft; s.doneOrLater = s.donePending || s.closed;
    const underway = s.open || s.inProgress; const request = !!this.props.dateRequest && underway;
    const c = { request: request, underway: underway, canAsk: !request, ownerUnderway: v.owner && underway, ownerDone: v.owner && s.donePending, verifier: v.secretary && s.donePending,
      nothing: v.member || (v.owner && s.closed) };
    c.canSection = c.ownerUnderway || c.ownerDone || c.verifier || c.nothing;
    c.issued = !s.draft; c.noMemo = s.open || s.draft; c.gone = s.draft && !v.secretary; c.visible = !c.gone;
    const r = { amber: underway };
""" + dialogs_js(ACTION_DIALOGS) + r"""    const vals = Object.assign(base, { v: v, s: s, c: c, r: r, announce: !!st.announce, announceText: st.announce || '',
      started: () => this.setState({ announce: 'The action now shows as in progress.' }), noop: () => {}, dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false });
"""
ACTION_PROPS = ('"viewer":{"editor":"enum","options":["owner","secretary","member"],"default":"owner"},"state":{"editor":"enum","options":["draft","open","inProgress","donePending","closed"],"default":"open"},'
                '"dateRequest":{"editor":"boolean","default":false},' + dlg_props(ACTION_DIALOGS))
BOARDS.append(('Action', 'MCC A14/2026', action_page, ACTION_DIALOGS, ACTION_PROPS, ACTION_JS, 1500, 'Committees', 'Committees'))

build(BOARDS)
c = proj / 'canvas.json'; d = json.loads(c.read_text())
ROWS = [('Resolution', 'A resolution: MCC/2026/031', 1000, 'ocResTitle'), ('Decisions', 'The decisions register', 1300, 'ocDecTitle'), ('Declarations', 'The register of declarations of interest', 900, 'ocDeclTitle'),
        ('ActionReport', 'The action taken report: MCC 12/2026', 1700, 'ocReportTitle'), ('Action', 'An action: MCC A14/2026', 1500, 'ocActionTitle')]
y = canvas_rows(d, 'committees', ROWS, 15200)
d['notes'].setdefault('outcomesNote', {'page': 'committees', 'x': 2030, 'y': 15200, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
d['notes']['outcomesNote']['text'] = (
    'Outcomes: what is designed here\n\n'
    '• A resolution (MCC/2026/031, the Meghna Agro renewal), the decisions register, the register of declarations of interest, the action taken report of MCC 12/2026 and an action (MCC A14/2026, Farhana’s stress test).\n'
    '• Resolution: `viewer` (member; secretary, who issues certified extracts; recused), `state` (in force, void), `extract` (none, being made, ready, failed). The page has no vote, history or void button: the app has none.\n'
    '• Decisions register: `viewer` (member; oversight, who may export), `results` (list, no match, nothing yet, refused), `moreFilters`. Restricted rows show their number only. Like the app, the registers use words, not colours.\n'
    '• Declarations register, in the administrator’s shell: `viewer` (an administrator reads it, as do secretaries, chairs and oversight; a member is refused, as the app does) and `empty`.\n'
    '• Action taken report: `viewer` (member; secretary, who closes what the committee agreed). Built when the agenda is published; it never changes.\n'
    '• Action: `viewer` (owner, secretary, member), `state` (a draft only officers see, not started, in progress, done to be verified, closed) and `dateRequest`. Buttons show by who may act; the officers’ buttons are their own section. After a change, a status line says what happened.\n'
    '• Every dialog is on the board’s `dialog` tweak, with `error`.\n'
    '• API: nothing new.')
c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('ok', y)
