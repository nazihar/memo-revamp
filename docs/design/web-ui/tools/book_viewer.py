"""The secure book viewer (Phase 5 E03): boards B1–B6 of docs/plan/phase-5-board-governance/epic-03-secure-viewer/design.md §6.

On the Committees canvas page, under the voting boards; desktop and phone, light and dark (the `theme` tweak every board
has). They show what E03's API offers (design §3: `mine`, a copy's detail with its items map and changes, search by POST,
the print record, the download, the committee type's `book {members, idleMinutes}`) on top of what E01 and E02 built (the
document viewer with its Bookmarks, the officers' Board book panel, the watermarked copies).

  BookCard     B1      "Your board book" on the meeting page (a member; the officers' panel as built, for comparison)
  BookViewer   B2      the viewer: the bar, versions, Bookmarks, What changed, About this copy (phones: sheets and a ⋯ menu)
  BookSearch   B3      the same viewer with Search open (results, the first 100, no results)
  BookPrint    B4      the same viewer with Print open (the range, the progress, not allowed) and Download
  BookStates   B5      the same viewer's states (opening, being prepared, a newer version, an earlier version, closed
                       after idling, no longer available, signed out)
  BookPolicy   B6      the committee type's Board book section (Meetings tab) and its Changes lines

B2–B5 are one viewer with every tweak; only their defaults differ, so each row opens on its own screen. The sample is the
boards' own: MCC 12/2026 (tools/mt_data.py), read by Farhana Rahman, whose copy shows item 6 as a title only. Revision 2
of the agenda added item 5 (and 5.1) and moved Jamuna Steel Mills to item 6. Copy reuses web/src/i18n/messages/en.json
where it has the words (docViewer.*, meetingPage.book.*, forumTypes.meetings.*, shell.signedOut.*, the book notice);
the rest is new and each board says so. Print and download are described as what they are: the reader's name on every
page and a record of each print and download, not a way to stop copying. Run from docs/design/web-ui; rewrites only its
own boards and its canvas entries; safe to rerun.
"""
import json
from cm_kit import *
from mt_data import *
from voting import (h2, h3, pill, callout, t, strong, frow, fcol, panel, details, ok_line, meeting_header, num, pselect,
                    rule_row, rule_row_phone, echo, vsection, STEP_UP)

P = PH_SUFFIX
I.update({
    'booko': '<path d="M12 7v14"></path><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"></path>',
    'listtree': '<path d="M21 12h-8"></path><path d="M21 6H8"></path><path d="M21 18h-8"></path><path d="M3 6v4c0 1.1.9 2 2 2h3"></path><path d="M3 10v6c0 1.1.9 2 2 2h3"></path>',
    'diff': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"></path><path d="M9 10h6"></path><path d="M12 13V7"></path><path d="M9 17h6"></path>',
    'minus': '<path d="M5 12h14"></path>',
    'history': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l4 2"></path>',
    'timer': '<line x1="10" x2="14" y1="2" y2="2"></line><line x1="12" x2="15" y1="14" y2="11"></line><circle cx="12" cy="14" r="8"></circle>',
})
def new_line(board): return muted(f'New, not in the app yet (Phase 5 E03, board {board}). Words the app already has are kept.', 12)
def as_built(): return muted('As in the app (Phase 5 E01, E02). What E03 changes: Open the book opens your own copy in the viewer of boards B2–B5.', 12)
COMMITTEE = 'Management Credit Committee'
CODE2, CODE1 = '7Q4KM2XR', 'K8R3WP2N'
NOTICE = 'Your board book for Management Credit Committee on 18 Nov 2026 is ready, revision 2, marked with your name'
POLICY_LINE = {  # design §4.4: the policy line, in plain words
    'readOnly': 'This book can be read here only. Your name is on every page.',
    'print': 'Your name is on every page. Printing is recorded.',
    'download': 'Your name is on every page. Printing and downloading are recorded.',
}
NO_STOP = 'No setting can stop screenshots or photos.'

# ================================================================ the sample book (Farhana Rahman's copy)
# outline entries: level (0 the book's parts and sections, 1 items, 2 papers), label, first page (None: no papers), note
OUTLINE2 = [(0, 'Cover', 1, ''), (0, 'Contents', 2, ''), (0, 'Opening', None, ''),
            (1, '1  Welcome and apologies', None, 'No papers'), (1, '2  Declarations of interest', None, 'No papers'),
            (1, '3  Minutes of the last meeting', 3, ''), (2, 'Draft minutes of MCC 11/2026', 4, ''),
            (1, '4  Matters arising and actions', 10, ''), (2, 'Action taken report', 11, ''),
            (0, 'Credit proposals', None, ''), (1, '5  Credit line renewal for Meghna Agro', 12, 'New'), (2, 'Credit memo CR/2026/0142', 13, ''), (2, 'Valuation report: Meghna Agro warehouse', 27, ''),
            (1, '5.1  Security cover after the revaluation', 31, 'New'), (2, 'Revaluation summary', 32, ''),
            (1, '6  Restructuring: Jamuna Steel Mills', 34, 'Restricted item'),
            (0, 'For noting', None, ''), (1, '7  Watch list movements, October', 35, ''), (2, 'Watch list report, October', 36, ''),
            (1, '8  Large exposures report, October', 42, ''), (2, 'Large exposures, October', 43, ''),
            (0, 'Close', None, ''), (1, '9  Any other business', None, 'No papers')]
OUTLINE1 = [(0, 'Cover', 1, ''), (0, 'Contents', 2, ''), (0, 'Opening', None, ''),
            (1, '1  Welcome and apologies', None, 'No papers'), (1, '2  Declarations of interest', None, 'No papers'),
            (1, '3  Minutes of the last meeting', 3, ''), (2, 'Draft minutes of MCC 11/2026', 4, ''),
            (1, '4  Matters arising and actions', 10, ''), (2, 'Action taken report', 11, ''),
            (0, 'Credit proposals', None, ''), (1, '5  Restructuring: Jamuna Steel Mills', 12, 'Restricted item'),
            (0, 'For noting', None, ''), (1, '6  Watch list movements, October', 13, ''), (2, 'Watch list report, October', 14, ''),
            (1, '7  Large exposures report, October', 20, ''), (2, 'Large exposures, October', 21, ''),
            (0, 'Close', None, ''), (1, '8  Any other business', None, 'No papers')]
CHANGES2 = [('Item 5 · Credit line renewal for Meghna Agro: new', 12), ('Item 5.1 · Security cover after the revaluation: new', 31),
            ('Item 6 · Restructuring: Jamuna Steel Mills: moved from item 5', 34)]
CHANGES3 = [('Item 7 · Watch list movements, October: paper replaced', 35)]
HITS = [(2, '5  Credit line renewal for ', 'Meghna Agro', '  ·  page 12'), (12, 'Item 5 · Credit line renewal for ', 'Meghna Agro', ' · For decision'),
        (13, 'renew the working capital line of ', 'Meghna Agro', ' Industries Ltd, a customer since 2011'), (14, 'Credit line renewal for ', 'Meghna Agro', ' Industries Ltd. Working capital line of BDT'),
        (15, 'the group structure of ', 'Meghna Agro', ' and its two subsidiaries'), (18, 'stock statements submitted by ', 'Meghna Agro', ' for September 2026'),
        (22, 'the exposure to ', 'Meghna Agro', ' stays within the single-borrower limit'), (27, 'Valuation report: ', 'Meghna Agro', ' warehouse, Narayanganj'),
        (28, 'the warehouse owned by ', 'Meghna Agro', ' was inspected on 2 November'), (31, 'Security cover of ', 'Meghna Agro', ' after the revaluation'),
        (32, 'the cover for ', 'Meghna Agro', ' falls to 104% on the values of March'), (33, 'restoring the cover of ', 'Meghna Agro', ' to 120% before the first drawdown')]
