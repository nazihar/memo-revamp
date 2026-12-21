"""Director mode (Phase 5 E08): boards D1–D7 of docs/plan/phase-5-board-governance/epic-08-director-mode/design.md §6.

On the Committees canvas page, under the annotation boards; desktop and phone, light and dark (the `theme` tweak every
board has). Director mode is the same app at a larger scale (ADR-0082): the root grows to 18 px from 640 px wide and the
kit's touch sizes apply inside it, so every control is at least 49.5 px and the room's text 18–19 px; below 640 px the
16 px root and the phone sizes stay. The boards draw that scale as the app will make it: the desktop boards use the kit's
touch sizes (44 px controls, a step larger text; `touch()`) and scale the whole frame by 1.125 (CSS `zoom`, standing for
the 18 px root). The phone boards are the phone sizes as they are.

  Director             D1–D6   the frame (five places in a top bar; Notifications, Use the full app and Sign out always
                               visible; a bottom bar of five places on phones), the intro card, Home, Board books, Votes
                               and signatures, My actions, My account and Notifications
  DirectorBand         D1      a full-app page in director mode: the band "This page is part of the full app." with Back
                               to director mode, over the chair's agenda builder (Open in the full app, log Q3)
  DirectorMeeting      D7      the meeting page at director scale: E03 B1's book card, E05 B3's vote card, B7's
                               declarations, E07 B8's presenter strip, Now badge and follow chip, and the chair's cards
  DirectorBook         D7      the book viewer at director scale (E03 B2–B5 with E04's tools) and the book following the
                               meeting (design §7): following, paused ("Now: item 6 · Go to it"), not in your book
  DirectorCirculation  D7      E05's circulation page (B4) at director scale
  DirectorMinutes      D7      the minutes page with E06's Signatures card, the sign dialog and the step-up
  DirectorAction       D7      an action (the owner's update) at director scale

tasks.md T1 asks for a `mode` tweak (full, director) on the existing Meeting, BookViewer, VoteMember, Circulation, Minutes
and Action boards. The boards lane leaves existing boards unchanged, so the D7 pages are boards of their own that draw the
same pieces (imported from tools/voting.py, book_viewer.py, annotations.py, and agenda.py and outcomes.py read up to their
build step) in the director frame. The sample is the boards' own (MCC 12/2026, its book, MCC C3/2026). The member in
director mode is Selina Haque, an independent director on the Management Credit Committee and the Board Risk Committee,
who takes Farhana Rahman's place in the pieces; the chair is Abdul Kader, as on the other boards. Words the app already
has are reused (web/src/i18n/messages/en.json: home.*, meetingReplies.*, meetings.*, actions.*, security.*, theme.*,
signatures.*, notifications.*, account.*, state.error.*); the rest is new and each board says so. No hidden gestures:
every action is a labelled button or link. Run from docs/design/web-ui after the other generators; rewrites only its own
boards and canvas entries; safe to rerun.
"""
import json, re
from cm_kit import *
from mt_data import *
from voting import (h2, h3, pill, callout, t, strong, frow, fcol, panel, ok_line, scard, asked, tone_box, meeting_header, STEP_UP,
                    b3_item, B3_JS, B3_DIALOGS, B7_DIALOGS, presenter_strip, follow_chip, live_status, rcheck_follow,
                    circ_page, CIRC_JS, CIRC_DIALOGS, CIRC_PROPS)
from book_viewer import b1_card, POLICY_LINE, ibtn
import annotations as AN

P = PH_SUFFIX
I.update({
    'home': '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>',
    'booko': '<path d="M12 7v14"></path><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"></path>',
    'vote': '<path d="m9 12 2 2 4-4"></path><path d="M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5V7Z"></path><path d="M22 19H2"></path>',
    'sign': '<path d="M12 20h9"></path><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"></path>',
    'todo': '<rect x="3" y="5" width="6" height="6" rx="1"></rect><path d="m3 17 2 2 4-4"></path><path d="M13 6h8"></path><path d="M13 12h8"></path><path d="M13 18h8"></path>',
    'user': '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle>',
    'bell': '<path d="M10.268 21a2 2 0 0 0 3.464 0"></path><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"></path>',
    'logout': '<path d="m16 17 5-5-5-5"></path><path d="M21 12H9"></path><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>',
    'full': '<rect width="18" height="18" x="3" y="3" rx="2"></rect><path d="M9 3v18"></path>',
    'calendar': '<path d="M8 2v4"></path><path d="M16 2v4"></path><rect width="18" height="18" x="3" y="4" rx="2"></rect><path d="M3 10h18"></path>',
})
def new_line(board, what=''):
    return muted(f'New, not in the app yet (Phase 5 E08, board {board}){what}. Words the app already has are kept.', 12)
ME = {'member': ('Selina Haque', 'Selina', 'shaque@[domain]'), 'chair': ('Abdul Kader', 'Abdul', 'akader@[domain]')}
PERSONA = [('Farhana Rahman', 'Selina Haque'), ('Farhana', 'Selina')]  # the member in the reused pieces
def persona(s):
    for a, b in PERSONA: s = s.replace(a, b)
    return s
PLACES = [('home', 'Home', 'home'), ('books', 'Board books', 'booko'), ('votes', 'Votes and signatures', 'vote'), ('actions', 'My actions', 'todo'), ('account', 'My account', 'user')]
INTRO = 'This is the simpler view for board members. You can switch to the full app at any time from My account.'
ZOOM = 1.125  # the 18 px root over the 16 px one

# ================================================================ the director scale on desktop boards
FS = {11: 13, 12: 14, 13: 15, 14: 16, 15: 17, 16: 18, 18: 20, 20: 22}
HT = {28: 44, 30: 44, 32: 44, 34: 44, 36: 44, 40: 48}
LH = {18: 22, 19: 22, 20: 24, 21: 24, 22: 26}
def touch(s):
    """The kit's touch sizes, as `touch:` gives them inside [data-mode="director"]: 44 px controls, text a step larger."""
    s = re.sub(r'font-size: (\d+)px', lambda m: f'font-size: {FS.get(int(m[1]), int(m[1]))}px', s)
    s = re.sub(r'(?<![\w-])height: (\d+)px', lambda m: f'height: {HT.get(int(m[1]), int(m[1]))}px', s)
    s = re.sub(r'min-height: (30|32|36)px', 'min-height: 44px', s)
    s = re.sub(r'(?<![\w-])width: (28|32)px', 'width: 44px', s)
    s = re.sub(r'line-height: (\d+)px', lambda m: f'line-height: {LH.get(int(m[1]), int(m[1]))}px', s)
    # a control's words are never smaller than 16 px at director scale (the kit's 13 px buttons would read smaller than the rows' buttons)
    s = re.sub(r'style="([^"]*?(?<![\w-])height: (?:44|48)px[^"]*)"', lambda m: 'style="' + re.sub(r'font-size: (1[0-5])px', 'font-size: 16px', m[1]) + '"', s)
    return s.replace('max-width: 460px', 'max-width: 560px')
def touch_js(js):
    js = js.replace("const H = PHONE ? '44px' : '36px', BFS = PHONE ? '15px' : '14px';", "const H = '44px', BFS = '16px';")
    js = js.replace("(PHONE ? '44px' : '30px')", "'44px'")
    return touch(js)

# ================================================================ the frame
PLACE_ICONS = [ic for _, _, ic in PLACES]
WAIT_ICONS = ('vote', 'sign', 'calendar', 'booko', 'todo')
def icons(var, keys, size):
    """The canvas prints a value as text, so an icon is drawn inline behind a flag per icon (var.ic_<key>)."""
    return ''.join(sec(f'{var}.ic_{k}', svg(I[k], size)) for k in keys)
def nav_desktop(link):
    """The five places as labelled links in the top bar; the current one is underlined (aria-current)."""
    a = (f'<a href="{h("n.href")}" onClick="{h("n.pick")}" aria-current="{h("n.aria")}" style="{h("n.style")}">{icons("n", PLACE_ICONS, 20)}<span>{h("n.label")}</span></a>')
    return f'<nav aria-label="Places" style="display: flex; flex-wrap: wrap; gap: 4px"><sc-for list="{h("places")}" as="n" hint-placeholder-count="5">{a}</sc-for></nav>'
def top_desktop(link):
    org = (f'<span style="display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0"><span aria-hidden="true" style="display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 8px; '
           f'background: var(--primary); color: var(--primary-fg); font-weight: 600; font-size: 16px; flex-shrink: 0">N</span><span style="font-size: 17px; font-weight: 600; white-space: nowrap">[Organisation name]</span></span>')
    bstyle = 'display: inline-flex; align-items: center; gap: 8px; height: 44px; padding: 0 14px; border-radius: 8px; font-size: 16px; font-weight: 500; white-space: nowrap; text-decoration: none; cursor: pointer; '
    notif = f'<a href="{h("notifHref")}" onClick="{h("goNotif")}" aria-current="{h("notifAria")}" class="ghost" style="{bstyle}border: 0; background: {h("notifBg")}; color: var(--fg)">{svg(I["bell"], 18)}Notifications (3)</a>'
    full = f'<a href="DirectorBand.dc.html" class="ghost" style="{bstyle}border: 1px solid var(--border); background: var(--bg); color: var(--fg)">{svg(I["full"], 18)}Use the full app</a>'
    out = f'<button type="button" class="ghost" onClick="{h("signOut")}" style="{bstyle}border: 1px solid var(--border); background: var(--bg); color: var(--fg)">{svg(I["logout"], 18)}Sign out</button>'
    row1 = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 0 6px">{org}{notif}{full}{out}</div>'
    return (f'<header style="border-bottom: 1px solid var(--border); background: var(--card)"><div style="max-width: 1120px; margin: 0 auto; padding: 0 24px">{row1}{nav_desktop(link)}</div></header>')
