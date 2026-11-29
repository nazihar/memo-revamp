"""Committee analytics (Committees canvas page): the overview, a committee's detail, its attendance and one member's
attendance. Desktop and phone.

Copy, rules and vocabularies from web/src/features/analytics (OverviewPage, DetailPage, AttendancePage, MemberPage,
PeriodPicker, bars, messages) (master, 2026-11-29). As in the app there are no KPI tiles, trends or rankings: every
measure is a sentence, a table and, beside it, one-series horizontal bars that repeat the table (aria-hidden), in the
shell's chart hue (--series-1) on a light track, with the value written past the bar's end.

The period is the last 12 months to the boards' today (18 Nov 2025 – 17 Nov 2026). The Management Credit Committee held
12 meetings: attendance 55 of 64 expected seats (86%), 23 decisions on submissions (median 41 days), 4 deferred,
9 of 11 meetings with a papers deadline on time. Farhana Rahman sees it as a member (her own attendance row, no late
counts); the `viewer` tweak's oversight sees every committee, every member and the late counts, and may export.
Safe to rerun.
"""
import json
from cm_kit import *

def h2(t, extra=''): return f'<h2 style="margin: 0; font-size: 16px; font-weight: 600{extra}">{t}</h2>'
P = PH_SUFFIX
ARROW = '<span aria-hidden="true"> →</span>'
def go(t, href): return f'<a href="{href}" style="font-size: 14px; font-weight: 500; color: var(--fg)">{t}{ARROW}</a>'
TRACK = 'var(--hover)'
def bar(pct, label, w='100%', h=10):
    """One horizontal bar: the track, the bar from the inline start with a 4px rounded end, the value past its end."""
    return (f'<span aria-hidden="true" style="display: flex; align-items: center; gap: 8px; width: {w}"><span style="flex: 1; height: {h}px; border-radius: 0 4px 4px 0; background: {TRACK}; overflow: hidden">'
            f'<span style="display: block; width: {pct}%; height: 100%; border-radius: 0 4px 4px 0; background: var(--series-1)"></span></span><span style="flex-shrink: 0; min-width: 52px; font-size: 12px; color: var(--fg); font-variant-numeric: tabular-nums">{label}</span></span>')
def bars(rows):
    """rows: (name, pct of the scale or None, label)."""
    return ('<div aria-hidden="true" style="display: flex; flex-direction: column; gap: 10px; padding-top: 34px">' + ''.join(
        f'<div style="display: flex; flex-direction: column; gap: 3px"><span style="font-size: 12px; color: var(--muted-fg)">{n}</span>'
        + (bar(p, l) if p is not None else f'<span style="font-size: 12px; color: var(--muted-fg)">{l}</span>') + '</div>' for n, p, l in rows) + '</div>')
def figure(fid, title, sentence, basis, table_html, bars_html, phone, controls='', notes='', links=''):
    grid = (f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "3fr 2fr"}; gap: {"12px" if phone else "24px"}; align-items: start">{table_html}' + (bars_html if bars_html else '') + '</div>')
    return (f'<section id="{fid}" aria-labelledby="{fid}-h" style="{CARD}; padding: {"14px" if phone else "18px 20px"}; display: flex; flex-direction: column; gap: 12px">'
            f'<div style="display: flex; flex-direction: column; gap: 4px"><h2 id="{fid}-h" style="margin: 0; font-size: 16px; font-weight: 600">{title}</h2><p style="margin: 0; font-size: 15px">{sentence}</p>'
            + (muted(basis, 13) if basis else '') + '</div>' + controls + grid + (f'<p style="margin: 0; font-size: 13px; color: var(--text-2)">{notes}</p>' if notes else '')
            + (f'<div style="display: flex; flex-wrap: wrap; gap: 8px 20px">{links}</div>' if links else '') + '</section>')