MANY = [(11, 'overdue amount of ', 'BDT', ' 4,200,000 cleared on 30 October'), (13, 'working capital line of ', 'BDT', ' 250,000,000 for 12 months'), (14, 'Working capital line of ', 'BDT', ' 250,000,000'),
        (14, 'of which funded ', 'BDT', ' 180,000,000 and non-funded'), (15, 'paid-up capital of ', 'BDT', ' 600,000,000'), (16, 'turnover rose to ', 'BDT', ' 3,940,000,000 in 2025'),
        (16, 'net profit of ', 'BDT', ' 212,000,000, up 9%'), (17, 'current assets of ', 'BDT', ' 1,105,000,000'), (18, 'stock of ', 'BDT', ' 610,000,000 at 30 September'),
        (18, 'receivables of ', 'BDT', ' 288,000,000'), (19, 'interest income of ', 'BDT', ' 31,000,000 a year'), (20, 'a fee of ', 'BDT', ' 1,250,000 on renewal'),
        (22, 'group exposure of ', 'BDT', ' 410,000,000'), (27, 'market value of ', 'BDT', ' 520,000,000')]

# ================================================================ pieces
def ibtn(icon, label, click, phone, pressed=None, expanded=None, show_label=True, extra='', bg=None):
    """A ghost button of the viewer's bar: icon and label on desktop, icon only (44px) on phones."""
    a = (f' aria-pressed="{h(pressed)}"' if pressed else '') + (f' aria-expanded="{h(expanded)}"' if expanded else '')
    lab = show_label and not phone
    st_ = (f'display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: {"44px" if phone else "32px"}; {"width: 44px; padding: 0" if not lab else "padding: 0 10px"}; '
           f'border: 0; border-radius: 8px; background: {h(bg) if bg else "transparent"}; color: var(--fg); font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; flex-shrink: 0{extra}')
    return f'<button type="button" class="ghost" onClick="{h(click)}"{a}{"" if lab else f" aria-label=\"{label}\""} style="{st_}">{svg(I[icon], 16)}{label if lab else ""}</button>'
def sheet_or_side(title, body, phone, pid):
    """A side panel beside the pages (desktop, 320px) or a bottom sheet over them (phones): heading and a close button."""
    close = (f'<button type="button" class="ghost" aria-label="Close {title}" onClick="{h("closePanel")}" style="display: inline-flex; align-items: center; justify-content: center; width: {"44px" if phone else "28px"}; height: {"44px" if phone else "28px"}; '
             f'border: 0; border-radius: 6px; background: transparent; color: var(--muted-fg); cursor: pointer; flex-shrink: 0">{svg(I["x"], 16)}</button>')
    head = f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: {"4px 8px 8px 16px" if phone else "10px 8px 6px 16px"}">{h2(title, "; font-size: 15px")}{close}</div>'
    inner = f'<div style="flex: 1; min-height: 0; overflow-y: auto; padding: 0 {"16px 16px" if phone else "12px 16px"}; display: flex; flex-direction: column; gap: 10px">{body}</div>'
    if phone:
        return (f'<button type="button" tabIndex="-1" aria-label="Close {title}" onClick="{h("closePanel")}" style="position: absolute; top: 0; right: 0; bottom: 0; left: 0; z-index: 10; border: 0; padding: 0; background: rgba(0,0,0,0.4)"></button>'
                f'<section id="{pid}" aria-label="{title}" style="position: absolute; left: 0; right: 0; bottom: 0; z-index: 11; max-height: 78%; display: flex; flex-direction: column; padding-top: 8px; border-radius: 16px 16px 0 0; background: var(--card); box-shadow: 0 -8px 32px rgba(0,0,0,0.2)">'
                f'<span aria-hidden="true" style="align-self: center; width: 40px; height: 4px; margin-bottom: 4px; border-radius: 2px; background: var(--chip)"></span>{head}{inner}</section>')
    return f'<section id="{pid}" aria-label="{title}" style="width: 320px; flex-shrink: 0; min-height: 0; display: flex; flex-direction: column; border-inline-end: 1px solid var(--border); background: var(--bg)">{head}{inner}</section>'
def list_btn(phone, inner, click, cur=None, style_hole=None):
    st_ = h(style_hole) if style_hole else ''
    c = f' aria-current="{h(cur)}"' if cur else ''
    return (f'<button type="button" class="ghost" onClick="{h(click)}"{c} style="display: flex; flex-direction: column; align-items: stretch; gap: 2px; width: 100%; {"min-height: 44px; " if phone else ""}padding: 7px 8px; border: 0; border-radius: 6px; '
            f'background: transparent; color: var(--fg); text-align: left; font-size: 14px; cursor: pointer; {st_}">{inner}</button>')

# ---------------------------------------------------------------- the page (the PDF page drawn by PDF.js; paper stays white in dark mode)
def page_mock(phone):
    fs = lambda d, p: f'{p if phone else d}px'
    stamp = (f'<p style="margin: 0 0 {fs(14, 8)}; font-family: system-ui, sans-serif; font-size: {fs(9, 6)}; line-height: 1.3; color: #6b7280; text-align: center">'
             f'Farhana Rahman · {COMMITTEE} · Revision {h("rev")} · {h("cp.issuedShort")} · Copy {h("cp.code")}</p>')
    bar = lambda w: f'<span style="display: block; flex-shrink: 0; height: {fs(7, 5)}; width: {w}%; margin-bottom: {fs(9, 6)}; border-radius: 3px; background: #e5e7eb"></span>'
    mark = lambda word, hole: f'<mark style="{h(hole)}">{word}</mark>'
    tag = sec('pg.tag', f'<span style="align-self: flex-end; margin-bottom: 6px; padding: 2px 6px; border: 1px solid #b45309; border-radius: 4px; font-family: system-ui, sans-serif; font-size: {fs(10, 7)}; color: #b45309">New in this version</span>')
    memo = (tag + f'<p style="margin: 0 0 10px; font-size: {fs(15, 11)}; font-weight: 700">CREDIT MEMO — CR/2026/0142</p>'
            f'<p style="margin: 0 0 6px; font-size: {fs(12, 9)}">Credit line renewal for {mark("Meghna Agro", "mk.a")} Industries Ltd. Working capital line of {mark("BDT", "mk.b")} 250,000,000 for 12 months.</p>'
            f'<p style="margin: 0 0 10px; font-size: {fs(12, 9)}">Security cover: 104% on the values of March 2026; to be restored to 120% before the first drawdown.</p>'
            + ''.join(bar(w) for w in (96, 88, 92, 70, 95, 84, 90, 60, 93, 78, 88, 54)))
    holder = (f'<p style="margin: 0 0 10px; font-size: {fs(15, 11)}; font-weight: 700">Item 5 — Restructuring: Jamuna Steel Mills</p>'
              f'<p style="margin: 0 0 6px; font-family: system-ui, sans-serif; font-size: {fs(11, 8)}; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: #6b7280">Restricted item</p>'
              f'<p style="margin: 0; font-size: {fs(12, 9)}">The papers of this item are not in your book.</p>')
    foot = f'<p style="margin: auto 0 0; padding-top: 8px; font-family: system-ui, sans-serif; font-size: {fs(9, 6)}; color: #6b7280; text-align: center">MCC 12/2026 · {h("at")}</p>'
    return (f'<div role="img" aria-label="{h("pageName")}" style="position: relative; width: {"100%" if phone else "620px"}; aspect-ratio: 1 / 1.414; margin: 0 auto; padding: {"14px 16px" if phone else "28px 56px 24px"}; box-sizing: border-box; flex-shrink: 0; '
            f'background: #fff; color: #111827; box-shadow: 0 1px 4px rgba(0,0,0,0.2); font-family: Georgia, serif; display: flex; flex-direction: column; overflow: hidden">'
            f'{stamp}{sec("pg.memo", memo)}{sec("pg.holder", holder)}{foot}</div>')

# ---------------------------------------------------------------- the panels
def p_bookmarks(phone):
    row = (f'<li><button type="button" class="ghost" onClick="{h("bm.pick")}" aria-current="{h("bm.cur")}" style="{h("bm.style")}">'
           f'<span style="flex: 1; min-width: 0">{h("bm.label")}</span><span style="font-size: 12px; color: var(--muted-fg); font-variant-numeric: tabular-nums; white-space: nowrap">{h("bm.right")}</span></button></li>')
    return f'<nav aria-label="Bookmarks"><ul style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px"><sc-for list="{h("bms")}" as="bm" hint-placeholder-count="8">{row}</sc-for></ul></nav>'