def top_phone():
    org = (f'<span aria-label="[Organisation name]" style="display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0"><span aria-hidden="true" style="display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 7px; '
           f'background: var(--primary); color: var(--primary-fg); font-weight: 600; font-size: 14px; flex-shrink: 0">N</span></span>')
    bstyle = 'display: inline-flex; align-items: center; gap: 6px; height: 44px; padding: 0 10px; border-radius: 8px; font-size: 15px; font-weight: 500; white-space: nowrap; text-decoration: none; cursor: pointer; '
    notif = (f'<a href="{h("notifHref")}" onClick="{h("goNotif")}" aria-current="{h("notifAria")}" aria-label="Notifications, 3 unread" class="ghost" style="{bstyle}border: 0; background: {h("notifBg")}; color: var(--fg)">{svg(I["bell"], 18)}Notifications'
             f'<span aria-hidden="true" style="display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 5px; box-sizing: border-box; border-radius: 10px; background: var(--destructive); color: #fff; font-size: 12px; font-weight: 600">3</span></a>')
    out = f'<button type="button" class="ghost" onClick="{h("signOut")}" style="{bstyle}border: 1px solid var(--border); background: var(--bg); color: var(--fg)">Sign out</button>'
    return f'<header style="flex-shrink: 0; display: flex; align-items: center; gap: 6px; height: 60px; padding: 0 8px 0 12px; border-bottom: 1px solid var(--border); background: var(--card); box-sizing: border-box">{org}{notif}{out}</header>'
def bottom_phone():
    b = (f'<a href="{h("n.href")}" onClick="{h("n.pick")}" aria-current="{h("n.aria")}" style="{h("n.pstyle")}">{icons("n", PLACE_ICONS, 20)}<span style="display: block; max-width: 100%; text-align: center; font-size: 12px; line-height: 14px">{h("n.label")}</span></a>')
    return (f'<nav aria-label="Places" style="flex-shrink: 0; display: grid; grid-template-columns: repeat(5, 1fr); border-top: 1px solid var(--border); background: var(--card); padding: 4px 2px 6px">'
            f'<sc-for list="{h("places")}" as="n" hint-placeholder-count="5">{b}</sc-for></nav>')
def full_app_foot(phone):
    """Phones: the top bar has no room for Use the full app, so every page ends with it (and My account has it)."""
    if not phone: return ''
    return (f'<div style="display: flex; flex-direction: column; gap: 6px; padding-top: 12px; border-top: 1px solid var(--border)">{btn("Use the full app", None, True, "outline", "full", href="DirectorBandPhone.dc.html")}'
            + muted('The full app has every page of memo. You can come back to director mode from your account menu.', 13) + '</div>')

def dir_page(name, title, phone, body, dialogs, props, js, hgt=1000, link=True, wide=False, paper=None):
    """A board in the director frame. Desktop: touch sizes and the 1.125 zoom; [paper] replaces @@PAGE@@ after scaling."""
    t0 = (proj / 'Dashboard.dc.html').read_text()
    head = t0[:t0.index('<div class="th {{themeClass}}"')].replace('<title>Approvals dashboard</title>', f'<title>{title}</title>')
    font = "font-family: 'Geist', ui-sans-serif, system-ui, sans-serif; font-size: 14px; line-height: 20px"
    if phone:
        main = (f'<main class="ed-main" style="flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; padding: 16px 16px 24px">\n{body}\n{full_app_foot(True)}\n</main>\n')
        root = (f'<div class="th {h("themeClass")}" style="position: relative; width: 390px; height: 844px; overflow: hidden; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); {font}">\n'
                + top_phone() + main + bottom_phone() + dialogs + toast(True) + '</div>\n</x-dc>\n')
        html = head.replace('</style>', '.ed-main>*{flex-shrink:0}\n</style>', 1) + root
        if paper: html = html.replace('@@PAGE@@', paper(True))
        write(name, html, props, 390, 844, DIR_JS(js, True, link))
    else:
        mw = '1040px' if wide else '760px'
        main = f'<main style="max-width: {mw}; margin: 0 auto; padding: 24px 24px 48px; display: flex; flex-direction: column; gap: 20px; box-sizing: border-box">\n{body}\n</main>\n'
        inner = touch(top_desktop(link) + main + dialogs + toast(False))
        if paper: inner = inner.replace('@@PAGE@@', paper(False))
        root = (f'<div class="th {h("themeClass")}" style="min-height: {hgt}px; background: var(--bg); color: var(--fg); {font}">\n<div style="zoom: {ZOOM}">\n'
                + inner + '</div>\n</div>\n</x-dc>\n')
        write(name, head + root, props, 1440, hgt, touch_js(DIR_JS(js, False, link)))

PLACES_JS = r"""
    // the frame: the five places (the current one marked), Notifications, Use the full app, Sign out
    const PLACES = """ + json.dumps(PLACES) + r""";
    const curPlace = vals.place || '';
    const places = PLACES.map(([id, label, ic]) => { const on = id === curPlace;
      return { label: label, ['ic_' + ic]: true, aria: on ? 'page' : 'false', href: LINK ? 'Director' + (PHONE ? 'Phone' : '') + '.dc.html' : '#',
        pick: LINK ? (() => {}) : () => this.setState({ place: id, menu: '', dlg: '' }),
        style: 'display: inline-flex; align-items: center; gap: 8px; height: 44px; padding: 0 14px; margin-bottom: -1px; border-bottom: 3px solid ' + (on ? 'var(--fg)' : 'transparent') + '; font-size: 16px; font-weight: ' + (on ? '600' : '500') + '; color: ' + (on ? 'var(--fg)' : 'var(--text-2)') + '; text-decoration: none; white-space: nowrap',
        pstyle: 'display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 56px; padding: 4px 2px; border-radius: 10px; text-decoration: none; color: ' + (on ? 'var(--fg)' : 'var(--muted-fg)') + '; font-weight: ' + (on ? '600' : '500') + '; background: ' + (on ? 'var(--active)' : 'transparent') }; });
    const onNotif = curPlace === 'notifications';
    Object.assign(vals, { places: places, notifHref: LINK ? 'Director' + (PHONE ? 'Phone' : '') + '.dc.html' : '#', goNotif: LINK ? (() => {}) : () => this.setState({ place: 'notifications', menu: '', dlg: '' }),
      notifAria: onNotif ? 'page' : 'false', notifBg: onNotif ? 'var(--active)' : 'transparent',
      signOut: () => this.setState({ toast: 'Board note: Sign out signs out at once, as in the full app.' }),
      themeClass: st.theme || this.props.theme || 'system' });
    return vals;
"""
def DIR_JS(body, phone, link):
    return ('    const st = this.state || {};\n' f'    const PHONE = {"true" if phone else "false"}; const LINK = {"true" if link else "false"};\n'
            + BASE_JS + '    ' + TONE_JS + TABS_JS + body + PLACES_JS)

# ================================================================ pieces of the places
def h1d(text, phone): return f'<h1 style="margin: 0; font-size: {"22px" if phone else "26px"}; line-height: {"30px" if phone else "34px"}; font-weight: 600; letter-spacing: -0.01em">{text}</h1>'
def h2d(text, extra=''): return f'<h2 style="margin: 0; font-size: 18px; line-height: 26px; font-weight: 600{extra}">{text}</h2>'
def lead_d(text): return f'<p style="margin: 0; font-size: 15px; line-height: 22px; color: var(--text-2)">{text}</p>'
def section_error(cond, text, phone):
    return sec(cond, f'<div role="alert" style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 10px 14px; padding: 14px 16px; border: 1px solid var(--danger-border); border-radius: 10px; background: var(--danger-bg); color: var(--fg); font-size: 15px">'
                     f'<span style="display: flex; gap: 10px; flex: 1">{svg(I["alert"], 18, " style=\"flex-shrink: 0; margin-top: 1px; color: var(--danger-fg)\"")}<span>{text}</span></span>{btn("Try again", "retry", phone)}</div>')
def empty_d(cond, text):
    return sec(cond, f'<div style="display: flex; align-items: center; gap: 12px; padding: 18px; border: 1px dashed var(--border); border-radius: 10px; font-size: 15px; color: var(--text-2)">{svg(I["check"], 18, " style=\"color: var(--ok-fg); flex-shrink: 0\"")}{text}</div>')
CARDD = 'border: 1px solid var(--border); border-radius: 12px; background: var(--card)'
def row_list(hole, item, label, count=3, alias='r'):
    item = item.replace('{{r.', '{{' + alias + '.')
    return f'<ul aria-label="{label}" style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px"><sc-for list="{h(hole)}" as="{alias}" hint-placeholder-count="{count}">{item}</sc-for></ul>'
def rbtn(phone):
    """A row's one button: a link styled as the kit's button (primary for the most pressing row)."""
    return (f'<a href="{h("r.href")}" onClick="{h("r.pick")}" aria-label="{h("r.aria")}" class="ghost" style="display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 44px; padding: 0 16px; border-radius: 8px; '
            f'font-size: 15px; font-weight: 500; white-space: nowrap; text-decoration: none; box-sizing: border-box; {h("r.btnStyle")}">{h("r.btn")}</a>')

# ---------------------------------------------------------------- D2 Home
def waiting_item(phone):
    reply = (f'<div role="group" aria-label="{h("r.text")}" style="display: flex; {"flex-direction: column" if phone else "flex-wrap: wrap"}; gap: 8px">'
             f'<sc-for list="{h("r.answers")}" as="an" hint-placeholder-count="3"><button type="button" class="ghost" onClick="{h("an.pick")}" style="height: 44px; padding: 0 14px; border: 1px solid var(--border); border-radius: 8px; '
             f'background: var(--bg); color: var(--fg); font-size: 15px; font-weight: 500; cursor: pointer">{h("an.label")}</button></sc-for></div>')
    said = f'<span role="status" style="display: flex; align-items: center; gap: 8px; font-size: 15px; color: var(--ok-fg)">{svg(I["check"], 16)}{h("r.said")}</span>'
    txt = (f'<span style="display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1"><span style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; color: var(--muted-fg)">{icons("r", WAIT_ICONS, 15)}{h("r.kind")}</span>'
           f'<span style="font-size: 17px; line-height: 24px; font-weight: 500">{h("r.text")}</span><span style="font-size: 14px; color: var(--muted-fg)">{h("r.sub")}</span></span>')
    one = sec('r.one', rbtn(phone))
    return (f'<li style="display: flex; flex-direction: column; gap: 12px; padding: 16px; {CARDD}">'
            f'<div style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 12px">{txt}{one}</div>'
            + sec('r.ask', reply) + sec('r.answered', said) + '</li>')