def ttable(caption, heads, rows, phone, right=()):
    """A plain table (phones: a key-value list per row)."""
    if phone:
        items = ''.join('<li style="padding: 10px 0; border-top: 1px solid var(--hover); display: flex; flex-direction: column; gap: 3px">'
                        + f'<span style="font-size: 14px; font-weight: 500">{r[0]}</span>' + ''.join(f'<span style="display: flex; justify-content: space-between; gap: 8px; font-size: 13px"><span style="color: var(--muted-fg)">{heads[i]}</span><span style="text-align: right">{c}</span></span>' for i, c in enumerate(r) if i) + '</li>' for r in rows)
        return f'<ul aria-label="{caption}" style="list-style: none; margin: 0; padding: 0">{items}</ul>'
    th = ''.join(f'<th scope="col" style="height: 34px; {TH}; {"text-align: right" if i in right else ""}">{hd}</th>' for i, hd in enumerate(heads))
    body = ''.join('<tr style="border-top: 1px solid var(--hover)">' + ''.join(
        (f'<th scope="row" style="padding: 8px 12px; text-align: left; font-weight: 500; white-space: nowrap">{c}</th>' if i == 0 else f'<td style="padding: 8px 12px; {"text-align: right; font-variant-numeric: tabular-nums" if i in right else ""}">{c}</td>') for i, c in enumerate(r)) + '</tr>' for r in rows)
    return f'<table style="width: 100%; border-collapse: collapse; font-size: 14px"><caption style="{SR}">{caption}</caption><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table>'