def p_changes(phone):
    row = (f'<li>' + list_btn(phone, f'<span>{h("ch.label")}</span><span style="font-size: 12px; color: var(--muted-fg)">{h("ch.page")}</span>', 'ch.pick') + '</li>')
    lines = (sec('cg.some', fcol(muted(h('cg.since'), 13), f'<ul style="list-style: none; margin: 0 -8px; padding: 0; display: flex; flex-direction: column; gap: 2px"><sc-for list="{h("cg.lines")}" as="ch" hint-placeholder-count="3">{row}</sc-for></ul>',
                                 muted('Changed pages carry “New in this version” or “Changed in this version” at the top.', 12), gap=8))
             + sec('cg.first', t('This is your first version of the book.', 14, 'var(--text-2)')))
    return fcol(lines, gap=8)
def p_search(phone):
    field = (f'<div role="search" style="display: flex; flex-direction: column; gap: 6px"><label for="bv-q" style="font-size: 14px; font-weight: 500">Search this book</label>'
             f'<div style="display: flex; gap: 6px"><input id="bv-q" type="search" value="{h("sr.q")}" placeholder="Words or a number" style="flex: 1; min-width: 0; height: {"44px" if phone else "36px"}; padding: 0 10px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 8px; '
             f'background: var(--bg); color: var(--fg); font-family: inherit; font-size: {"16px" if phone else "14px"}">{btn("Search", "noop", phone)}</div></div>')
    status = f'<p role="status" style="margin: 0; font-size: 14px; font-weight: 500">{h("sr.line")}</p>'
    hit = (f'<li>' + list_btn(phone, f'<span style="font-size: 13px; font-weight: 600">Page {h("hit.page")}</span><span style="font-size: 13px; line-height: 19px; color: var(--text-2)">…{h("hit.before")}<mark style="background: var(--warn-bg); color: var(--fg); font-weight: 600">{h("hit.match")}</mark>{h("hit.after")}…</span>',
                                 'hit.pick', 'hit.cur', 'hit.style') + '</li>')
    hits = sec('sr.has', f'<ul aria-label="Results" style="list-style: none; margin: 0 -8px; padding: 0; display: flex; flex-direction: column; gap: 2px"><sc-for list="{h("sr.hits")}" as="hit" hint-placeholder-count="6">{hit}</sc-for></ul>')
    none = sec('sr.none', muted('Search looks only at the words in your copy. Words inside pictures, such as scanned pages, may not be found.', 13))
    many = sec('sr.many', muted('Add words to narrow the search.', 13))
    keys = muted('F or Ctrl+F opens Search; Escape closes it.', 12)
    return fcol(field, status, many, none, hits, keys, gap=10)
def p_info(phone):
    dl = lambda k, v: f'<div style="display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-top: 1px solid var(--hover); font-size: 14px"><dt style="color: var(--muted-fg)">{k}</dt><dd style="margin: 0; text-align: right">{v}</dd></div>'
    facts = '<dl style="margin: 0">' + dl('Version', h('cp.version')) + dl('Pages', h('pages')) + dl('Issued', h('cp.issued')) + dl('Copy code', f'<span style="{MONO}">{h("cp.code")}</span>') + '</dl>'
    lines = fcol(t(ok_line(h('pl.line'), 'user', 'info')), t(ok_line(NO_STOP, 'eye', 'info')), t(ok_line(h('pl.idle'), 'timer', 'info')), t(ok_line('Opening your copy is recorded.', 'check', 'info')), gap=6)
    return fcol(facts, h3('What this copy allows'), lines, sec('pl.earlierLine', muted('Earlier versions can be read and searched here, not printed or downloaded.', 12)), gap=10)

# ---------------------------------------------------------------- the bar
def versions_menu(phone):
    trig = (f'<button type="button" class="ghost" aria-haspopup="menu" aria-expanded="{h("mo.versions")}" onClick="{h("mt.versions")}" style="display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px; '
            f'border: 1px solid var(--border); border-radius: 6px; background: var(--bg); color: var(--fg); font-size: 12px; font-weight: 500; white-space: nowrap; cursor: pointer; flex-shrink: 0">{h("verLabel")}{svg(I["chev"], 12)}</button>')
    item = lambda checked, label, sub, click: (f'<button type="button" role="menuitemradio" aria-checked="{h(checked)}" class="ghost" onClick="{h(click)}" style="display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 6px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--fg); text-align: left; cursor: pointer">'
                                               f'<span style="width: 14px; flex-shrink: 0; margin-top: 2px">{sec(checked, svg(I["check"], 14))}</span><span style="display: flex; flex-direction: column; gap: 1px"><span style="font-size: 14px">{label}</span>{muted(sub, 12)}</span></button>')
    pop = (f'<sc-if value="{h("mo.versions")}" hint-placeholder-val="{h("false")}"><button type="button" tabIndex="-1" aria-label="Close menu" onClick="{h("closeMenu")}" style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 6; border: 0; padding: 0; background: transparent; cursor: default"></button>'
           f'<div role="menu" aria-label="Versions of your book" onKeyDown="{h("menuKey")}" style="position: absolute; z-index: 7; top: 32px; left: 0; min-width: 260px; padding: 4px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 10px; background: var(--card); box-shadow: 0 8px 24px rgba(0,0,0,0.10)">'
           + item('vr.cur', f'Revision {h("curRev")}', f'Issued {h("curIssued")} · your current version', 'pickCurrent') + item('vr.old', 'Revision 1', 'Issued 11 Nov 2026 · earlier', 'pickEarlier') + '</div></sc-if>')
    return f'<span style="position: relative; display: inline-flex">{trig}{pop}</span>'
def bar_desktop(ext=None):
    ext = ext or {}
    back = btn('Back to the meeting', 'noop', False, 'outline', 'back')
    title = f'<div style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px"><h1 id="bv-title" style="min-width: 0; margin: 0; font-size: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{h("title")}</h1>{sec("S.reading", versions_menu(False))}</div>'
    sep = '<span aria-hidden="true" style="width: 1px; height: 20px; background: var(--border); flex-shrink: 0"></span>'
    counter = f'<span style="padding: 0 4px; font-size: 13px; color: var(--muted-fg); font-variant-numeric: tabular-nums; white-space: nowrap"><span aria-hidden="true">{h("at")} / {h("pages")}</span><span style="{SR}">Page {h("at")} of {h("pages")}</span></span>'
    zoom = (btn('', 'noop', False, 'ghost', 'minus', aria='Zoom out').replace('padding: 0 12px', 'padding: 0; width: 32px')
            + f'<button type="button" class="ghost" aria-pressed="true" style="height: 32px; padding: 0 8px; border: 0; border-radius: 8px; background: var(--active); color: var(--fg); font-size: 13px; font-weight: 500; white-space: nowrap">Fit width</button>'
            + btn('', 'noop', False, 'ghost', 'plus', aria='Zoom in').replace('padding: 0 12px', 'padding: 0; width: 32px'))
    panels = (ibtn('listtree', 'Bookmarks', 'tg.bookmarks', False, expanded='pn.bookmarksAria', bg='pn.bookmarksBg') + ibtn('diff', 'What changed', 'tg.changes', False, expanded='pn.changesAria', bg='pn.changesBg')
              + ibtn('search', 'Search', 'tg.search', False, expanded='pn.searchAria', bg='pn.searchBg') + ext.get('bar_panels', ''))
    out = (sec('can.print', btn('Print', 'op.print', False, 'ghost', 'printer')) + ext.get('download', sec('can.download', btn('Download', 'download', False, 'ghost', 'download'))) + ext.get('bar_out', '')
           + ibtn('info', 'About this copy', 'tg.info', False, expanded='pn.infoAria', show_label=False, bg='pn.infoBg').replace('width: 44px', 'width: 32px'))
    tools = f'<div style="display: flex; align-items: center; gap: 2px; flex-shrink: 0">{panels}{ext.get("bar_tools", "")}{sep}{counter}{zoom}{sep}{out}</div>'
    return f'<div style="display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--card)">{back}{title}{sec("S.reading", tools)}</div>'