def meeting_item(phone):
    book = (sec('r.bookReady', f'<div style="display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 8px; background: var(--subtle); border: 1px solid var(--border)">'
                f'<span style="display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 500">{svg(I["booko"], 16)}{h("r.book")}</span>'
                + sec('r.changed', f'<span style="font-size: 14px; color: var(--text-2)">{h("r.changedLine")}</span>') + '</div>')
            + sec('r.bookPreparing', f'<span style="display: flex; align-items: center; gap: 8px; font-size: 15px; color: var(--text-2)">{svg(I["clock"], 16)}Your book is being prepared.</span>')
            + sec('r.noAgenda', f'<span style="font-size: 15px; color: var(--muted-fg)">Agenda not published yet</span>'))
    btns = (f'<div style="display: flex; {"flex-direction: column" if phone else "flex-wrap: wrap"}; gap: 8px">'
            + sec('r.bookReady', btn('Open the book', None, phone, 'primary', 'booko', href=f'DirectorBook{P(phone)}.dc.html').replace('href="', 'aria-label="{{r.openBookAria}}" href="'))
            + btn('Open the meeting', None, phone, 'outline', href=f'DirectorMeeting{P(phone)}.dc.html').replace('href="', 'aria-label="{{r.openAria}}" href="') + '</div>')
    head = (f'<div style="display: flex; flex-direction: column; gap: 4px"><span style="font-size: 14px; color: var(--muted-fg)">{h("r.committee")}</span>'
            f'<h3 style="margin: 0; font-size: 19px; line-height: 26px; font-weight: 600">{h("r.name")}</h3>'
            f'<span style="display: flex; align-items: center; gap: 8px; font-size: 16px">{svg(I["calendar"], 16, " style=\"flex-shrink: 0; color: var(--text-2)\"")}{h("r.when")}</span>'
            f'<span style="font-size: 15px; color: var(--text-2)">{h("r.where")}</span><span style="font-size: 15px; color: var(--text-2)">{h("r.reply")}</span></div>')
    return f'<li style="display: flex; flex-direction: column; gap: 12px; padding: 16px; {CARDD}">{head}{book}{btns}</li>'
def live_card(phone):
    dot = '<span aria-hidden="true" style="width: 9px; height: 9px; border-radius: 50%; background: var(--ok-fg); flex-shrink: 0"></span>'
    btns = (f'<div style="display: flex; {"flex-direction: column" if phone else "flex-wrap: wrap"}; gap: 8px">'
            + btn('Join the meeting in memo', None, phone, 'primary', href=f'DirectorMeeting{P(phone)}.dc.html') + btn('Open the book', None, phone, 'outline', 'booko', href=f'DirectorBook{P(phone)}.dc.html') + '</div>')
    return sec('hm.live', f'<section aria-labelledby="live-h" style="display: flex; flex-direction: column; gap: 10px; padding: 18px; border: 2px solid var(--ok-border); border-radius: 12px; background: var(--card)">'
               f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 16px; font-weight: 600; color: var(--ok-fg)">{dot}In progress now · Now: item 5</span>'
               f'<h2 id="live-h" style="margin: 0; font-size: 20px; line-height: 28px; font-weight: 600">MCC 12/2026 · Management Credit Committee</h2>'
               f'<span style="font-size: 16px">Credit line renewal for Meghna Agro</span>{muted("Today, 09:00–10:30 Dhaka time · " + PLACE, 14)}{btns}</section>')
def intro_card(phone):
    return sec('hm.intro', f'<section aria-label="Director mode" style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 12px 16px; padding: 16px 18px; border: 1px solid var(--info-border); border-radius: 12px; background: var(--info-bg)">'
               f'<span style="display: flex; gap: 12px; flex: 1">{svg(I["info"], 20, " style=\"flex-shrink: 0; margin-top: 2px; color: var(--info-fg)\"")}<span style="font-size: 17px; line-height: 25px">{INTRO}</span></span>'
               + btn('Got it', 'gotIt', phone, 'primary') + '</section>')
def p_home(phone):
    head = fcol(h1d(h('greeting'), phone), lead_d(h('today')), gap=4)
    waiting = fcol(h2d('Waiting for you'), section_error('ld.waiting', 'What is waiting for you could not be loaded.', phone),
                   sec('hm.some', row_list('waits', waiting_item(phone), 'Waiting for you', alias='wr')), empty_d('hm.nothing', 'Nothing is waiting for you.'), gap=12)
    meetings = fcol(h2d('Your next meetings'), section_error('ld.meetings', 'Your meetings could not be loaded.', phone),
                    sec('ld.noMeetings', row_list('meets', meeting_item(phone), 'Your next meetings', alias='mr'))
                    + f'<a href="{h("allMeetingsHref")}" style="align-self: flex-start; display: inline-flex; align-items: center; min-height: 44px; font-size: 15px; font-weight: 500; color: var(--fg)">All my meetings</a>', gap=12)
    return fcol(head, new_line('D2'), intro_card(phone), live_card(phone), waiting, meetings, gap=20)

# ---------------------------------------------------------------- D3 Board books
def book_item(phone):
    line = (sec('r.ready', f'<span style="font-size: 16px">{h("r.book")}</span>' + sec('r.changed', f'<span style="font-size: 15px; color: var(--text-2)">{h("r.changedLine")}</span>'))
            + sec('r.preparing', f'<span style="display: flex; align-items: center; gap: 8px; font-size: 16px; color: var(--text-2)">{svg(I["clock"], 16)}Your book is being prepared. We will tell you when it is ready.</span>'))
    b = sec('r.ready', f'<span style="display: flex; {"flex-direction: column" if phone else ""}">' + btn('Open the book', None, phone, 'primary', 'booko', href=f'DirectorBook{P(phone)}.dc.html').replace('href="', 'aria-label="{{r.aria}}" href="') + '</span>')
    head = (f'<div style="display: flex; flex-direction: column; gap: 4px; flex: 1; min-width: 0"><span style="font-size: 14px; color: var(--muted-fg)">{h("r.committee")}</span>'
            f'<h3 style="margin: 0; font-size: 19px; line-height: 26px; font-weight: 600">{h("r.name")}</h3>{line}</div>')
    return f'<li style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 12px; padding: 16px; {CARDD}">{head}{b}</li>'
def p_books(phone):
    head = fcol(h1d('Board books', phone), lead_d('Your own copy of each meeting’s book, with your name on every page.'), gap=4)
    up = fcol(h2d('Coming up'), section_error('ld.on', 'Your meetings could not be loaded.', phone), sec('ld.off', row_list('bkUp', book_item(phone), 'Coming up', 2, alias='br')), gap=12)
    past = fcol(h2d(h('pastTitle')), sec('ld.off', row_list('bkPast', book_item(phone), 'Earlier books', 2, alias='br')
                                          + f'<div style="display: flex; {"flex-direction: column" if phone else "align-items: center; gap: 14px"}">{btn("Show earlier meetings", "showEarlier", phone)}{muted(h("pastLine"), 14)}</div>'), gap=12)
    note = muted('Earlier versions of a book are in its versions menu, inside the book.', 14)
    return fcol(head, new_line('D3'), up, past, note, gap=20)

# ---------------------------------------------------------------- D4 Votes and signatures
def vote_item(phone):
    txt = (f'<span style="display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1"><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">'
           f'<span style="{h("r.pillStyle")}">{h("r.form")}</span><span style="font-size: 14px; color: var(--text-2)"><span style="{MONO}">{h("r.number")}</span> · {h("r.committee")}</span></span>'
           f'<span style="font-size: 17px; line-height: 24px; font-weight: 500">{h("r.title")}</span><span style="font-size: 14px; color: var(--muted-fg)">{h("r.line")}</span></span>')
    return f'<li style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 12px; padding: 16px; {CARDD}">{txt}{rbtn(phone)}</li>'
def p_votes(phone):
    head = fcol(h1d('Votes and signatures', phone), lead_d('What waits for your vote or your signature, most pressing first. Results stay on the meeting and the decision.'), gap=4)
    votes = fcol(h2d('Votes waiting'), section_error('ld.on', 'Your votes could not be loaded.', phone),
                 sec('ld.off', sec('vs.hasVotes', row_list('votes', vote_item(phone), 'Votes waiting', alias='vr')) + empty_d('vs.noVotes', 'No votes are waiting for you.')), gap=12)
    sigs = fcol(h2d('Signatures waiting'), sec('vs.hasSigs', row_list('sigs', vote_item(phone), 'Signatures waiting', 2, alias='vr')) + empty_d('vs.noSigs', 'No signatures are waiting for you.'), gap=12)
    none = empty_d('vs.none', 'No votes or signatures are waiting for you.')
    return fcol(head, new_line('D4'), none, sec('vs.some', votes + sigs), muted('Times are Dhaka time.', 14), gap=20)

# ---------------------------------------------------------------- D5 My actions
def action_item(phone):
    txt = (f'<span style="display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1"><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">'
           f'<span style="{h("r.pillStyle")}">{h("r.state")}</span><span style="font-size: 14px; color: var(--text-2)"><span style="{MONO}">{h("r.number")}</span> · {h("r.committee")}</span></span>'
           f'<span style="font-size: 17px; line-height: 24px; font-weight: 500">{h("r.title")}</span><span style="font-size: 15px; font-weight: 500; {h("r.dueStyle")}">{h("r.due")}</span></span>')
    return f'<li style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 12px; padding: 16px; {CARDD}">{txt}{rbtn(phone)}</li>'
def p_actions(phone):
    head = fcol(h1d('My actions', phone), lead_d('What the committees asked you to do. Open one to post an update or mark it as done.'), gap=4)
    tabs = (f'<div role="tablist" aria-label="Which actions" style="display: flex; gap: 8px"><sc-for list="{h("acTabs")}" as="tb" hint-placeholder-count="2"><button type="button" role="tab" aria-selected="{h("tb.aria")}" onClick="{h("tb.pick")}" style="{h("tb.style")}">{h("tb.label")}</button></sc-for></div>')
    body = (section_error('ld.on', 'Your actions could not be loaded.', phone)
            + sec('ld.off', sec('ac.has', row_list('acts', action_item(phone), 'Actions', alias='ar')) + empty_d('ac.none', h('ac.noneLine'))))
    return fcol(head, new_line('D5'), tabs, body, gap=18)