def period_picker(phone):
    sel_ = sel(['Last 12 months', 'Last 2 years', 'Last 5 years', 'This year so far', 'Last calendar year', 'Choose dates'], phone)
    custom = sec('custom', f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px">' + ''.join(f'<div style="display: flex; flex-direction: column; gap: 6px; {"flex: 1" if phone else "width: 160px"}"><label style="font-size: 13px; font-weight: 500">{l}</label>{inp(v, phone, typ="date")}</div>' for l, v in (('From', '2026-01-01'), ('To', '2026-11-17'))) + btn('Show', 'noop', phone, 'primary') + '</div>')
    return (f'<form aria-label="Period" style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px"><div style="display: flex; flex-direction: column; gap: 6px; {"width: 100%" if phone else "width: 220px"}"><label style="font-size: 13px; font-weight: 500">Period</label>{sel_}</div>{custom}</form>')
SHOWING = '<p aria-live="polite" style="margin: 0; font-size: 14px; color: var(--muted-fg)">Showing 18 Nov 2025 – 17 Nov 2026</p>'
STATES = ('<div role="alert" style="padding: 10px 12px; border-radius: 8px; border: 1px solid var(--danger-border, var(--border)); background: var(--danger-bg, var(--subtle)); color: var(--danger-fg); font-size: 14px">A period can be at most 10 years. Choose a shorter one.</div>')
REFUSED = lambda phone: empty('Analytics are for committee members, officers and oversight.', phone)

# ================================================================ data: the Management Credit Committee
MEETINGS = [  # label, date, papers (On time, Late, No deadline), late items, late papers, attended, expected
    ('MCC 11/2026', '5 Nov 2026', 'On time', 0, 0, 4, 5), ('MCC 10/2026', '8 Oct 2026', 'Late', 3, 4, 4, 5), ('MCC 9/2026', '22 Sep 2026', 'No deadline', 0, 0, 4, 5),
    ('MCC 8/2026', '10 Sep 2026', 'On time', 0, 0, 5, 5), ('MCC 7/2026', '13 Aug 2026', 'On time', 0, 0, 4, 5), ('MCC 6/2026', '9 Jul 2026', 'On time', 0, 0, 4, 5),
    ('MCC 5/2026', '11 Jun 2026', 'On time', 0, 0, 5, 5), ('MCC 4/2026', '14 May 2026', 'Late', 2, 3, 4, 6), ('MCC 3/2026', '9 Apr 2026', 'On time', 0, 0, 5, 6),
    ('MCC 2/2026', '12 Mar 2026', 'On time', 0, 0, 5, 6), ('MCC 1/2026', '12 Feb 2026', 'On time', 0, 0, 6, 6), ('MCC 12/2025', '10 Dec 2025', 'On time', 0, 0, 5, 5)]
SEATS = [  # name, role, expected, attended, remote, apologies, absent, rate
    ('Abdul Kader', 'Chair', '12', 12, 0, '0', 0, 100), ('Farhana Rahman', 'Member', '12', 10, 1, '2', 0, 83), ('Kamal Hasan', 'Member', '5', 4, 0, '1', 0, 80),
    ('Karim Reza', 'Member', '6', 5, 0, '1', 0, 83), ('Mahmud Karim', 'Member', '11 (from 15 Dec)', 10, 0, '1', 0, 91), ('Rafiq Chowdhury', 'Member', '6 (from 1 Jul)', 3, 1, '3 (2 by alternate)', 0, 50), ('Shirin Akter', 'Vice-chair', '12', 11, 2, '1', 0, 92)]
QUARTERS = [('Q4 2025', 2, None, None, 0), ('Q1 2026', 6, 38, 75, 1), ('Q2 2026', 7, 44, 92, 2), ('Q3 2026', 5, 40, 81, 1), ('Q4 2026', 3, None, None, 0)]
WORKING = {38: 27, 75: 53, 44: 31, 92: 65, 40: 28, 81: 57}
TOO_FEW = 'Too few decisions to show a typical time'
COMMITTEES = [  # name, oversight only, sentence parts, rows
    ('Management Credit Committee', False, '86% attendance at 12 meetings · 1 action overdue · decisions took a median of 41 days', 'Based on 23 decisions you can see in full.',
     [('Attendance', '86%', 86, 'at 12 meetings', 'CommitteeAttendance'), ('Actions overdue now', '1', None, 'none over 90 days; no date changed', 'CommitteeAnalyticsDetail'),
      ('Actions closed on time', '12 of 18', 67, '67% by the original date; 16 by the agreed date', 'CommitteeAnalyticsDetail'),
      ('Time to decision', '41 days', None, 'median; 9 in 10 within 88 days (23 decisions)', 'CommitteeAnalyticsDetail'), ('Items deferred', '4 of 23', 17, '17%; 1 item deferred twice', 'CommitteeAnalyticsDetail'),
      ('Papers on time', '9 of 11', 82, '82% of meetings published by the papers deadline{LATE}', 'CommitteeAnalyticsDetail')]),
    ('Asset Liability Committee', True, '91% attendance at 11 meetings · no actions overdue · Too few decisions to show a typical time', 'Based on 3 decisions you can see in full.',
     [('Attendance', '91%', 91, 'at 11 meetings', 'CommitteeAttendance'), ('Actions overdue now', '0', None, 'None', None),
      ('Actions closed on time', '9 of 10', 90, '90% by the original date; 10 by the agreed date', 'CommitteeAnalyticsDetail'),
      ('Time to decision', 'Not shown', None, 'Too few decisions to show a typical time (3 decisions)', None), ('Items deferred', '0 of 3', 0, '0%; no item deferred twice', 'CommitteeAnalyticsDetail'),
      ('Papers on time', '11 of 11', 100, '100% of meetings published by the papers deadline{LATE0}', 'CommitteeAnalyticsDetail')]),
    ('Board Risk Committee', True, '94% attendance at 6 meetings · 2 actions overdue · decisions took a median of 23 days', 'Based on 9 decisions you can see in full.',
     [('Attendance', '94%', 94, 'at 6 meetings', 'CommitteeAttendance'), ('Actions overdue now', '2', None, '1 over 90 days; 1 with its date changed', 'CommitteeAnalyticsDetail'),
      ('Actions closed on time', '7 of 8', 88, '88% by the original date; 8 by the agreed date', 'CommitteeAnalyticsDetail'),
      ('Time to decision', '23 days', None, 'median; 9 in 10 within 40 days (9 decisions)', 'CommitteeAnalyticsDetail'), ('Items deferred', '1 of 9', 11, '11%; no item deferred twice', 'CommitteeAnalyticsDetail'),
      ('Papers on time', '5 of 6', 83, '83% of meetings published by the papers deadline{LATE1}', 'CommitteeAnalyticsDetail')]),
]
LATE_WORDS = {'{LATE}': '; 5 late items, 7 late papers', '{LATE0}': '; 0 late items, 0 late papers', '{LATE1}': '; 1 late item, 2 late papers'}

# ================================================================ the overview
def overview_page(phone):
    head = title_block('Committee analytics', lead('These figures count only the meetings, decisions and actions you can see.', phone), phone)
    pick = sec('v.oversight', f'<div style="display: flex; flex-direction: column; gap: 6px; {"width: 100%" if phone else "width: 280px"}"><label style="font-size: 13px; font-weight: 500">Committee</label>{sel(["All my committees", "Asset Liability Committee", "Board Risk Committee", "Management Credit Committee"], phone)}</div>')
    controls = f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px">{period_picker(phone)}{pick}</div>'
    cards = ''
    for name, ov, sentence, basis, rows in COMMITTEES:
        def cell_detail(pct, words, officer):
            for k, v in LATE_WORDS.items(): words = words.replace(k, v if officer else '')
            return (f'<span style="display: flex; {"flex-direction: column; align-items: flex-start" if phone else "align-items: center"}; gap: 8px">' + (bar(pct, '', '8rem', 8).replace('min-width: 52px', 'min-width: 0') if pct is not None else '') + f'<span style="font-size: 13px">{words}</span></span>')
        def tbl(officer):
            trs = []
            for m, val, pct, words, target in rows:
                v_ = f'<a href="{target}{P(phone)}.dc.html" style="font-weight: 600; color: var(--fg)">{val}</a>' if target else f'<span style="font-weight: 600">{val}</span>'
                trs.append([m, v_, cell_detail(pct, words, officer)])
            return ttable(name, ['Measure', 'Value', 'Detail'], trs, phone, right=(1,))
        body = (sec('v.member', tbl(False)) + sec('v.oversight', tbl(True))) if not ov else tbl(True)
        links = go('Attendance per member', 'CommitteeAttendance' + P(phone) + '.dc.html') + go('Committee detail', 'CommitteeAnalyticsDetail' + P(phone) + '.dc.html')
        card = (f'<section aria-labelledby="ov-{name.split()[0]}" style="{CARD}; padding: {"14px" if phone else "18px 20px"}; display: flex; flex-direction: column; gap: 12px">'
                f'<div style="display: flex; flex-direction: column; gap: 4px"><h2 id="ov-{name.split()[0]}" style="margin: 0; font-size: 16px; font-weight: 600">{name}</h2><p style="margin: 0; font-size: 15px">{sentence}</p>{muted(basis, 13)}</div>'
                + body + f'<div style="display: flex; flex-wrap: wrap; gap: 8px 20px">{links}</div></section>')
        cards += sec('v.oversight', card) if ov else card
    return (f'<div style="display: flex; flex-direction: column; gap: 16px; max-width: 1080px">{head}' + sec('st.ok', controls + SHOWING + cards)
            + sec('st.periodError', controls + STATES) + sec('st.refused', REFUSED(phone)) + '</div>')

# ================================================================ a committee's detail
def detail_page(phone):
    act = go('All committee analytics', 'CommitteeAnalytics' + P(phone) + '.dc.html')
    head = title_block('Management Credit Committee', lead('These figures count only the meetings, decisions and actions you can see.', phone), phone, act)
    att = f'<p style="margin: 0; font-size: 15px">12 meetings held. Overall attendance 86%. {go("Attendance per member", "CommitteeAttendance" + P(phone) + ".dc.html")}</p>'
    days = lambda n, wd: f'{WORKING[n] if wd else n} days'
    def timing(wd):
        few = muted(TOO_FEW, 12)
        rows = [[q, str(n), (days(m, wd) if m else few), (days(p, wd) if p else few)] for q, n, m, p, _ in QUARTERS]
        tb = ttable('Time from submission to decision', ['Quarter', 'Decisions', 'Median', '9 in 10 within'], rows, phone, right=(1, 2, 3))
        mx = 31 if wd else 44
        br = bars([(q, round(100 * (WORKING[m] if wd else m) / mx) if m else None, days(m, wd) if m else TOO_FEW) for q, n, m, p, _ in QUARTERS])
        s = 'Decisions took a median of 29 working days; 9 in 10 within 62 working days.' if wd else 'Decisions took a median of 41 days; 9 in 10 within 88 days.'
        return s, tb, br
    toggle = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px"><button type="button" aria-pressed="{{{{wdAria}}}}" onClick="{{{{toggleWd}}}}" style="{{{{wdStyle}}}}">Count working days</button>'
              + muted('Calendar days by default; working days follow the business calendar.', 12) + '</div>')
    figs = ''
    for wd in (False, True):
        s, tb, br = timing(wd)
        figs += sec('wd.on' if wd else 'wd.off', figure('timing', 'Time from submission to decision', s, 'Based on 23 decisions you can see in full.', tb, br, phone, toggle,
                                                       'By memo type: Credit memo: ' + ('27 working days' if wd else '39 days') + ' (19), Risk report: too few to show (4)', go('Open these decisions', 'Decisions' + P(phone) + '.dc.html')))
    drows = [[q, str(n), str(dfr), f'{round(100 * dfr / n)}%'] for q, n, m, p, dfr in QUARTERS]
    figs += figure('deferrals', 'Items deferred', 'Items deferred: 4 of 23 (17%); 1 item deferred twice.', 'Based on 23 decisions you can see in full.',
                   ttable('Items deferred', ['Quarter', 'Decisions', 'Deferred', 'Share'], drows, phone, right=(1, 2, 3)),
                   bars([(q, round(100 * dfr / n), f'{round(100 * dfr / n)}%') for q, n, m, p, dfr in QUARTERS]), phone, links=go('Open deferred items', 'Decisions' + P(phone) + '.dc.html'))
    arows = [['Farhana Rahman', '1', '1', '0', '0', '0']]
    figs += figure('actions', 'Actions overdue by owner', '1 action is overdue; none for over 90 days.', '18 closed in the period: 12 by the original date, 16 by the agreed date.',
                   ttable('Actions overdue by owner', ['Owner', 'Overdue', '1–30 days', '31–90 days', 'Over 90 days', 'Date changed'], arows, phone, right=(1, 2, 3, 4, 5)),
                   bars([('Farhana Rahman', 100, '1')]), phone)
    def papers(officer):
        tone = {'On time': 'ok', 'Late': 'danger', 'No deadline': 'neutral'}
        rows = [[f'<a href="Meeting{P(phone)}.dc.html" style="color: var(--fg)">{l}</a>', d, badge(p, tone[p])] + ([str(li), str(lp)] if officer else []) + [f'{a} of {e}'] for l, d, p, li, lp, a, e in MEETINGS]
        heads = ['Meeting', 'Date', 'Agenda and papers'] + (['Late items', 'Late papers'] if officer else []) + ['Attendance']
        return ttable('Papers on time', heads, rows, phone, right=tuple(range(3, len(heads))))
    pfig = lambda officer: figure('papers', 'Papers on time', 'Papers on time: 9 of 11 meetings with a deadline.', '7 late papers and 5 late items in the period.' if officer else '',
                                  papers(officer), '', phone, links=go('Meetings of this committee', 'Committee' + P(phone) + '.dc.html')).replace('grid-template-columns: 3fr 2fr', 'grid-template-columns: 1fr')
    figs += sec('v.member', pfig(False)) + sec('v.oversight', pfig(True))
    return f'<div style="display: flex; flex-direction: column; gap: 16px; max-width: 1080px">{head}{period_picker(phone)}{SHOWING}{att}{figs}</div>'