def bar_phone(ext=None):
    ext = ext or {}
    back = btn('Back to the meeting', 'noop', True, 'outline', 'back')
    more = (f'<button type="button" class="ghost" aria-label="More" aria-haspopup="menu" aria-expanded="{h("mo.more")}" onClick="{h("mt.more")}" style="display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border: 0; border-radius: 8px; background: transparent; color: var(--fg)">{svg(I["dots"], 18)}</button>')
    row1 = f'<div style="display: flex; align-items: center; gap: 4px">{back}<span style="flex: 1"></span>{sec("S.reading", ibtn("search", "Search", "tg.search", True, expanded="pn.searchAria") + ext.get("phone_bar", "") + more)}</div>'
    counter = sec('S.reading', f'<span style="font-size: 13px; color: var(--muted-fg); font-variant-numeric: tabular-nums; white-space: nowrap"><span aria-hidden="true">{h("at")} / {h("pages")}</span><span style="{SR}">Page {h("at")} of {h("pages")}</span></span>')
    row2 = f'<div style="display: flex; align-items: center; gap: 8px; min-height: 24px"><h1 id="bv-title" style="flex: 1; min-width: 0; margin: 0; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{h("title")}</h1>{counter}</div>'
    return f'<div style="display: flex; flex-direction: column; gap: 2px; padding: 4px 8px 8px 12px; border-bottom: 1px solid var(--border); background: var(--card)">{row1}{row2}</div>'
def more_sheet(ext=None):
    ext = ext or {}
    row = lambda label, click, icon: (f'<button type="button" class="ghost" onClick="{h(click)}" style="display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 0 4px; border: 0; border-top: 1px solid var(--hover); background: transparent; color: var(--fg); font-size: 15px; text-align: left">'
                                      f'{svg(I[icon], 18, " style=\"color: var(--text-2)\"")}{label}</button>')
    rows = (row('Bookmarks', 'tg.bookmarks', 'listtree') + row('What changed', 'tg.changes', 'diff') + row('About this copy', 'tg.info', 'info') + ext.get('more_rows', '')
            + sec('vr.cur', row('Open revision 1 (earlier)', 'pickEarlier', 'history')) + sec('vr.old', row(f'Open revision {h("curRev")} (current)', 'pickCurrent', 'history'))
            + sec('can.print', row('Print', 'op.print', 'printer')) + sec('can.download', row('Download', 'download', 'download')) + ext.get('more_out', ''))
    return (f'<sc-if value="{h("mo.more")}" hint-placeholder-val="{h("false")}"><button type="button" tabIndex="-1" aria-label="Close" onClick="{h("closeMenu")}" style="position: absolute; top: 0; right: 0; bottom: 0; left: 0; z-index: 20; border: 0; padding: 0; background: rgba(0,0,0,0.5)"></button>'
            f'<div role="dialog" aria-modal="true" aria-label="More" onKeyDown="{h("menuKey")}" style="position: absolute; left: 0; right: 0; bottom: 0; z-index: 21; display: flex; flex-direction: column; padding: 8px 16px 16px; border-radius: 16px 16px 0 0; background: var(--card); box-shadow: 0 -8px 32px rgba(0,0,0,0.2)">'
            f'<span aria-hidden="true" style="align-self: center; width: 40px; height: 4px; margin-bottom: 8px; border-radius: 2px; background: var(--chip)"></span><span style="margin: 0 4px 6px; font-size: 16px; font-weight: 600">More</span>{rows}'
            f'<button type="button" onClick="{h("closeMenu")}" style="margin-top: 8px; height: 44px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 15px; font-weight: 500">Close</button></div></sc-if>')

# ---------------------------------------------------------------- the whole viewer
def viewer(phone, board, ext=None):
    """[ext] adds to the viewer (E04's annotations): bar_panels, bar_tools, download (replaces Download), bar_out, phone_bar, more_rows, more_out, under_bar,
    notices, panels, top, page (a function of phone), float (over the pages). Without it, E03's viewer as drawn."""
    ext = ext or {}
    bar = bar_phone(ext) if phone else bar_desktop(ext)
    notice = lambda tone, icon, html: (f'<div role="status" style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 8px 12px; padding: 8px {"12px" if phone else "16px"}; border-bottom: 1px solid var(--{tone}-border); background: var(--{tone}-bg); color: var(--fg); font-size: 14px">'
                                       f'<span style="display: flex; align-items: flex-start; gap: 8px; flex: 1">{svg(I[icon], 16, f" style=\"flex-shrink: 0; margin-top: 2px; color: var(--{tone}-fg)\"")}<span>{html}</span></span>')
    newer = sec('S.newer', notice('info', 'booko', strong('A new version of your book is ready (revision 3).') + ' ' + t('What you are reading stays until you open it.', 13, 'var(--text-2)'))
                + f'<span>{btn("Open it", "openNewer", phone, "primary")}</span></div>')
    earlier = sec('S.earlier', notice('warn', 'history', strong(f'This is revision 1. Your current version is revision {h("curRev")}.') + sec('pl.notReadOnly', ' ' + t('Earlier versions cannot be printed or downloaded.', 13, 'var(--text-2)')))
                  + f'<span>{btn("Open it", "pickCurrent", phone)}</span></div>')
    panels = (sec('pn.bookmarks', sheet_or_side('Bookmarks', p_bookmarks(phone), phone, 'bv-bm')) + sec('pn.changes', sheet_or_side(h('cg.title'), p_changes(phone), phone, 'bv-ch'))
              + sec('pn.search', sheet_or_side('Search', p_search(phone), phone, 'bv-sr')) + sec('pn.info', sheet_or_side('About this copy', p_info(phone), phone, 'bv-in')) + ext.get('panels', ''))
    pages = (f'<div role="region" aria-label="Pages" tabIndex="0" style="flex: 1; min-width: 0; min-height: 0; overflow: auto; padding: {"12px" if phone else "24px"}; background: var(--muted); display: flex; flex-direction: column; gap: 14px">'
             f'<div style="text-align: center">{ext.get("top", new_line(board))}</div>{ext["page"](phone) if "page" in ext else page_mock(phone)}</div>')
    live = f'<p role="status" aria-live="polite" style="{SR}; margin: 0">{h("said")}</p>'
    inner = pages + panels if phone else panels + pages
    reading = f'<div style="position: relative; flex: 1; min-height: 0; display: flex">{inner}{ext.get("float", "")}{live}</div>'
    status = lambda inner, tone='fg': (f'<div role="status" style="flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 24px; text-align: center; background: var(--muted)">'
                                      f'<div style="display: flex; flex-direction: column; align-items: center; gap: 10px; max-width: 460px; font-size: 15px; color: var(--{tone})">{inner}</div></div>')
    spin = f'<span aria-hidden="true" style="width: 22px; height: 22px; border-radius: 50%; border: 3px solid var(--border); border-top-color: var(--fg)"></span>'
    opening = status(spin + '<span>Opening the board book…</span>')
    preparing = status(svg(I['clock'], 22, ' style="color: var(--muted-fg)"') + strong('Your book is being prepared.', 15) + t('It opens by itself when it is ready, and we will tell you.', 14, 'var(--text-2)'))
    idle = status(svg(I['timer'], 22, ' style="color: var(--muted-fg)"') + strong(h('idleLine'), 15) + t('It was cleared from the screen so that nobody can read it while you are away.', 14, 'var(--text-2)')
                  + btn('Open it again', 'openAgain', phone, 'primary'))
    gone = status(svg(I['lock'], 22, ' style="color: var(--muted-fg)"') + strong('This book is no longer available to you. An item in it may have changed.', 15)
                  + t('If a new copy is made for you, we will tell you when it is ready.', 14, 'var(--text-2)') + btn('Back to the meeting', 'noop', phone, 'outline'))
    signed = status(f'<section aria-labelledby="bv-so" style="{CARD}; padding: 20px; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; text-align: left; max-width: 420px">'
                    f'<h2 id="bv-so" style="margin: 0; font-size: 18px; font-weight: 600">You were signed out</h2>{t("Your session ended. Sign in again to carry on; you come back to this page.", 14, "var(--text-2)")}'
                    f'{btn("Sign in again", "noop", phone, "primary")}</section>')
    body = (sec('S.reading', reading) + sec('S.opening', opening) + sec('S.preparing', preparing) + sec('S.idleClosed', idle) + sec('S.notAvailable', gone) + sec('S.signedOut', signed))
    more = more_sheet(ext) if phone else ''
    return (f'<div role="dialog" aria-modal="true" aria-labelledby="bv-title" style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 30; display: flex; flex-direction: column; background: var(--bg)">'
            f'{bar}{ext.get("under_bar", "")}{newer}{earlier}{ext.get("notices", "")}{body}{more}</div>')