# ---------------------------------------------------------------- D6 My account
def choice_cards(phone):
    opt = (f'<label style="{h("o.style")}"><input type="radio" name="mode" checked="{h("o.checked")}" onChange="{h("o.pick")}" style="margin: 3px 0 0; width: 22px; height: 22px; flex-shrink: 0; accent-color: var(--primary)">'
           f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 17px; font-weight: 500">{h("o.label")}</span><span style="font-size: 14px; color: var(--text-2)">{h("o.hint")}</span></span></label>')
    return (f'<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 10px"><legend style="margin-bottom: 10px; padding: 0">{h2d("How memo looks for you")}</legend>'
            f'<sc-for list="{h("modes")}" as="o" hint-placeholder-count="3">{opt}</sc-for></fieldset>'
            f'<p role="status" style="margin: 0; min-height: 22px; font-size: 15px; color: var(--ok-fg)">{h("savedLine")}</p>')
def acct_sec(title, body, phone):
    return f'<section aria-label="{title}" style="{CARDD}; padding: {"16px" if phone else "18px 20px"}; display: flex; flex-direction: column; gap: 12px">{h2d(title)}{body}</section>'
def segmented(hole, label):
    return (f'<div role="radiogroup" aria-label="{label}" style="display: flex; flex-wrap: wrap; gap: 8px"><sc-for list="{h(hole)}" as="sg" hint-placeholder-count="3"><button type="button" role="radio" aria-checked="{h("sg.aria")}" onClick="{h("sg.pick")}" style="{h("sg.style")}">{h("sg.label")}</button></sc-for></div>')
def p_account(phone):
    head = fcol(h1d('My account', phone), lead_d('Your name, how you sign in, and how memo looks for you.'), gap=4)
    mode = f'<section aria-label="How memo looks for you" style="{CARDD}; padding: {"16px" if phone else "18px 20px"}; display: flex; flex-direction: column; gap: 8px">{choice_cards(phone)}</section>'
    dl = lambda k, v: f'<div style="display: flex; {"flex-direction: column; gap: 2px" if phone else "gap: 16px"}; padding: 8px 0; border-top: 1px solid var(--hover); font-size: 16px"><dt style="{"" if phone else "width: 120px; "}color: var(--muted-fg)">{k}</dt><dd style="margin: 0">{v}</dd></div>'
    you = acct_sec('Your details', f'<dl style="margin: 0">{dl("Name", h("me.name"))}{dl("Email", h("me.email"))}</dl>' + muted('Your administrator changes your name and email.', 14), phone)
    pw = acct_sec('Password', lead_d('Changing it signs you out on every other device.') + f'<div>{btn("Change password", "noop", phone)}</div>', phone)
    mfa = acct_sec('Two-step sign-in', lead_d('On: you confirm each sign-in with a code from your authenticator app.')
                   + f'<div style="display: flex; {"flex-direction: column" if phone else "flex-wrap: wrap"}; gap: 8px">{btn("Set up a new authenticator", "noop", phone)}{btn("New recovery codes", "noop", phone)}</div>', phone)
    dev = lambda name, line, this: (f'<li style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 8px 12px; padding: 10px 0; border-top: 1px solid var(--hover)">'
                                    f'<span style="display: flex; flex-direction: column; gap: 2px; flex: 1"><span style="font-size: 16px; font-weight: 500">{name}</span>{muted(line, 14)}</span>'
                                    + (pill('This device', 'neutral') if this else btn('Sign out', 'noop', phone, aria=f'Sign out {name}')) + '</li>')
    devs = acct_sec('Signed-in devices', lead_d('Sign out any device you do not recognise.') + '<ul style="list-style: none; margin: 0; padding: 0">'
                    + dev('Chrome on Windows', 'Last active just now · Dhaka', True) + dev('Safari on iPadOS', 'Last active 2 days ago · Dhaka', False) + '</ul>', phone)
    look = acct_sec('Language and theme', fcol(t('Language', 15, 'var(--fg)', 500), segmented('langs', 'Language'), t('Theme', 15, 'var(--fg)', 500), segmented('themes', 'Theme'), gap=8), phone)
    other = f'<a href="Prefs{P(phone)}.dc.html" style="align-self: flex-start; display: inline-flex; align-items: center; min-height: 44px; font-size: 16px; font-weight: 500; color: var(--fg)">Notification settings</a>'
    return fcol(head, new_line('D6', ': “How memo looks for you”, the page’s order and the visible language and theme choices; the other parts are the security page’s'), mode, you, pw, mfa, devs, look, other, gap=18)

# ---------------------------------------------------------------- Notifications (the app's page in the frame)
def p_notifications(phone):
    item = (f'<li style="display: flex; gap: 12px; padding: 14px 16px; {h("r.bg")}{h("r.sep")}">'
            f'<span aria-hidden="true" style="width: 9px; height: 9px; margin-top: 8px; border-radius: 50%; flex-shrink: 0; {h("r.dot")}"></span>'
            f'<span style="display: flex; flex-direction: column; gap: 4px; flex: 1"><a href="{h("r.href")}" style="font-size: 16px; line-height: 23px; font-weight: {h("r.weight")}; color: var(--fg); text-decoration: none">{h("r.text")}</a>{muted(h("r.meta"), 14)}</span></li>')
    head = frow(fcol(h1d('Notifications', phone), lead_d('What happened to your account and your work.'), gap=4), btn('Mark all as read', 'markAll', phone), between=True, align='flex-end')
    return fcol(head, new_line('D1', ': the app’s Notifications page in the frame'), f'<ul aria-label="Notifications" style="list-style: none; margin: 0; padding: 0; {CARDD}; overflow: hidden"><sc-for list="{h("notes")}" as="nr" hint-placeholder-count="4">{item.replace('{{r.', '{{nr.')}</sc-for></ul>', gap=16)

def director_body(phone):
    return (sec('pl.home', p_home(phone)) + sec('pl.books', p_books(phone)) + sec('pl.votes', p_votes(phone)) + sec('pl.actions', p_actions(phone))
            + sec('pl.account', p_account(phone)) + sec('pl.notifications', p_notifications(phone)))

DIRECTOR_JS = r"""
    const place = st.place || this.props.place || 'home';
    const pl = {}; ['home', 'books', 'votes', 'actions', 'account', 'notifications'].forEach((k) => { pl[k] = k === place; });
    const chair = (this.props.viewer || 'member') === 'chair';
    const ME = """ + json.dumps(ME) + r"""[chair ? 'chair' : 'member'];
    const hk = this.props.home || 'waiting';
    const live = hk === 'inProgress', nothing = hk === 'nothing';
    const intro = hk === 'intro' && !st.introDone;
    const failed = !!this.props.loadError;
    const ld = { waiting: failed && pl.home, meetings: false, noMeetings: true, on: failed, off: !failed };
    const sfx = PHONE ? 'Phone' : '';
    const pillSt = (tone) => 'display: inline-flex; align-items: center; height: 24px; padding: 0 9px; border-radius: 6px; font-size: 13px; font-weight: 500; white-space: nowrap; '
      + (tone === 'neutral' ? 'border: 1px solid var(--border); background: var(--muted); color: var(--text-2)' : 'border: 1px solid var(--' + tone + '-border); background: var(--' + tone + '-bg); color: var(--' + tone + '-fg)');
    const B = (primary) => primary ? 'border: 0; background: var(--primary); color: var(--primary-fg)' : 'border: 1px solid var(--border); background: var(--bg); color: var(--fg)';
    // ---- Home: Waiting for you, most pressing first (votes, signatures, replies, minutes, actions)
    const answers = ['Yes, in person', 'Yes, online', 'No, I send my apologies'];
    const replied = st.replied;
    const W = [];
    if (live) W.push({ kind: 'Vote', ic: 'vote', text: 'Vote on item 5 of MCC 12/2026, in the meeting now', sub: 'Credit line renewal for Meghna Agro · open now', btn: 'Vote', href: 'DirectorMeeting' + sfx + '.dc.html' });
    W.push({ kind: 'Vote', ic: 'vote', text: 'Vote on the circular resolution MCC C3/2026 by Thu 26 Nov, 17:00', sub: 'Management Credit Committee · 2 items', btn: 'Vote', href: 'DirectorCirculation' + sfx + '.dc.html' });
    if (chair) W.push({ kind: 'Signature', ic: 'sign', text: 'Sign the minutes of MCC 10/2026', sub: 'Management Credit Committee · as chair · asked 20 Nov 2026', btn: 'Sign', href: 'DirectorMinutes' + sfx + '.dc.html' });
    W.push({ kind: 'Reply', ic: 'calendar', text: 'Will you attend BRC 6/2026 on Thu 3 Dec?', sub: 'Board Risk Committee · 15:00–17:00 Dhaka time', reply: true });
    W.push(chair ? { kind: 'Minutes', ic: 'calendar', text: 'Approve the minutes of MCC 11/2026', sub: 'Management Credit Committee · the comment period ended on 20 Nov', btn: 'Open', href: 'Minutes' + sfx + '.dc.html' }
      : { kind: 'Minutes', ic: 'calendar', text: 'Read the draft minutes of BRC 5/2026. Your comments are asked.', sub: 'Board Risk Committee · comments by Fri 27 Nov', btn: 'Read the minutes', href: 'Minutes' + sfx + '.dc.html' });
    W.push({ kind: 'Actions', ic: 'todo', text: '1 of your actions is overdue, and 1 is due this week', sub: 'Board Risk Committee, Management Credit Committee', btn: 'My actions', place: 'actions' });
    const waits = W.map((w, i) => ({ pick: w.place ? () => this.setState({ place: w.place }) : () => {}, kind: w.kind, ['ic_' + w.ic]: true, text: w.text, sub: w.sub, btn: w.btn || '', href: w.place ? '#' : w.href, aria: (w.btn || '') + ': ' + w.text,
      btnStyle: B(i === 0) + (PHONE ? '; width: 100%' : ''), one: !w.reply, ask: !!w.reply && !replied, answered: !!w.reply && !!replied,
      said: replied ? 'You said: ' + replied + '. Your answer is saved.' : '',
      answers: answers.map((a) => ({ label: a, pick: () => this.setState({ replied: a, toast: 'Your answer is saved.' }) })) }));
    const M = live ? [
        { committee: 'Board Risk Committee', name: 'BRC 6/2026', when: 'Thu 3 Dec 2026, 15:00–17:00 Dhaka time', where: 'Board room, 7th floor, Head Office', reply: replied ? 'You said: ' + replied : 'Your answer: not yet', bk: 'ready', book: 'Board book ready · revision 2 · 41 pages', changedLine: 'Changed since your previous version: items 3 and 4' },
        { committee: 'Management Credit Committee', name: 'MCC 13/2026', when: 'Wed 16 Dec 2026, 09:00–10:30 Dhaka time', where: 'Board room, 7th floor, Head Office', reply: 'You said: Yes, in person', bk: 'none' }]
      : [
        { committee: 'Board Risk Committee', name: 'BRC 6/2026', when: 'Thu 3 Dec 2026, 15:00–17:00 Dhaka time', where: 'Board room, 7th floor, Head Office', reply: replied ? 'You said: ' + replied : 'Your answer: not yet', bk: 'ready', book: 'Board book ready · revision 2 · 41 pages', changedLine: 'Changed since your previous version: items 3 and 4' },
        { committee: 'Management Credit Committee', name: 'MCC 13/2026', when: 'Wed 16 Dec 2026, 09:00–10:30 Dhaka time', where: 'Board room, 7th floor, Head Office', reply: 'You said: Yes, in person', bk: 'preparing' },
        { committee: 'Board of Directors', name: 'Board 12/2026', when: 'Mon 21 Dec 2026, 11:00–13:00 Dhaka time', where: 'Online · the joining link is on the meeting page', reply: 'You said: Yes, online', bk: 'none' }];
    const meets = M.map((m) => Object.assign({}, m, { bookReady: m.bk === 'ready', bookPreparing: m.bk === 'preparing', noAgenda: m.bk === 'none', changed: !!m.changedLine,
      openAria: 'Open the meeting ' + m.name + ' on ' + m.when.split(',')[0], openBookAria: 'Open the book of ' + m.name }));
    const hm = { intro: intro, live: live, some: !nothing && !(failed && pl.home), nothing: nothing && !(failed && pl.home) };
    // ---- Board books: upcoming first, then recent; Show earlier meetings moves `from` back 90 days
    const bkRow = (committee, name, ready, book, changedLine) => ({ committee: committee, name: name, ready: ready, preparing: !ready, book: book || '', changed: !!changedLine, changedLine: changedLine || '', aria: 'Open the book of ' + name });
    const bkUp = [bkRow('Board Risk Committee', 'BRC 6/2026 · Thu 3 Dec 2026', true, 'Revision 2 · 41 pages · issued 23 Nov 2026', 'Changed since your previous version: items 3 and 4'),
      bkRow('Management Credit Committee', 'MCC 13/2026 · Wed 16 Dec 2026', false)];
    const earlierN = st.earlier || 0;
    const bkPast = [bkRow('Management Credit Committee', 'MCC 12/2026 · Wed 18 Nov 2026', true, 'Revision 2 · 50 pages · issued 17 Nov 2026', 'Changed since your previous version: items 5, 5.1 and 6'),
      bkRow('Board Risk Committee', 'BRC 5/2026 · Thu 29 Oct 2026', true, 'Revision 1 · 44 pages · issued 22 Oct 2026')]
      .concat(earlierN ? [bkRow('Management Credit Committee', 'MCC 10/2026 · Wed 21 Oct 2026', true, 'Revision 1 · 36 pages · issued 15 Oct 2026'),
        bkRow('Board Risk Committee', 'BRC 4/2026 · Thu 24 Sep 2026', true, 'Revision 3 · 52 pages · issued 21 Sep 2026')] : []);
    // ---- Votes and signatures
    const vRow = (form, tone, number, committee, title, line, href, primary, btnL) => ({ pick: () => {}, form: form, pillStyle: pillSt(tone), number: number, committee: committee, title: title, line: line, btn: btnL || 'Vote', href: href,
      aria: (btnL || 'Vote') + ': ' + title, btnStyle: B(primary) + (PHONE ? '; width: 100%' : '') });
    const votes = (live ? [vRow('Vote in the meeting', 'warn', 'MCC 12/2026', 'Management Credit Committee', 'Item 5 — Credit line renewal for Meghna Agro', 'Open now · the meeting is in progress', 'DirectorMeeting' + sfx + '.dc.html', true)] : [])
      .concat([vRow('Circular resolution', 'neutral', 'MCC C3/2026', 'Management Credit Committee', 'Temporary limit increases before the year end', '2 motions · closes Thu 26 Nov, 17:00 (in 2 days)', 'DirectorCirculation' + sfx + '.dc.html', !live),
        vRow('Approval', 'neutral', 'BRC C1/2026', 'Board Risk Committee', 'Revised risk appetite statement', '1 motion · closes Mon 30 Nov, 12:00 (in 6 days)', 'DirectorCirculation' + sfx + '.dc.html', false)]);
    const sigs = chair ? [vRow('Minutes', 'neutral', 'MCC 10/2026', 'Management Credit Committee', 'The minutes record of 21 Oct 2026', 'As chair · asked 20 Nov 2026', 'DirectorMinutes' + sfx + '.dc.html', false, 'Sign'),
      vRow('Certified extract', 'neutral', 'MCC/2026/027', 'Management Credit Committee', 'Extract of the resolution on Meghna Foods', 'As chair · asked 21 Nov 2026', 'DirectorMinutes' + sfx + '.dc.html', false, 'Sign')] : [];
    const vs = { some: !nothing, none: nothing, hasVotes: votes.length > 0, noVotes: votes.length === 0, hasSigs: sigs.length > 0, noSigs: sigs.length === 0 };
    // ---- My actions: Open and Done; no filters
    const acTab = st.acTab || 'open';
    const aRow = (state, tone, number, committee, title, due, dueTone) => ({ pick: () => {}, state: state, pillStyle: pillSt(tone), number: number, committee: committee, title: title, due: due, dueStyle: 'color: ' + (dueTone ? 'var(--' + dueTone + '-fg)' : 'var(--text-2)'),
      btn: 'Open', href: 'DirectorAction' + sfx + '.dc.html', aria: 'Open the action ' + title, btnStyle: B(false) + (PHONE ? '; width: 100%' : '') });
    const OPEN = nothing ? [] : [aRow('Not started', 'neutral', 'BRC A2/2026', 'Board Risk Committee', 'Send comments on the draft ICAAP report', 'Overdue by 3 working days', 'danger'),
      aRow('In progress', 'info', 'BRC A3/2026', 'Board Risk Committee', 'Review the risk appetite wording with the Chief Risk Officer', 'Due Fri 27 Nov (in 3 days)', 'warn'),
      aRow('Not started', 'neutral', 'MCC A16/2026', 'Management Credit Committee', 'Visit the Narayanganj warehouse of Meghna Agro', 'Due Wed 9 Dec (in 15 days)')];
    const DONE = [aRow('Done', 'ok', 'MCC A11/2026', 'Management Credit Committee', 'Ask for the September stock statements', 'Done on 12 Nov 2026')];
    const acts = acTab === 'open' ? OPEN : DONE;
    const acTabs = [['open', 'Open (' + OPEN.length + ')'], ['done', 'Done (' + DONE.length + ')']].map(([id, label]) => { const on = id === acTab;
      return { label: label, aria: on ? 'true' : 'false', pick: () => this.setState({ acTab: id }),
        style: 'height: 44px; padding: 0 18px; border-radius: 22px; font-size: 16px; font-weight: 500; cursor: pointer; ' + (on ? 'border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)' : 'border: 1px solid var(--border); background: var(--bg); color: var(--fg)') }; });
    const ac = { has: acts.length > 0, none: acts.length === 0, noneLine: acTab === 'open' ? 'You have no open actions.' : 'No actions done yet.' };
    // ---- My account: how memo looks for you (saved at once, and said)
    const ck = st.choice || this.props.choice || 'auto';
    const MODES = [['on', 'Director mode (larger, simpler)', 'Five places, larger text and buttons. Every page of memo stays one press away.'],
      ['off', 'The full app', 'Every page of memo, in the usual size.'],
      ['auto', 'Let memo choose (director mode, because you sit only on committees)', 'memo shows director mode to people who sit on committees and have no other role here.']];
    const SAID = { on: 'Saved. memo shows director mode on all your devices.', off: 'Saved. memo shows the full app on all your devices.', auto: 'Saved. memo chooses for you: director mode.' };
    const modes = MODES.map(([id, label, hint]) => { const on = id === ck; return { label: label, hint: hint, checked: on ? 'true' : 'false', pick: () => this.setState({ choice: id, savedLine: SAID[id] }),
      style: 'display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; border-radius: 10px; cursor: pointer; ' + (on ? 'border: 2px solid var(--fg); background: var(--subtle)' : 'border: 1px solid var(--border); background: var(--bg)') }; });
    const seg = (defs, cur, key) => defs.map(([id, label]) => { const on = id === cur; const o = {}; o[key] = id;
      return { label: label, aria: on ? 'true' : 'false', pick: () => this.setState(o),
        style: 'height: 44px; padding: 0 16px; border-radius: 8px; font-size: 16px; font-weight: 500; cursor: pointer; ' + (on ? 'border: 2px solid var(--fg); background: var(--subtle); color: var(--fg)' : 'border: 1px solid var(--border); background: var(--bg); color: var(--fg)') }; });
    const themeNow = st.theme || this.props.theme || 'system';
    // ---- Notifications
    const N = [['Your board book for Board Risk Committee on 3 Dec 2026 is ready, revision 2, marked with your name', 'Meeting invitations · 09:12', 'DirectorBook', true],
      ['You are invited to the meeting of Board Risk Committee on 3 Dec 2026: tell us whether you will attend', 'Meeting invitations · yesterday', 'Director', true],
      [chair ? 'The minutes record of Management Credit Committee on 21 Oct 2026 is ready for your signature as chair' : 'Your comments on the draft minutes of Board Risk Committee on 29 Oct 2026 are asked for, by 27 Nov', 'Meeting invitations · 23 Nov', chair ? 'DirectorMinutes' : 'Minutes', true],
      ['Board Risk Committee has given you an action, due 27 Nov 2026 (BRC A3/2026)', 'Meeting invitations · 20 Nov', 'DirectorAction', false]];
    const allRead = !!st.allRead;
    const notes = N.map(([text, meta, href, unread], i) => { const u = unread && !allRead; return { text: (u ? '' : '') + text, meta: meta, href: href + sfx + '.dc.html', weight: u ? '600' : '400',
      dot: u ? 'background: var(--info-fg)' : 'background: transparent', bg: u ? 'background: var(--info-bg); ' : '', sep: i ? 'border-top: 1px solid var(--hover)' : '' }; });
    const vals = Object.assign(base, { place: place, pl: pl, hm: hm, ld: ld, waits: waits, meets: meets, greeting: 'Good morning, ' + ME[1], today: live ? 'Wednesday, 18 November 2026' : 'Tuesday, 24 November 2026',
      allMeetingsHref: 'MyMeetings' + sfx + '.dc.html', gotIt: () => this.setState({ introDone: true }), retry: () => this.setState({ toast: 'Board note: Try again reloads only this section.' }),
      bkUp: bkUp, bkPast: bkPast, pastTitle: earlierN ? 'Since 26 Aug 2026' : 'Past 30 days', pastLine: earlierN ? 'Books of meetings since 26 Aug 2026.' : 'Books of meetings since 25 Oct 2026.',
      showEarlier: () => this.setState({ earlier: earlierN + 1 }),
      votes: votes, sigs: sigs, vs: vs, acts: acts, acTabs: acTabs, ac: ac,
      me: { name: ME[0], email: ME[2] }, modes: modes, savedLine: st.savedLine || '',
      langs: seg([['en', 'English'], ['ar', 'العربية']], st.lang || 'en', 'lang'), themes: seg([['light', 'Light'], ['dark', 'Dark'], ['system', 'System']], themeNow, 'theme'),
      notes: notes, markAll: () => this.setState({ allRead: true, toast: 'All marked as read.' }), noop: () => this.setState({ toast: 'Board note: as on the My security board.' }), ro: false });
"""
DIRECTOR_PROPS = ('"place":{"editor":"enum","options":["home","books","votes","actions","account","notifications"],"default":"home"},'
                  '"home":{"editor":"enum","options":["waiting","nothing","inProgress","intro"],"default":"intro"},'
                  '"viewer":{"editor":"enum","options":["member","chair"],"default":"member"},'
                  '"choice":{"editor":"enum","options":["auto","on","off"],"default":"auto"},'
                  '"loadError":{"editor":"boolean","default":false},')

# ================================================================ D1: a full-app page in director mode (the band)
def load(path, stop):
    """Read another generator up to its build step (agenda.py and outcomes.py build their boards on import)."""
    src = (proj.parent.parent / 'tools' / path).read_text(); src = src[:src.index(stop)]
    ns = {'__name__': 'director:' + path}; exec(compile(src, path, 'exec'), ns); return ns
AG = load('agenda.py', '\nfor phone in (False, True):')
OC = load('outcomes.py', '\nbuild(BOARDS)')
def band(phone):
    return (f'<div role="region" aria-label="Director mode" style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 10px 16px; padding: 12px 16px; '
            f'border: 1px solid var(--info-border); border-radius: 10px; background: var(--info-bg); font-size: {"15px" if phone else "16px"}">'
            f'<span style="display: flex; gap: 10px; flex: 1">{svg(I["info"], 18, " style=\"flex-shrink: 0; margin-top: 2px; color: var(--info-fg)\"")}<strong style="font-weight: 600">This page is part of the full app.</strong></span>'
            + btn('Back to director mode', None, phone, 'primary', 'back', href=f'DirectorMeeting{P(phone)}.dc.html').replace('height: 32px', 'height: 40px') + '</div>')
def band_body(phone):
    explain = muted('Board note: the chair pressed Open in the full app on the meeting (log Q3). The page is the full app’s, in its own size and frame (here the agenda builder for the chair, '
                    'as on the Agenda board); only the band is added. The band shows on every page that does not opt in to the director frame, while director mode is on.', 12)
    return fcol(band(phone), new_line('D1', ': the band'), explain, gap=8) + AG['agenda_page'](phone)
BAND_PROPS = AG['AGENDA_PROPS'].replace('"default":"secretary"', '"default":"chair"', 1).replace('"default":"published"', '"default":"waitingChair"', 1)

# ================================================================ D7: the meeting page at director scale
NOW_B = (f'<span style="{CHIP}gap: 5px; margin-inline-start: 8px; vertical-align: 2px; border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)">'
         f'<span aria-hidden="true" style="width: 6px; height: 6px; border-radius: 50%; background: currentColor"></span>Now</span>')
def dm_agenda(phone):
    s = b3_item(phone)
    for k, title in (('5', 'Credit line renewal for Meghna Agro</h4>'), ('6', 'Restructuring: Jamuna Steel Mills</h4>')):
        assert s.count(title) == 1, title
        s = s.replace(title, title[:-5] + sec(f'dm.now{k}', NOW_B) + '</h4>')
    return s.replace('DocViewer' + P(phone), 'DirectorBook' + P(phone))
def dm_page(phone):
    full = sec('dm.chair', btn('Open in the full app', None, phone, 'outline', 'full', href=f'DirectorBand{P(phone)}.dc.html'))
    head = meeting_header(phone, pill('In progress', 'warn'), live_status(phone) + full)
    # at director scale the three facts stack, one to a line, instead of wrapping with a stray dot at a line's end
    head = head.replace('<span aria-hidden="true">·</span>', '').replace('display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size:', 'display: flex; flex-direction: column; gap: 2px; font-size:', 1)
    head = head.replace('Back to Management Credit Committee', 'Back to Home').replace(f'Committee{P(phone)}.dc.html', f'Director{P(phone)}.dc.html')
    officer = sec('dm.chair', presenter_strip(phone) + muted('You chair this meeting and are recorded as present, so you move the item in progress; so do the secretaries.', 12))
    follow = sec('dm.member', panel(frow(rcheck_follow(phone), muted('The page moves to the item in progress. It stops when you scroll or open a paper.', 12), between=True), phone, 6))
    at = callout(strong(h('v.atLine')) + t(f'Now: item {h("now.num")} {h("now.title")}.', 13, 'var(--text-2)'), 'muted', 'users')
    ruling = sec('dm.chair', panel(frow(h3('Declarations of interest'), pill('Waiting for a decision', 'danger'), between=True)
                                   + t('Mahmud Karim asks to stay for the discussion of item 5 without voting.') + muted('Declared in the app, 17 Nov 2026', 12)
                                   + f'<div>{btn("Decide", "op.ruling", phone, "primary")}</div>', phone, 8))
    minutes = sec('dm.chair', panel(frow(h3('Minutes of MCC 11/2026'), pill('Waiting for you', 'warn'), between=True)
                                    + t('The minutes of Management Credit Committee on 5 Nov 2026 are ready for your approval') + f'<div>{btn("Open", None, phone, "outline", href="DirectorMinutes" + P(phone) + ".dc.html")}</div>', phone, 8))
    declare = sec('dm.member', panel(h3('Declarations of interest') + t('Shirin Akter declared an interest in item 6 and leaves the room for it.', 14, 'var(--text-2)')
                                     + muted('If you have an interest in an item, declare it before the item is discussed. The chair decides whether you stay.', 12)
                                     + f'<div>{btn("Declare an interest", "op.declare", phone)}</div>', phone, 8))
    book = b1_card(phone).replace('BookViewer' + P(phone), 'DirectorBook' + P(phone)).replace('BookStates' + P(phone), 'DirectorBook' + P(phone))
    rest = callout(t('Items 1–4 and 7–9 follow here as on the meeting page, each with its papers.'), 'muted', 'list')
    sr = f'<p role="status" aria-live="polite" style="{SR}; margin: 0">Now: item {h("now.num")}, {h("now.title")}</p>'
    chip = sec('chip', follow_chip(phone))
    return fcol(head, new_line('D7', ': the meeting page in the director frame; its parts are E03 B1, E05 B3 and B7, and E07 B8 as drawn there'), officer, follow, at,
                ruling, minutes, book, frow(h2('Agenda'), muted('Revision 2 · 9 items · 09:00–10:30', 13), between=True), dm_agenda(phone), declare, rest, sr, chip, gap=16)
DM_DIALOGS = dict(B3_DIALOGS, declare=B7_DIALOGS['declare'], ruling=B7_DIALOGS['ruling'])
assert B3_JS.count(dialogs_js(B3_DIALOGS)) == 1
DM_JS = B3_JS.replace(dialogs_js(B3_DIALOGS), dialogs_js(DM_DIALOGS)) + r"""
    // director: the item in progress (E07), following it, the chair's cards, the book card (E03)
    const dmChair = vk === 'chair';
    const DM_ITEMS = """ + json.dumps([(it[0], it[1]) for it in TOP], ensure_ascii=False) + r""";
    const dmLive = (this.props.live || 'live') === 'live';
    const dmPaused = !dmChair && (st.paused !== undefined ? st.paused : (this.props.follow || 'following') === 'paused');
    const dmCur = st.cur || (dmPaused ? '6' : '5');
    const dmIdx = Math.max(0, DM_ITEMS.findIndex((x) => x[0] === dmCur));
    const dmMove = (n) => this.setState({ cur: n, mine: true });
    vals.pl.line = """ + json.dumps(POLICY_LINE['print']) + r""";
    Object.assign(vals, { dm: { chair: dmChair, member: !dmChair, now5: dmCur === '5', now6: dmCur === '6' }, lv: { on: dmLive, poll: !dmLive },
      now: { num: DM_ITEMS[dmIdx][0], title: DM_ITEMS[dmIdx][1], by: st.mine ? 'Moved by you, just now' : (dmCur === '6' ? 'Moved by the chair, 09:57' : 'Moved by Nasrin Akter, 09:25') },
      following: !dmPaused, chip: dmPaused, toggleFollow: () => this.setState({ paused: !dmPaused }), goToIt: () => this.setState({ paused: false, cur: '6' }),
      prevItem: () => { if (dmIdx > 0) dmMove(DM_ITEMS[dmIdx - 1][0]); }, nextItem: () => { if (dmIdx < DM_ITEMS.length - 1) dmMove(DM_ITEMS[dmIdx + 1][0]); },
      b: { card: true, none: false, readyish: true, preparing: false, ready: false, changed: true } });
"""
DM_PROPS = ('"viewer":{"editor":"enum","options":["member","chair"],"default":"member"},"state":{"editor":"enum","options":["prepared","open","tied","closed","cancelled"],"default":"open"},'
            '"ballot":{"editor":"enum","options":["notYet","inApp","onBehalf"],"default":"notYet"},"secret":{"editor":"boolean","default":false},"fresh":{"editor":"boolean","default":false},'
            '"outcome":{"editor":"enum","options":["carried","declined","noDecision","casting"],"default":"carried"},"live":{"editor":"enum","options":["live","polling"],"default":"live"},'
            '"follow":{"editor":"enum","options":["following","paused"],"default":"following"},' + dlg_props(DM_DIALOGS))

# ================================================================ D7: the book follows the meeting (design §7)
from book_viewer import viewer
def follow_ctl(phone):
    dot = '<span aria-hidden="true" style="width: 8px; height: 8px; border-radius: 50%; background: var(--ok-fg); flex-shrink: 0"></span>'
    base_ = f'display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; {"" if phone else "margin-inline-start: 4px; "}font-size: 13px; white-space: nowrap'
    following = sec('fw.following', f'<span role="status" style="{base_}; height: 28px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--ok-border); background: var(--ok-bg); color: var(--fg); font-weight: 500">{dot}Following the meeting · Now: item 5</span>')
    paused = sec('fw.paused', f'<span style="{base_}; padding: 3px 3px 3px 12px; border-radius: 999px; background: var(--fg); color: var(--bg); font-weight: 500">Now: item 6<span aria-hidden="true">·</span>'
                              f'<button type="button" onClick="{h("fw.go")}" aria-label="Now: item 6. Go to it" style="height: {"38px" if phone else "28px"}; padding: 0 12px; border: 0; border-radius: 999px; background: var(--bg); color: var(--fg); font-size: 13px; font-weight: 600; cursor: pointer">Go to it</button></span>')
    notin = sec('fw.notInBook', f'<span role="status" style="{base_}; height: 28px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--border); background: var(--muted); color: var(--text-2); font-weight: 500">Now: item 9 · not in your book</span>')
    inner = following + paused + notin
    if phone:
        return sec('fw.any', f'<div style="display: flex; justify-content: center; padding: 6px 12px; border-bottom: 1px solid var(--border); background: var(--card)">{inner}</div>')
    return inner
def db_viewer(phone):
    e = AN.ext_for(phone, 'D7'); e['top'] = ('<div>' + muted('New, not in the app yet (Phase 5 E08, board D7): the viewer at director scale, and following the meeting (design §7). The rest is E03’s and E04’s, as drawn there.', 12) + '</div>')
    e['page'] = lambda phone_: '@@PAGE@@'
    if phone: e['notices'] = follow_ctl(True) + e['notices']
    html = viewer(phone, 'D7', e)
    if not phone:
        assert html.count('</h1>') == 1
        html = html.replace('</h1>', '</h1>' + follow_ctl(False), 1)
        for a, b in (('display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--card)', 'display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--card)'),
                     ('<div style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px"><h1 id="bv-title"', '<div style="flex: 1 1 520px; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px"><h1 id="bv-title"'),
                     ('<div style="display: flex; align-items: center; gap: 2px; flex-shrink: 0">', '<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 2px">')):
            assert html.count(a) == 1, a[:60]
            html = html.replace(a, b)
    hit_end = AN.HIT_END
    hl = sec('hit.on', f'<span style="display: flex; padding: 2px 8px 6px">{btn("Highlight this", "hit.hl", phone, "outline", "highlighter")}</span>')
    return html.replace(hit_end, hit_end[:-5] + hl + '</li>')
DB_JS = AN.A_JS + r"""
    // director: following the meeting while it is in progress (E07 L4); any move of the reader's own pauses it
    const fk = st.follow || this.props.follow || 'following';
    const fwOn = S.reading && !earlier;
    const fw = { following: fwOn && fk === 'following', paused: fwOn && fk === 'paused', notInBook: fwOn && fk === 'notInBook', go: () => this.setState({ follow: 'following', at: 34 }) };
    fw.any = fw.following || fw.paused || fw.notInBook;
    const FSAY = { following: 'Now: item 5', paused: '', notInBook: 'Now: item 9' };
    Object.assign(vals, { fw: fw, said: fw.any && FSAY[fk] && !st.at ? FSAY[fk] + '. ' + vals.said : vals.said });
"""
DB_PROPS = '"follow":{"editor":"enum","options":["following","paused","notInBook"],"default":"paused"},' + AN.a_props()

# ================================================================ D7: the circulation, the minutes' signatures, an action
def dc_page(phone):
    s = persona(circ_page(phone)).replace('Back to Meetings', 'Back to Votes and signatures').replace(f'MyMeetings{P(phone)}.dc.html', f'Director{P(phone)}.dc.html')
    return new_line('D7', ': E05’s circulation page (B4) in the director frame, as drawn there') + s
CERT = [('Certificate', 'CN=Abdul Kader, O=[Organisation name]'), ('Issued by', '[Organisation name] test signing CA'), ('Valid until', '31 Dec 2027'), ('Fingerprint', '9c41 07ad 52e8 1b3f')]
def d_sign(phone):
    dl = ''.join(f'<div style="display: flex; {"flex-direction: column; gap: 2px" if phone else "gap: 12px"}; padding: 6px 0; border-top: 1px solid var(--hover); font-size: 14px"><dt style="{"" if phone else "width: 110px; flex-shrink: 0; "}color: var(--muted-fg)">{k}</dt><dd style="margin: 0; {MONO if k == "Fingerprint" else ""}">{v}</dd></div>' for k, v in CERT)
    cert = (f'<section aria-label="Your signing certificate" style="display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle)">'
            + frow(strong('Your signing certificate'), pill('Test certificate', 'warn'), between=True) + f'<dl style="margin: 0">{dl}</dl></section>')
    read = f'<a href="DocViewer{P(phone)}.dc.html" style="align-self: flex-start; display: inline-flex; align-items: center; {"min-height: 44px; " if phone else ""}font-size: 14px; font-weight: 500; color: var(--fg)">Read the record</a>'
    return '\n'.join([t('You are signing version 1 of the minutes record (24 pages, fingerprint 3fa9 c21b).'),
                      t('Your signature is made with your signing certificate and added to the document as a new revision. Next, confirm it is you.', 14, 'var(--text-2)'),
                      cert, read, callout(t('Signed with test certificates. Not valid outside this demo.', 13), 'warn', 'info')])
SIG_DIALOGS = {'sign': dict(title='Sign the minutes record', lead='', body=d_sign, ok='Sign', wide=True, refuse='The document has changed since you opened it. Read it again.'),
               'stepUp': dict(STEP_UP, refuse='Too many attempts. Wait a minute and try again.')}
def slot_row(role, name, you, status_html):
    return (f'<li style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; padding: 10px 0; border-top: 1px solid var(--hover)">'
            f'<span style="font-size: 15px"><span style="color: var(--muted-fg)">{role}:</span> {name}{you}</span>{status_html}</li>')
def dmin_page(phone):
    sub = (f'<p style="margin: 0; display: flex; flex-direction: column; gap: 2px; font-size: {"13px" if phone else "15px"}; color: var(--text-2)"><span>Management Credit Committee</span>'
           f'<span>Held on 21 Oct 2026 · approved on 4 Nov 2026</span></p>')
    head = title_block('Minutes of MCC 10/2026', sub, phone, btn('Read the minutes', None, phone, 'outline', 'file', href=f'DocViewer{P(phone)}.dc.html'), pill('Approved', 'ok'),
                       back=('Back to Votes and signatures', f'Director{P(phone)}.dc.html'))
    you = sec('sg.chair', ' <span style="color: var(--muted-fg)">(you)</span>')
    st_ = (sec('sg.waiting', pill('Waiting', 'warn', 'clock')) + sec('sg.noCert', pill('Waiting', 'warn', 'clock')) + sec('sg.applying', pill('Signing…', 'info'))
           + sec('sg.signed', pill('Signed 24 Nov 2026, 10:06', 'ok', 'check')) + sec('sg.failed', pill('Signing failed', 'danger', 'x')))
    slots = ('<ul aria-label="Signatures" style="list-style: none; margin: 0; padding: 0">' + slot_row('Secretary', 'Nasrin Akter', '', pill('Signed 4 Nov 2026, 16:10', 'ok', 'check'))
             + slot_row('Chair', 'Abdul Kader', you, st_) + '</ul>')
    col = "flex-direction: column" if phone else "flex-wrap: wrap"
    acts = (sec('sg.canSign', f'<div style="display: flex; {col}; gap: 8px">{btn("Sign the minutes", "op.sign", phone, "primary", "sign")}{btn("Details", "details", phone)}</div>')
            + sec('sg.applyingMine', fcol(t('Your signature is being added. This page checks by itself.', 14, 'var(--text-2)'), f'<div>{btn("Check again", "checkAgain", phone)}</div>', gap=8))
            + sec('sg.failedMine', fcol(t(ok_line('The signature could not be made.', 'alert', 'danger')), f'<div>{btn("Try again", "op.sign", phone, "primary")}</div>', gap=8))
            + sec('sg.noCertMine', callout(t('You have no signing certificate. Ask your administrator.'), 'warn', 'alert'))
            + sec('sg.signed', fcol(t(ok_line('The minutes are fully signed.')), f'<div style="display: flex; {col}; gap: 8px">{btn("Download the signed PDF", "noop", phone, "outline", "download")}{btn("Details", "details", phone)}</div>', gap=8))
            + sec('sg.memberWaiting', f'<div>{btn("Details", "details", phone)}</div>'))
    card = panel(h2('Signatures') + t('Each signature is added to the record as a new revision. The record’s text never changes.', 14, 'var(--text-2)')
                 + callout(t('Signed with test certificates. Not valid outside this demo.', 13), 'warn', 'info') + slots + acts, phone, 12)
    return fcol(head, new_line('D7', ': E06’s Signatures card and sign dialog as built, in the director frame'), card,
                callout(t('Steps and About these minutes follow here as on the Minutes board.'), 'muted', 'list'), gap=16)
SIG_JS = r"""
    const vk = this.props.viewer || 'chair'; const isChair = vk === 'chair';
    const sk = st.slot || this.props.slot || 'waiting';
    const sg = { chair: isChair, waiting: sk === 'waiting', applying: sk === 'applying', signed: sk === 'signed', failed: sk === 'failed', noCert: sk === 'noCertificate' };
    Object.assign(sg, { canSign: isChair && sg.waiting, applyingMine: isChair && sg.applying, failedMine: isChair && sg.failed, noCertMine: isChair && sg.noCert, memberWaiting: !isChair && !sg.signed });
""" + dialogs_js(SIG_DIALOGS) + r"""    sb.sign = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: 'stepUp', err: 'none' }); };
    sb.stepUp = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', slot: 'applying' }); };
    const vals = Object.assign(base, { sg: sg, dg: dg, op: op, sb: sb, al: al, fe: fe, checkAgain: () => this.setState({ slot: 'signed', toast: 'Signed.' }),
      details: () => this.setState({ toast: 'Board note: Signature details open as on the minutes page (E06 S3).' }), noop: () => {}, ro: false });
"""
SIG_PROPS = ('"viewer":{"editor":"enum","options":["chair","member"],"default":"chair"},"slot":{"editor":"enum","options":["waiting","applying","signed","failed","noCertificate"],"default":"waiting"},'
             + dlg_props(SIG_DIALOGS))
def da_page(phone):
    back = f'<a href="Director{P(phone)}.dc.html" style="align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; {"min-height: 44px; margin: -12px 0 -8px; " if phone else ""}font-size: 13px; color: var(--muted-fg); text-decoration: none">{svg(I["back"], 14)}Back to My actions</a>'
    rag = OC['rag']  # outcomes.action_page leaves its status pills as the literal "{rags}" (an f missing there); drawn here as the Action board shows them
    rags = sec('s.draft', rag('Draft', 'draft')) + sec('r.amber', rag('Due soon', 'amber')) + sec('s.donePending', rag('Done, to be verified', 'blue')) + sec('s.closed', rag('Closed', 'grey'))
    body = OC['action_page'](phone); assert body.count('{rags}') == 1
    return back + new_line('D7', ': the action page in the director frame, as on the Action board') + persona(body.replace('{rags}', rags))

# ================================================================ build
BOARDS = [  # name, title on the canvas, desktop height, title note key
    ('Director', 'Director mode: the frame and the places (D1–D6)', 1700, 'drDirectorTitle'),
    ('DirectorBand', 'Director mode: a full-app page in director mode, the band (D1)', 1500, 'drBandTitle'),
    ('DirectorMeeting', 'Director mode: the meeting page at director scale (D7)', 2300, 'drMeetingTitle'),
    ('DirectorBook', 'Director mode: the book at director scale, following the meeting (D7)', 900, 'drBookTitle'),
    ('DirectorCirculation', 'Director mode: a circulation at director scale (D7)', 2100, 'drCircTitle'),
    ('DirectorMinutes', 'Director mode: the minutes’ signatures at director scale (D7)', 1000, 'drMinutesTitle'),
    ('DirectorAction', 'Director mode: an action at director scale (D7)', 1900, 'drActionTitle'),
]
NOTE = (
    'Director mode (Phase 5 E08): what is designed here, for the owner’s review before E08 T3–T5 are built\n\n'
    '• The scale: the same app, larger. From 640 px wide the root is 18 px and the kit’s touch sizes apply, so controls are at least 49.5 px and text 18–19 px; phones keep the 16 px root and their 44 px sizes. The desktop boards draw it with the touch sizes and a 1.125 zoom (standing for the 18 px root). Geist is kept; the font is a question for the owner.\n'
    '• D1–D6 Director: the frame (the organisation, Notifications (3), Use the full app and Sign out; the five places, Home, Board books, Votes and signatures, My actions, My account; on phones a bottom bar of five, and Use the full app at the foot of each page), the intro card (“This is the simpler view for board members…”, Got it), Home (In progress now, Waiting for you, Your next meetings with the book line), Board books (Show earlier meetings), Votes and signatures, My actions (Open, Done), My account (How memo looks for you; the security page’s parts; language and theme as visible choices) and Notifications. Tweaks: `place`, `home` (waiting, nothing, inProgress, intro), `viewer` (member Selina Haque, chair Abdul Kader), `choice` (auto, on, off), `loadError`.\n'
    '• D1 DirectorBand: “This page is part of the full app.” with Back to director mode, over a full-app page (the chair’s agenda builder, reached by Open in the full app). Tweaks: the Agenda board’s.\n'
    '• D7 DirectorMeeting, DirectorBook, DirectorCirculation, DirectorMinutes, DirectorAction: the pages that opt in, at director scale and in the frame: the meeting (book card, vote card, declarations, presenter strip, Now and the follow chip; for a chair Open in the full app, the ruling and the minutes approval), the book with E04’s tools and the book following the meeting (`follow`: following, paused “Now: item 6 · Go to it”, notInBook “Now: item 9 · not in your book”), the circulation, the minutes’ Signatures card with the sign dialog and the step-up (`slot`), and an action. Each keeps the tweaks and dialogs of the board it recomposes.\n'
    '• tasks.md asked for a `mode` tweak on the existing boards; existing boards stay unchanged, so these are boards of their own drawn from the same pieces. Questions for the owner are in NOTES.md, “Director mode (Phase 5 E08)”.')

def chair_shell(f):
    """The full app's frame as the chair sees it: Abdul Kader's account, and no Administration group (he sits only on committees)."""
    s = f.read_text()
    s = re.sub(r'<div style="display: flex; flex-direction: column; padding: 8px 0 0">\s*<div class="grp-label"[^>]*>Administration</div>.*?</div>', '', s, count=1, flags=re.S)
    s = re.sub(r'\n\s*<div style="height: 32px[^>]*>Administration</div>.*?(?=\n\s*</nav>)', '', s, count=1, flags=re.S)
    s = (s.replace('Account menu, Farhana Rahman', 'Account menu, Abdul Kader').replace('>FR</span>', '>AK</span>')
         .replace('line-height: 16px">Farhana Rahman</span>', 'line-height: 16px">Abdul Kader</span>').replace('f.rahman@[domain]', 'akader@[domain]'))
    assert 'Administration' not in s.split('data-dc-script')[0] and '>FR<' not in s, f
    f.write_text(s)

if __name__ == '__main__':
    for phone in (False, True):
        sfx = P(phone)
        dir_page(f'Director{sfx}.dc.html', 'Director mode', phone, persona(director_body(phone)), '', DIRECTOR_PROPS, DIRECTOR_JS, 1700, link=False)
        page(f'DirectorBand{sfx}.dc.html', f'Agenda: {NAME}', 'Committees', f'Committees{sfx}.dc.html', phone, band_body(phone), all_dialogs(AG['AGENDA_DIALOGS'], phone), BAND_PROPS, AG['AGENDA_JS'], 1500)
        chair_shell(proj / f'DirectorBand{sfx}.dc.html')
        dir_page(f'DirectorMeeting{sfx}.dc.html', 'MCC 12/2026 · Director mode', phone, persona(dm_page(phone)), all_dialogs(DM_DIALOGS, phone), DM_PROPS, persona(DM_JS), 2300)
        dir_page(f'DirectorBook{sfx}.dc.html', 'Board book · MCC 12/2026 · Director mode', phone, db_viewer(phone), all_dialogs(AN.A_DIALOGS, phone), DB_PROPS, persona(DB_JS), 900,
                 paper=lambda ph: persona(AN.a_page(ph)))
        dir_page(f'DirectorCirculation{sfx}.dc.html', 'MCC C3/2026 · Director mode', phone, dc_page(phone), all_dialogs(CIRC_DIALOGS, phone), CIRC_PROPS, persona(CIRC_JS), 2100, wide=True)
        dir_page(f'DirectorMinutes{sfx}.dc.html', 'Minutes of MCC 10/2026 · Director mode', phone, dmin_page(phone), all_dialogs(SIG_DIALOGS, phone), SIG_PROPS, SIG_JS, 1000)
        dir_page(f'DirectorAction{sfx}.dc.html', 'MCC A14/2026 · Director mode', phone, da_page(phone), all_dialogs(OC['ACTION_DIALOGS'], phone), OC['ACTION_PROPS'], persona(OC['ACTION_JS']), 1900, wide=True)

    c = proj / 'canvas.json'; d = json.loads(c.read_text())
    mine = tuple(b for b, *_ in BOARDS)
    for k in [k for k in d['boards'] if k.split('.')[0].replace('Phone', '') in mine]: del d['boards'][k]  # placed afresh below
    d['order'] = [k for k in d['order'] if k.split('.')[0].replace('Phone', '') not in mine]
    for *_, key in BOARDS: d['notes'].pop(key, None)
    last = max(v['y'] + v.get('h', 900) for k, v in d['boards'].items() if v.get('page') == 'committees')
    y0 = last + 360  # rows are 360 apart; a row's title note sits 260 above its boards
    y = canvas_rows(d, 'committees', BOARDS, y0)
    d['notes'].setdefault('directorNote', {'page': 'committees', 'x': 2030, 'y': y0, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
    d['notes']['directorNote']['y'] = y0
    d['notes']['directorNote']['text'] = NOTE
    if 'noteOrder' in d and 'directorNote' not in d['noteOrder']: d['noteOrder'].append('directorNote')
    c.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
    print('ok', y0, y)