# ================================================================ a committee's attendance
def attendance_page(phone):
    exp = sec('v.oversight', btn('Export for the annual report', 'exported', phone, 'outline', 'list'))
    head = title_block('Management Credit Committee — attendance', sec('v.oversight', lead('A spreadsheet of this table with the committee, the period and who produced it. Each export is recorded.', phone)), phone, exp)
    ld = '<p style="margin: 0; font-size: 15px">12 meetings held. Overall attendance 86%.</p>'
    mine = sec('v.member', '<p style="margin: 0; font-size: 15px; font-weight: 600">Your attendance: 10 of 12 meetings (83%). The committee’s overall attendance: 86%.</p>')
    def sort_head(label, key, active):
        icon = '<path d="m21 16-4 4-4-4"></path><path d="M17 20V4"></path><path d="m3 8 4-4 4 4"></path><path d="M7 4v16"></path>'
        return (f'<button type="button" title="Sort by {key}" onClick="{{{{sortBy.{key}}}}}" style="display: inline-flex; align-items: center; gap: 4px; padding: 0; border: 0; background: transparent; font: inherit; color: inherit; cursor: pointer">{label}'
                + svg(icon, 13, ' style="color: var(--muted-fg)"') + '</button>')
    def rows(order, member_only):
        data = sorted(SEATS, key=(lambda r: (-r[7], r[0])) if order == 'rate' else (lambda r: r[0]))
        if member_only: data = [r for r in data if r[0] == 'Farhana Rahman']
        return [[f'<a href="CommitteeAttendanceMember{P(phone)}.dc.html" style="color: var(--fg)">{n}</a>', role, e, str(a), str(rm), ap, str(ab),
                 (f'{rate}%' if phone else f'<span style="display: flex; align-items: center; justify-content: flex-end; gap: 8px">{bar(rate, str(rate) + "%", "120px", 8)}</span>')] for n, role, e, a, rm, ap, ab, rate in data]
    def tbl(order, member_only):
        heads = [sort_head('Member', 'name', order == 'name'), 'Role', 'Expected', 'Attended', 'Of which remote', 'Apologies', 'Absent', sort_head('Rate', 'rate', order == 'rate')]
        if phone: heads = ['Member', 'Role', 'Expected', 'Attended', 'Of which remote', 'Apologies', 'Absent', 'Rate']
        t = ttable('Management Credit Committee — attendance', heads, rows(order, member_only), phone, right=(2, 3, 4, 5, 6, 7))
        return t if phone else f'<div style="{CARD}; padding: 4px 8px">{t}</div>'
    table_ = (sec('v.member', tbl('name', True)) + sec('v.oversight', sec('o.name', tbl('name', False)) + sec('o.rate', tbl('rate', False))))
    foot = muted('“By alternate”: an alternate attended in the member’s place; this is not counted as the member’s attendance.', 13)
    long_ = f'<div style="padding: 12px 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--card); font-size: 14px">Attendance per member covers at most 5 years. Choose a shorter period to see each member and to export.</div>'
    return (f'<div style="display: flex; flex-direction: column; gap: 14px; max-width: 1080px">{head}{period_picker(phone)}{SHOWING}{ld}{mine}'
            + sec('tooLong', long_) + sec('fits', table_ + foot) + go('Back to the committee detail', 'CommitteeAnalyticsDetail' + P(phone) + '.dc.html') + '</div>')