# ---------------------------------------------------------------- dialogs (B4)
def d_print(phone):
    r = lambda i, label, extra='': (f'<label style="display: flex; align-items: flex-start; gap: 10px; font-size: 14px; {"min-height: 44px; " if phone else ""}cursor: pointer"><input type="radio" name="pr-range"{" checked" if i == 0 else ""} style="margin: 3px 0 0; width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--primary)">'
                                    f'<span style="display: flex; flex-direction: column; gap: 4px; min-width: 0">{label}{extra}</span></label>')
    rng = f'<span style="display: flex; align-items: center; gap: 8px; font-size: 14px">{num(12, phone, "From page", "80px")}<span>to</span>{num(30, phone, "To page", "80px")}</span>'
    rows = (r(0, f'<span>This item</span>{muted("Item 5 · Credit line renewal for Meghna Agro: pages 12–30 (19 pages)", 12)}')
            + r(1, '<span>Pages</span>', rng + f'<sc-if value="{h("fe.print_from")}" hint-placeholder-val="{h("false")}"><span style="font-size: 12px; color: var(--danger-fg)">Give pages from 1 to 50, at most 300 at a time.</span></sc-if>')
            + r(2, f'<span>The whole book</span>{muted("50 pages", 12)}'))
    return '\n'.join([f'<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 10px"><legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500">What to print</legend>{rows}</fieldset>',
                      callout(strong('Your name is printed on every page. Printing is recorded.') + t('The record keeps which pages you printed and when, not the paper itself.', 13, 'var(--text-2)'), 'muted', 'printer'),
                      muted('At most 300 pages at a time. The pages are prepared here, then your browser’s print dialog opens.', 12)])
def d_printing(phone):
    return fcol(fcol(frow(strong('Preparing 12 of 19 pages'), muted('Item 5', 13), between=True),
                     '<div role="progressbar" aria-label="Pages prepared" aria-valuemin="0" aria-valuemax="19" aria-valuenow="12" style="height: 6px; border-radius: 3px; background: var(--muted); overflow: hidden"><div style="width: 63%; height: 100%; background: var(--primary); border-radius: 3px"></div></div>', gap=6),
                muted('Then your browser’s print dialog opens. When it closes, the prepared pages are removed from this page.', 13), gap=10)
def d_not_allowed(phone):
    return t('Your name is on every page of your copy, and opening it is recorded.', 14, 'var(--text-2)')
VIEWER_DIALOGS = {
    'print': dict(title='Print from your book', lead='', body=d_print, ok='Print', wide=True, req=['from'], refuse='You have printed from this book 20 times in the last hour. Try again later.', toast=''),
    'printing': dict(title='Preparing to print', lead='', body=d_printing, ok='Cancel', solo=True),
    'notAllowed': dict(title='This book cannot be printed', lead=f'Printing is turned off for the {COMMITTEE}.', body=d_not_allowed, ok='Close', solo=True),
}
VIEWER_JS = r"""
    const OUT = { 1: """ + json.dumps(OUTLINE1, ensure_ascii=False) + r""", 2: """ + json.dumps(OUTLINE2, ensure_ascii=False) + r""" };
    const CHANGES = { 2: """ + json.dumps(CHANGES2, ensure_ascii=False) + r""", 3: """ + json.dumps(CHANGES3, ensure_ascii=False) + r""" };
    const HITS = """ + json.dumps(HITS, ensure_ascii=False) + r""", MANY = """ + json.dumps(MANY, ensure_ascii=False) + r""";
    const sk = st.state || this.props.state || 'ready'; const S = {};
    ['opening', 'preparing', 'ready', 'newer', 'earlier', 'idleClosed', 'notAvailable', 'signedOut'].forEach((k) => { S[k] = k === sk; });
    S.reading = S.ready || S.newer || S.earlier;
    const earlier = S.earlier; const curRev = st.rev || 2; const rev = earlier ? 1 : curRev;
    const pages = earlier ? 28 : (curRev === 3 ? 52 : 50);
    const pk = this.props.policy || 'print'; const pol = { readOnly: pk === 'readOnly', print: pk === 'print', download: pk === 'download' };
    const can = { print: S.reading && !earlier && !pol.readOnly, download: S.reading && !earlier && pol.download };
    const PANELS = ['bookmarks', 'changes', 'search', 'info'];
    const pnk = st.panel !== undefined ? st.panel : (this.props.panel || 'none');
    const pn = {}; PANELS.forEach((k) => { pn[k] = S.reading && pnk === k; pn[k + 'Aria'] = pn[k] ? 'true' : 'false'; pn[k + 'Bg'] = pn[k] ? 'var(--active)' : 'transparent'; });
    const tg = {}; PANELS.forEach((k) => { tg[k] = () => this.setState({ panel: pnk === k ? 'none' : k, menu: '' }); });
    const at = st.at || (earlier ? 12 : 14);
    // search: the copy's own text; revision 1 has no item on Meghna Agro, so it finds nothing there
    const sq0 = this.props.searchState || 'results'; const sq = earlier ? 'none' : sq0;
    const q = sq0 === 'many' ? 'BDT' : (sq0 === 'none' ? 'Padma Textiles' : 'Meghna Agro');
    const src = sq === 'results' ? HITS : (sq === 'many' ? MANY : []);
    const chosen = st.hit;
    const hitStyle = (on) => on ? 'background: var(--active)' : '';
    const hits = src.map(([page, before, match, after], i) => ({ page: page, before: before, match: match, after: after, cur: chosen === i ? 'true' : 'false', style: hitStyle(chosen === i),
      pick: () => this.setState({ hit: i, at: page, menu: '' }) }));
    const srLine = sq === 'results' ? '12 results' : (sq === 'many' ? 'Showing the first 100 results' : 'No results for “' + q + '”');
    const sr = { q: q, line: srLine, has: src.length > 0, none: sq === 'none', many: sq === 'many', hits: hits };
    const MARK = 'background: #fde68a; color: inherit';
    const mk = { a: pn.search && sq === 'results' ? MARK : 'background: transparent; color: inherit', b: pn.search && sq === 'many' ? MARK : 'background: transparent; color: inherit' };
    // bookmarks: the copy's outline (PDF.js), each entry moving the pages to its first page
    const out = OUT[earlier ? 1 : 2];
    const curEntry = earlier ? '5  Restructuring: Jamuna Steel Mills' : 'Credit memo CR/2026/0142';
    const bms = out.map(([lvl, label, first, note]) => { const cur = label === curEntry;
      return { label: label, right: first ? (note && note !== 'New' ? note + ' · ' + first : (note === 'New' ? 'New · ' + first : String(first))) : note,
        cur: cur ? 'true' : 'false', pick: () => this.setState({ at: first || 2, menu: '' }),
        style: 'display: flex; align-items: baseline; gap: 8px; width: 100%; min-height: ' + (PHONE ? '44px' : '30px') + '; padding: 5px 8px 5px ' + (8 + 14 * lvl) + 'px; box-sizing: border-box; border: 0; border-radius: 6px; text-align: left; cursor: pointer; color: var(--fg); font-size: ' + (lvl === 0 ? '13px; font-weight: 600' : '14px; font-weight: ' + (lvl === 1 ? '500' : '400')) + '; background: ' + (cur ? 'var(--active)' : 'transparent') }; });
    const lines = earlier ? [] : (CHANGES[curRev] || []);
    const cg = { title: 'What changed in revision ' + rev, since: 'Since your previous version, revision ' + (rev - 1) + '.', some: lines.length > 0, first: lines.length === 0,
      lines: lines.map(([label, page]) => ({ label: label, page: 'Page ' + page, pick: () => this.setState({ at: page, menu: '' }) })) };
    const cp = earlier ? { version: 'Revision 1 (earlier)', issued: '11 Nov 2026, 15:05', issuedShort: '11 Nov 2026', code: '""" + CODE1 + r"""' }
      : { version: 'Revision ' + curRev + ' (current)', issued: curRev === 3 ? '18 Nov 2026, 08:10' : '17 Nov 2026, 16:20', issuedShort: curRev === 3 ? '18 Nov 2026' : '17 Nov 2026', code: curRev === 3 ? 'P3TX9CQ6' : '""" + CODE2 + r"""' };
    const LINE = """ + json.dumps(POLICY_LINE, ensure_ascii=False) + r""";
    const idle = 15;
    const pl = { line: earlier ? 'Your name is on every page. Earlier versions can be read here only.' : LINE[pk], idle: 'The book closes after ' + idle + ' minutes without use.', earlierLine: !earlier && !pol.readOnly, notReadOnly: !pol.readOnly };
    const pg = { memo: !earlier, holder: earlier, tag: !earlier && at >= 12 && at <= 33 };
""" + menus_js(['versions', 'more']) + dialogs_js(VIEWER_DIALOGS) + r"""    sb.print = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: 'printing', err: 'none' }); };
    const vals = Object.assign(base, { S: S, pn: pn, tg: tg, can: can, pl: pl, cp: cp, cg: cg, sr: sr, mk: mk, pg: pg, bms: bms, rev: rev, pages: pages, at: at,
      curRev: curRev, curIssued: cp.issuedShort && !earlier ? cp.issuedShort : '17 Nov 2026',
      title: 'Board book · MCC 12/2026 · revision ' + rev, verLabel: earlier ? 'Revision 1 · earlier' : 'Revision ' + curRev + ' · current',
      vr: { cur: !earlier, old: earlier }, pageName: 'Page ' + at + ' of ' + pages,
      said: S.reading ? (pn.search ? srLine + '. ' : '') + 'Page ' + at + ' of ' + pages : '', idleLine: 'The book was closed after ' + idle + ' minutes without use.',
      closePanel: () => this.setState({ panel: 'none' }),
      pickCurrent: () => this.setState({ state: 'ready', menu: '', at: 14, hit: undefined }), pickEarlier: () => this.setState({ state: 'earlier', menu: '', at: 12, hit: undefined }),
      openNewer: () => this.setState({ state: 'ready', rev: 3, at: 1, hit: undefined }), openAgain: () => this.setState({ state: 'ready' }),
      download: () => this.setState({ menu: '', toast: 'Downloading board-book-revision-' + curRev + '.pdf. The download is recorded.' }),
      mo: mo, mt: mt, dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => this.setState({ menu: '' }), ro: false });
"""
def viewer_props(phone, state='ready', panel='none', dialog='none', search='results', policy='print'):
    if phone and panel != 'search': panel = 'none'  # the app opens Bookmarks beside the pages on desktop only
    dp = dlg_props(VIEWER_DIALOGS).replace('"default":"none"},"error"', f'"default":"{dialog}"}},"error"', 1)
    return ('"state":{"editor":"enum","options":["opening","preparing","ready","newer","earlier","idleClosed","notAvailable","signedOut"],"default":"' + state + '"},'
            '"panel":{"editor":"enum","options":["none","bookmarks","changes","search","info"],"default":"' + panel + '"},'
            '"policy":{"editor":"enum","options":["readOnly","print","download"],"default":"' + policy + '"},'
            '"searchState":{"editor":"enum","options":["results","many","none"],"default":"' + search + '"},' + dp)