# ================================================================ one member's attendance
MINE = [('MCC 11/2026', '5 Nov 2026', 'Attended in person'), ('MCC 10/2026', '8 Oct 2026', 'Attended in person'), ('MCC 9/2026', '22 Sep 2026', 'Attended remotely (joined late)'),
        ('MCC 8/2026', '10 Sep 2026', 'Attended in person'), ('MCC 7/2026', '13 Aug 2026', 'Apologies'), ('MCC 6/2026', '9 Jul 2026', 'Attended in person'), ('MCC 5/2026', '11 Jun 2026', 'Attended in person'),
        ('MCC 4/2026', '14 May 2026', 'Attended in person (left early)'), ('MCC 3/2026', '9 Apr 2026', 'Apologies'), ('MCC 2/2026', '12 Mar 2026', 'Attended in person'), ('MCC 1/2026', '12 Feb 2026', 'Attended in person'), ('MCC 12/2025', '10 Dec 2025', 'Attended in person')]
def member_page(phone):
    head = title_block('Farhana Rahman', lead('Management Credit Committee', phone), phone)
    t = ttable('Meetings and attendance', ['Meeting', 'Date', 'Attendance'], [[f'<a href="Meeting{P(phone)}.dc.html" style="color: var(--fg)">{l}</a>', d, w] for l, d, w in MINE], phone)
    return (f'<div style="display: flex; flex-direction: column; gap: 14px; max-width: 860px">{head}' + muted('Showing 18 Nov 2025 – 17 Nov 2026 · Member', 14)
            + '<p style="margin: 0; font-size: 15px">Attended 10 of 12 meetings (83%).</p>' + (t if phone else f'<div style="{CARD}; padding: 4px 8px">{t}</div>')
            + go('Back to attendance', 'CommitteeAttendance' + P(phone) + '.dc.html') + '</div>')

# ================================================================ build
VIEWER = '"viewer":{"editor":"enum","options":["member","oversight"],"default":"member"},'
BASE = r"""
    const viewer = this.props.viewer || 'member';
    const v = { member: viewer === 'member', oversight: viewer === 'oversight' };
    const custom = (this.props.period || 'last12') === 'custom';
"""
OV_JS = BASE + r"""    const sk = this.props.state || 'ok'; const stt = { ok: sk === 'ok', periodError: sk === 'periodError', refused: sk === 'refused' };
    const vals = Object.assign(base, { v: v, st: stt, custom: custom, noop: () => {}, ro: false });
"""
DET_JS = BASE + r"""    const on = st.wd !== undefined ? st.wd : !!this.props.workingDays;
    const wdStyle = 'display: inline-flex; align-items: center; height: ' + (PHONE ? '40px' : '32px') + '; padding: 0 12px; border-radius: 8px; font-size: 13px; font-weight: 500; cursor: pointer; ' + (on ? 'border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)' : 'border: 1px solid var(--border); background: var(--bg); color: var(--fg)');
    const vals = Object.assign(base, { v: v, custom: custom, wd: { on: on, off: !on }, wdAria: on ? 'true' : 'false', wdStyle: wdStyle, toggleWd: () => this.setState({ wd: !on }), noop: () => {}, ro: false });
"""
ATT_JS = BASE + r"""    const order = st.sort || this.props.sort || 'name';
    const tooLong = !!this.props.longPeriod;
    const vals = Object.assign(base, { v: v, custom: custom, o: { name: order === 'name', rate: order === 'rate' }, sortBy: { name: () => this.setState({ sort: 'name' }), rate: () => this.setState({ sort: 'rate' }) },
      tooLong: tooLong, fits: !tooLong, exported: () => this.setState({ toast: 'The attendance workbook has been downloaded.' }), noop: () => {}, ro: false });
"""
MEM_JS = r"""
    const vals = Object.assign(base, { ro: false });
"""
PERIOD = '"period":{"editor":"enum","options":["last12","custom"],"default":"last12"},'
BOARDS = [('CommitteeAnalytics', 'Committee analytics', overview_page, VIEWER + PERIOD + '"state":{"editor":"enum","options":["ok","periodError","refused"],"default":"ok"},', OV_JS, 1600),
          ('CommitteeAnalyticsDetail', 'Management Credit Committee — analytics', detail_page, VIEWER + PERIOD + '"workingDays":{"editor":"boolean","default":false},', DET_JS, 2300),
          ('CommitteeAttendance', 'Management Credit Committee — attendance', attendance_page, VIEWER + PERIOD + '"sort":{"editor":"enum","options":["name","rate"],"default":"name"},"longPeriod":{"editor":"boolean","default":false},', ATT_JS, 1000),
          ('CommitteeAttendanceMember', 'Farhana Rahman — attendance', member_page, '', MEM_JS, 1000)]