# ================================================================ B1: "Your board book" on the meeting page
def b1_card(phone):
    sub_ready = f'<p style="margin: 0; font-size: 14px; color: var(--muted-fg)">Revision 2 · 50 pages · issued 17 Nov 2026</p>'
    head = lambda sub: f'<div style="display: flex; flex-direction: column; gap: 2px; min-width: 0">{h2("Your board book")}{sub}</div>'
    changed = sec('b.changed', fcol(t('Changed since your previous version: items 5, 5.1 and 6.', 14), f'<a href="BookViewer{P(phone)}.dc.html" style="font-size: 13px; color: var(--fg)">See what changed</a>', gap=2))
    open_ = f'<div style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "flex-wrap: wrap"}; gap: 8px">{btn("Open the book", None, phone, "primary", "booko", href="BookViewer" + P(phone) + ".dc.html")}</div>'
    earlier = details('Earlier versions (1)', f'<ul style="list-style: none; margin: 0; padding: 0"><li style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; font-size: 14px"><span>Revision 1 · issued 11 Nov 2026</span>'
                      f'<a href="BookStates{P(phone)}.dc.html" style="display: inline-flex; align-items: center; {"min-height: 44px; " if phone else ""}font-size: 13px; color: var(--fg)">Open revision 1</a></li></ul>'
                      + muted('Earlier versions can be read and searched, not printed or downloaded.', 12))
    policy = f'<p style="margin: 0; display: flex; gap: 6px; font-size: 13px; color: var(--text-2)">{svg(I["user"], 14, " style=\"flex-shrink: 0; margin-top: 2px\"")}<span>{h("pl.line")}</span></p>'
    ready = head(sub_ready) + changed + open_ + policy + earlier
    preparing = head(f'<p style="margin: 0; font-size: 14px; color: var(--muted-fg)">Your book is being prepared. We will tell you when it is ready.</p>')
    card = f'<section aria-label="Your board book" style="{CARD}; padding: 16px; display: flex; flex-direction: column; gap: 12px; min-width: 0">' + sec('b.readyish', ready) + sec('b.preparing', preparing) + '</section>'
    none = (f'<div style="padding: 10px 12px; border: 1px dashed var(--border); border-radius: 8px; font-size: 13px; color: var(--muted-fg)">Board note: no card. The agenda is not published yet, or this person is not among the book’s readers (<code style="{MONO}">mine</code> says NONE).</div>')
    return sec('b.card', card) + sec('b.none', none)
def b1_officer(phone):
    lines = fcol(t('3 versions for 9 people', 14, 'var(--text-2)'), t('9 copies made, each marked with its reader’s name', 14, 'var(--text-2)'), gap=2)
    chg = details('What changed in revision 2', fcol(t('New version for 9 people · 0 unchanged', 14), t('9 people: 2 items changed', 14, 'var(--text-2)'), gap=4))
    btns = f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Open the book", None, phone, "outline", "booko", href="BookViewer" + P(phone) + ".dc.html")}{btn("See someone’s book", "noop", phone, "outline", "users")}</div>'
    head = frow(f'<div style="display: flex; flex-direction: column; gap: 2px">{h2("Board book")}<p style="margin: 0; font-size: 14px; color: var(--muted-fg)">Revision 2 · 50 pages</p></div>', pill('Yours', 'neutral'), between=True, align='flex-start')
    return f'<section aria-label="Board book" style="{CARD}; padding: 16px; display: flex; flex-direction: column; gap: 12px; min-width: 0">{head}{lines}{chg}{btns}</section>' + as_built()
def b1_page(phone):
    head = meeting_header(phone, pill('Scheduled', 'ok'))
    notice = sec('v.member', sec('b.readyish', callout(t('The notice “' + NOTICE + '” opens this page with the book already open (<code style="' + MONO + '">?copy=mine</code>); Back to the meeting comes here.', 13, 'var(--text-2)'), 'muted', 'bell')))
    agenda = callout(t('The agenda follows here unchanged (as on the Meeting board): its items, papers and declarations.'), 'muted', 'list')
    main = fcol(sec('v.member', b1_card(phone)) + sec('v.secretary', b1_officer(phone)), frow(h2('Agenda', '; font-size: 18px'), muted('Revision 2 · 9 items', 13), between=True), agenda, gap=16, extra='; flex: 999 1 520px; max-width: 780px')
    aside = '' if phone else f'<aside aria-label="About this meeting" style="flex: 1 1 300px; max-width: 360px; display: flex; flex-direction: column; gap: 16px">{callout(t("Declarations, From this meeting and About this meeting stay here, as on the Meeting board."), "muted", "info")}</aside>'
    return fcol(head, new_line('B1'), notice, f'<div style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 24px">{main}{aside}</div>', gap=16)
B1_JS = r"""
    const vk = this.props.viewer || 'member'; const v = { member: vk === 'member', secretary: vk === 'secretary' };
    const bk = this.props.book || 'changed'; const b = { none: bk === 'none', preparing: bk === 'preparing', ready: bk === 'ready', changed: bk === 'changed' };
    b.readyish = b.ready || b.changed; b.card = !b.none;
    const LINE = """ + json.dumps(POLICY_LINE, ensure_ascii=False) + r""";
    const vals = Object.assign(base, { v: v, b: b, pl: { line: LINE[this.props.policy || 'print'] }, noop: () => {}, ro: false });
"""
B1_PROPS = ('"viewer":{"editor":"enum","options":["member","secretary"],"default":"member"},"book":{"editor":"enum","options":["none","preparing","ready","changed"],"default":"changed"},'
            '"policy":{"editor":"enum","options":["readOnly","print","download"],"default":"print"},')

# ================================================================ B6: the committee type's Board book section (Meetings tab)
V5 = lambda new, old: sec('c.v5', new) + sec('c.old', old)
MEMBERS = [('Read only', 'They read their copy in memo. There is no Print or Download, and the browser’s own print shows a notice instead of the pages.'),
           ('Print', 'They may also print pages of their current copy, at most 300 at a time. Each print is recorded.'),
           ('Print and download', 'They may also download their current copy as a PDF. Each download is recorded; once the file is on their device, memo cannot see or limit what happens to it.')]
def members_radios(phone, chosen, name):
    return ''.join(f'<label style="display: flex; align-items: flex-start; gap: 10px; font-size: 14px; {"min-height: 44px; " if phone else ""}cursor: pointer"><input type="radio" name="{name}"{" checked" if i == chosen else ""} style="margin: 3px 0 0; width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--primary)">'
                   f'<span style="display: flex; flex-direction: column; gap: 2px"><span>{label}{" <span style=\"color: var(--muted-fg)\">(the usual)</span>" if i == 1 else ""}</span><span style="font-size: 12px; color: var(--muted-fg)">{hint}</span></span></label>' for i, (label, hint) in enumerate(MEMBERS))
def t_meetings(phone):
    rr = rule_row_phone if phone else rule_row
    before = callout(t('Calendar invitations, Replies and Decisions without a quorum: as on the committee type board.'), 'muted', 'info')
    idle = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px"><span style="font-size: 14px">Close the book after</span>{V5(num(10, phone, "Minutes without use", "72px"), num(15, phone, "Minutes without use", "72px"))}<span style="font-size: 14px">minutes without use</span></div>'
            + sec('problems', '<span style="font-size: 12px; color: var(--danger-fg)">Between 5 and 60 minutes.</span>'))
    book = vsection('Board book', 'Each member reads their own copy of the book, with their name on every page.',
        rr('What members may do with their copy', V5(members_radios(phone, 0, 'bk5'), members_radios(phone, 1, 'bk4')))
        + rr('Unattended screens', idle, 'From 5 to 60. The organisation’s “Sign out after inactivity” still applies: whichever is shorter closes the book first.')
        + echo(V5('Members may read their copy in memo only. The book closes after 10 minutes without use.', 'Members may read their copy and print pages of it; each print is recorded. The book closes after 15 minutes without use.'),
               'A member opens the book at 14:00 and leaves the desk at 14:05: ' + V5('the book closes at 14:15.', 'the book closes at 14:20.'))
        + callout(strong('What these settings do, and do not do') + '<ul style="margin: 0; padding-inline-start: 18px; font-size: 13px; line-height: 20px; color: var(--text-2)">'
                  '<li>Every page of every copy carries the reader’s name and a copy code, on screen and on paper, so a leaked page leads back to its copy.</li>'
                  '<li>Opening, printing and downloading are recorded with the reader’s name.</li>'
                  '<li>Read only removes Print and Download and blanks the browser’s print. It cannot stop screenshots, photos of the screen or copying by hand.</li>'
                  '<li>Earlier versions, and an officer’s look at someone else’s book, are always read only.</li></ul>', 'muted', 'shield')
        + muted('A meeting keeps the version of the type that was published when it was created: a change applies from the next meeting created.', 12), first=False)
    return f'<div style="display: flex; flex-direction: column; gap: 18px; max-width: 900px; {h("fsStyle")}">{before}{book}</div>'
CHANGES_B6 = [('Board book: what members may do with their copy', 'Print', 'Read only'), ('Board book: close the book after', '15 minutes without use', '10 minutes without use')]
def t_changes(phone):
    arrow = f'<span aria-hidden="true" style="color: var(--muted-fg)"> → </span><span style="{SR}">changes to</span>'
    li = ''.join(f'<li style="padding: 10px 14px;{" border-top: 1px solid var(--hover);" if i else ""} font-size: 14px; line-height: 1.5"><strong style="font-weight: 600">{w}:</strong> <span style="color: var(--muted-fg)">{b}</span>{arrow}{a}</li>' for i, (w, b, a) in enumerate(CHANGES_B6))
    return fcol(sec('c.v5', h3('What changes') + muted('What version 5 changes compared with the published version 4.', 13) + f'<ul aria-label="Changes" style="list-style: none; margin: 0; padding: 0; {CARD}">{li}</ul>'
                    + muted('A version without a Board book section reads as Print and 15 minutes.', 12)),
                sec('c.old', '<p style="margin: 0; font-size: 14px">No changes.</p>'), gap=10, extra='; max-width: 900px')
VSTATES = {'draft': ('Version 5 · Draft', 'Draft', 'neutral', 'Started by Arif Rahman, 21 Dec 2026'), 'review': ('Version 5 · In review', 'In review', 'warn', 'Submitted by Arif Rahman, 21 Dec 2026, 15:10'),
           'published': ('Version 4 · Published', 'Published', 'ok', 'Published 9 Nov 2026 by Nusrat Jahan')}
def b6_page(phone):
    head = title_block('Management committee <span style="font-weight: 400; color: var(--muted-fg)">MGMT</span>', '', phone, sec('v.manager', sec('s.published', btn('New draft', 'noop', phone))), pill('Active', 'ok'), back=('Back to Committee types', 'CommitteeTypes' + P(phone) + '.dc.html'))
    picker_ = ''.join(sec('s.' + k, f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px"><span style="{"width: 100%" if phone else "width: 230px"}">{pselect([l, "Version 4 · Published", "Version 3 · Retired"] if k != "published" else [l, "Version 3 · Retired"], phone, 0, "230px", "Version")}</span>'
                      f'{pill(b, tone)}{muted(line_, 13)}</div>') for k, (l, b, tone, line_) in VSTATES.items())
    lines = sec('c.readOnly', callout(t('Only a draft can be changed. Start a new draft to change this type.'), 'muted', 'lock'))
    tabs = tab_strip('Parts of the committee type', phone)
    others = sec('t.other', callout(t('This tab is as on the committee type board.'), 'muted', 'info'))
    body = sec('t.meetings', t_meetings(phone)) + sec('t.changes', t_changes(phone)) + others
    problems = sec('problems', '<div role="alert" style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--danger-border); border-radius: 8px; background: var(--danger-bg); color: var(--danger-fg); font-size: 13px"><strong style="font-weight: 600">Fix these before saving:</strong>'
                   '<ul style="margin: 0; padding-left: 18px"><li>Board book, close the book after: between 5 and 60 minutes.</li></ul></div>')
    bar_ = (f'<div style="position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; padding: 12px {"0" if phone else "16px"}; border-top: 1px solid var(--border); background: var(--bg)">'
            + sec('c.editable', sec('unsaved', muted('Unsaved changes. Save before submitting.', 13)) + btn('Save', 'saved', phone) + btn('Submit for review', 'op.submit', phone, 'primary'))
            + sec('c.reviewer', f'<span style="flex: 1; min-width: 220px">{area("", phone, rows=1, ph="Remark (required to send it back)")}</span>' + btn('Send back', 'noop', phone) + btn('Approve and publish', 'op.stepUp', phone, 'primary'))
            + '</div>')
    return fcol(head, new_line('B6'), picker_, lines, problems, tabs, body, bar_, gap=14)