for name, title, fn, props, js, hgt in BOARDS:
    for phone in (False, True):
        sfx = P(phone)
        page(f'{name}{sfx}.dc.html', title, 'Committee analytics', f'CommitteeAnalytics{sfx}.dc.html', phone, fn(phone), '', props, js, hgt)

c = proj / 'canvas.json'; d = json.loads(c.read_text())
ROWS = [('CommitteeAnalytics', 'Committee analytics', 1600, 'anOverviewTitle'), ('CommitteeAnalyticsDetail', 'Committee analytics: Management Credit Committee', 2300, 'anDetailTitle'),
        ('CommitteeAttendance', 'Attendance per member', 1000, 'anAttendanceTitle'), ('CommitteeAttendanceMember', 'One member’s attendance', 1000, 'anMemberTitle')]
y = canvas_rows(d, 'committees', ROWS, 23400)
d['notes'].setdefault('analyticsNote', {'page': 'committees', 'x': 2030, 'y': 23400, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
d['notes']['analyticsNote']['text'] = (
    'Committee analytics: what is designed here\n\n'
    '• The overview (one card per committee: a sentence, the six measures, links), a committee’s detail (time to decision, items deferred, actions overdue by owner, papers on time), attendance per member and one member’s attendance.\n'
    '• As in the app: no KPI tiles, trends or rank numbers. Each measure is a sentence, then the table, then one-series horizontal bars that repeat it. Bars use the shell’s chart hue on a light track, with the value past the bar’s end; they are hidden from screen readers because the table says the same.\n'
    '• `viewer`: Farhana sees the committee she sits on as a member (her own attendance row, no late-paper counts); oversight sees every committee, every member, the late counts and the export. Typical times need at least 5 decisions (“Too few decisions to show a typical time”).\n'
    '• Other tweaks: `period` (presets, or Choose dates), `state` (period error, refused) on the overview, `workingDays` on the detail, `sort` and `longPeriod` (over 5 years) on attendance.\n'
    '• API: nothing new.')
c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('ok', y)