B6_DIALOGS = {'submit': dict(title='Submit version 5 for review?', lead='A second administrator reviews it. Once it is published, it applies to meetings created from then on.', body=lambda phone: '', ok='Submit for review', refuse='Save your changes first.', toast='Submitted for review.'),
              'stepUp': dict(STEP_UP, refuse='Someone other than the submitter has to review it.', toast='Version 5 is published.')}
B6_JS = r"""
    const viewer = this.props.viewer || 'manager'; const v = { manager: viewer === 'manager', approver: viewer === 'approver' };
    const vk = this.props.version || 'draft'; const s = {}; ['draft', 'review', 'published'].forEach((k) => { s[k] = k === vk; });
    const editable = s.draft && v.manager, reviewer = s.review && v.approver;
    const c = { editable: editable, reviewer: reviewer, readOnly: !editable && !reviewer, v5: s.draft || s.review, old: s.published };
    const TABDEFS = [['policy', 'Policy'], ['quorum', 'Quorum'], ['outcomes', 'Outcomes'], ['voting', 'Voting'], ['terms', 'Terms'], ['agenda', 'Agenda'], ['meetings', 'Meetings'], ['minutes', 'Minutes'], ['actions', 'Actions'], ['changes', c.v5 ? 'Changes (2)' : 'Changes']];
    const tp = this.props.tab && this.props.tab !== 'auto' ? this.props.tab : ''; const tab = st.tab || tp || (reviewer ? 'changes' : 'meetings');
    const t = { meetings: tab === 'meetings', changes: tab === 'changes' }; t.other = !t.meetings && !t.changes;
    const unsaved = editable && (st.unsaved !== undefined ? st.unsaved : !!this.props.unsaved);
""" + dialogs_js(B6_DIALOGS) + r"""    const vals = Object.assign(base, { v: v, s: s, c: c, t: t, tabs: mkTabs(TABDEFS, tab, 'tab'), unsaved: unsaved, problems: editable && !!this.props.problems,
      saved: () => this.setState({ unsaved: false, toast: 'Saved.' }), fsStyle: editable ? '' : 'pointer-events: none; opacity: 0.75', ro: !editable,
      dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => {} });
"""
B6_PROPS = ('"viewer":{"editor":"enum","options":["manager","approver"],"default":"manager"},"version":{"editor":"enum","options":["draft","review","published"],"default":"draft"},'
            '"tab":{"editor":"enum","options":["auto","meetings","changes"],"default":"auto"},"unsaved":{"editor":"boolean","default":false},"problems":{"editor":"boolean","default":false},' + dlg_props(B6_DIALOGS))

# ================================================================ build
VIEWERS = [  # board, canvas title, board on the canvas (B-number), defaults
    ('BookViewer', 'Board book: the viewer, versions, bookmarks, what changed (B2)', 'B2', dict(panel='bookmarks')),
    ('BookSearch', 'Board book: search in the viewer (B3)', 'B3', dict(panel='search')),
    ('BookPrint', 'Board book: print and download (B4)', 'B4', dict(dialog='print')),
    ('BookStates', 'Board book: the viewer’s states (B5)', 'B5', dict(state='newer', panel='changes')),
]
BOARDS = [('BookCard', 'Board book: your board book on the meeting page (B1)', 900, 'bkCardTitle')] + [(n, ti, 900, 'bk' + n[4:] + 'Title') for n, ti, _, _ in VIEWERS] + [('BookPolicy', 'Board book: the committee type’s Board book section (B6)', 1200, 'bkPolicyTitle')]
NOTE = (
    'Board book (Phase 5 E03), the secure book viewer: what is designed here, for the owner’s review before E03 T5 and T6 are built\n\n'
    '• B1 BookCard: “Your board book” above the agenda for members (revision, pages, issued; what changed; Open the book; earlier versions; the policy line), and the officers’ panel as built. Tweaks: `viewer` (member, secretary), `book` (none, preparing, ready, changed), `policy`.\n'
    '• B2 BookViewer: the viewer on the member’s own copy: Back to the meeting, “Board book · MCC 12/2026 · revision 2”, the versions menu, Bookmarks, What changed, Search, page n of m, zoom, Print and Download by policy, About this copy. Phones: one sheet per panel, the rest in ⋯. Tweaks: `state`, `panel` (none, bookmarks, changes, search, info), `policy` (readOnly, print, download), `searchState`, `dialog`, `error`.\n'
    '• B3 BookSearch: the same viewer with Search open: “12 results”, “Showing the first 100 results”, “No results for …”; choosing one moves to its page and marks the words.\n'
    '• B4 BookPrint: Print (this item, pages from–to, the whole book; at most 300 pages; “Your name is printed on every page. Printing is recorded.”), the progress with Cancel, and “This book cannot be printed” (Ctrl+P when printing is off). Download by policy.\n'
    '• B5 BookStates: opening, being prepared, a newer version (never swapped under the reader), an earlier version, closed after 15 minutes without use, no longer available, signed out.\n'
    '• B6 BookPolicy: the committee type’s Meetings tab gains a Board book section (Read only, Print, Print and download; close the book after n minutes) and its Changes lines. Tweaks: `viewer`, `version`, `tab`, `unsaved`, `problems`.\n'
    '• Print and download are deterrence and a record, not prevention: the name on every page, the copy code and the audit. Questions for the owner are in NOTES.md, “Book viewer (Phase 5 E03)”.')

if __name__ == '__main__':
    for phone in (False, True):
        sfx = P(phone)
        page(f'BookCard{sfx}.dc.html', 'MCC 12/2026 · Your board book', 'Meetings', f'MyMeetings{sfx}.dc.html', phone, b1_page(phone), '', B1_PROPS, B1_JS, 900)
        for name, _title, board, defaults in VIEWERS:
            page(f'{name}{sfx}.dc.html', 'Board book · MCC 12/2026', 'Meetings', f'MyMeetings{sfx}.dc.html', phone, viewer(phone, board), all_dialogs(VIEWER_DIALOGS, phone), viewer_props(phone, **defaults), VIEWER_JS, 900)
        admin_page(f'BookPolicy{sfx}.dc.html', 'Management committee · Board book', 'Committee types', f'CommitteeTypes{sfx}.dc.html', phone, b6_page(phone), all_dialogs(B6_DIALOGS, phone), B6_PROPS, B6_JS, 1200)

    c = proj / 'canvas.json'; d = json.loads(c.read_text())
    mine = tuple(b for b, *_ in BOARDS)
    for k in [k for k in d['boards'] if k.startswith(mine)]: del d['boards'][k]  # placed afresh below
    d['order'] = [k for k in d['order'] if not k.startswith(mine)]
    for *_, key in BOARDS: d['notes'].pop(key, None)
    last = max(v['y'] + v.get('h', 900) for k, v in d['boards'].items() if v.get('page') == 'committees' and not k.startswith(mine + ('BookNote',)))
    y0 = last + 360  # rows are 360 apart; a row's title note sits 260 above its boards
    y = canvas_rows(d, 'committees', BOARDS, y0)
    d['notes'].setdefault('bookViewerNote', {'page': 'committees', 'x': 2030, 'y': y0, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
    d['notes']['bookViewerNote']['y'] = y0
    d['notes']['bookViewerNote']['text'] = NOTE
    if 'noteOrder' in d and 'bookViewerNote' not in d['noteOrder']: d['noteOrder'].append('bookViewerNote')
    c.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
    print('ok', y0, y)
