"""Annotations in the board book (Phase 5 E04): boards A1–A7 of docs/plan/phase-5-board-governance/epic-04-annotations/design.md §6.

On the Committees canvas page, under the book viewer boards (tools/book_viewer.py); desktop and phone, light and dark (the
`theme` tweak every board has). They are E03's viewer with E04's parts added through book_viewer.viewer's `ext` hooks, so
the viewer stays one drawing. They show what E04's API offers (design §3: the copy's list {mine, shared, elsewhere}, the
operations, the recipients, the annotated export, `withNotes` on a print) and the lead's decisions in log/plan.md: the
download with notes runs as a background job whose file is kept for one hour or until it is downloaded; deleting a note
clears its words; no sharing with the whole meeting.

  BookNotes        A1, A2   the tools in the bar (Read, Highlight, Note, Draw, the colour) and the marks on the page:
                            own highlights, notes and ink, a note's card, notes shared with the reader
  BookNotesPanel   A3, A7   the Notes panel: Mine, Shared with me, Earlier; none yet
  BookNoteShare    A4       sharing a note (named readers and the secretary), stop sharing, not shareable, delete
  BookNotesPrint   A6       print with my notes, download with my notes (preparing, ready, deleted, failed)
  BookNotesStates  A5, A7   the keyboard path (Highlight this, Add a note to this page, moving a note) and the states
                            (not saved yet, refused)

The five are one viewer with every tweak; only their defaults differ. The sample is the book boards' own: MCC 12/2026 read
by Farhana Rahman, revision 2, page 14 (credit memo CR/2026/0142). Notes are private by default and never shown to
administrators, nor to an officer looking at someone's book; the boards say so where the reader writes, lists and shares
them. Run from docs/design/web-ui; rewrites only its own boards and canvas entries; safe to rerun.
"""
import json
from cm_kit import *
from mt_data import *
from voting import h2, h3, pill, callout, t, strong, frow, fcol, ok_line, details
from book_viewer import (viewer, VIEWER_JS, VIEWER_DIALOGS, d_print, ibtn, sheet_or_side, list_btn, page_mock, COMMITTEE)

P = PH_SUFFIX
I.update({
    'highlighter': '<path d="m9 11-6 6v3h9l3-3"></path><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"></path>',
    'sticky': '<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"></path><path d="M15 3v4a2 2 0 0 0 2 2h4"></path>',
    'penline': '<path d="M12 20h9"></path><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"></path>',
    'pointer': '<path d="M12.586 12.586 19 19"></path><path d="M3.688 3.037a.497.497 0 0 0-.651.651l6.5 15.999a.501.501 0 0 0 .947-.062l1.569-6.083a2 2 0 0 1 1.448-1.479l6.124-1.579a.5.5 0 0 0 .063-.947z"></path>',
    'notes': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path><path d="M13 8H7"></path><path d="M17 12H7"></path>',
    'undo': '<path d="M9 14 4 9l5-5"></path><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"></path>',
    'share': '<circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"></line><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"></line>',
    'copy': '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path>',
})
def new_line(board): return muted(f'New, not in the app yet (Phase 5 E04, board {board}). Words the app already has are kept.', 12)
PRIVATE = 'Only you see your notes unless you share one.'
NO_ADMIN = 'Administrators never see them, and an officer who looks at your book sees it without your notes.'
NOTE_TEXT = 'Check the single-borrower limit against the October large exposures.'
HL_QUOTE = 'Security cover: 104% on the values of March 2026'
HL_TEXT = 'Ask when the new valuation was done.'
SH_QUOTE = 'Working capital line of BDT 250,000,000 for 12 months'
SH_TEXT = 'Same tenor as last year? Compare with page 18.'
READERS = [('Abdul Kader', 'Chair'), ('Mahmud Karim', ''), ('Shirin Akter', ''), ('Rafiq Chowdhury', ''), ('Karim Reza', 'Alternate for Rafiq Chowdhury'), ('Imran Hossain', 'Attends item 5')]
# the six colours of design §1.1 (paper colours: the page stays white in dark mode)
COLOURS = [('YELLOW', 'Yellow', '#fde68a', '#ca8a04'), ('GREEN', 'Green', '#bbf7d0', '#16a34a'), ('BLUE', 'Blue', '#bfdbfe', '#2563eb'),
           ('PINK', 'Pink', '#fbcfe8', '#db2777'), ('RED', 'Red', '#fecaca', '#dc2626'), ('BLACK', 'Black', '#d1d5db', '#111827')]

def icon_btn(icon, label, click, phone, extra='', aria_extra=''):
    s = '44px' if phone else '28px'
    return (f'<button type="button" class="ghost" aria-label="{label}" onClick="{h(click)}"{aria_extra} style="display: inline-flex; align-items: center; justify-content: center; width: {s}; height: {s}; '
            f'border: 0; border-radius: 6px; background: transparent; color: var(--muted-fg); cursor: pointer; flex-shrink: 0{extra}">{svg(I[icon], 16)}</button>')
def swatch(style_hole, size=12): return f'<span aria-hidden="true" style="display: inline-block; width: {size}px; height: {size}px; border-radius: 3px; flex-shrink: 0; {h(style_hole)}"></span>'
def initials(text, phone=False): return (f'<span aria-hidden="true" style="display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; border: 1.5px dashed #db2777; '
                                         f'background: #fce7f3; color: #9d174d; font-family: system-ui, sans-serif; font-size: 10px; font-weight: 700; flex-shrink: 0">{text}</span>')

# ================================================================ A1: the tools in the bar
def tool_btn(icon, label, k):
    return (f'<button type="button" class="ghost" aria-pressed="{h("tl." + k + "Aria")}" onClick="{h("tl.go." + k)}" style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; '
            f'border: 0; border-radius: 8px; background: {h("tl." + k + "Bg")}; color: var(--fg); font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; flex-shrink: 0">{svg(I[icon], 16)}{label}</button>')
def colour_items(phone):
    """The colours as a menu of radio items (desktop) or a row of swatches (phones, the tool strip and the note's editor)."""
    if phone:
        return (f'<div role="radiogroup" aria-label="Colour" style="display: flex; gap: 0">'
                f'<sc-for list="{h("cols")}" as="c" hint-placeholder-count="6"><button type="button" role="radio" aria-checked="{h("c.checked")}" aria-disabled="{h("c.off")}" aria-label="{h("c.name")}" onClick="{h("c.pick")}" '
                f'style="display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border: 0; padding: 0; background: transparent; cursor: pointer">'
                f'<span aria-hidden="true" style="{h("c.dot")}"></span></button></sc-for></div>')
    return (f'<sc-for list="{h("cols")}" as="c" hint-placeholder-count="6"><button type="button" role="menuitemradio" aria-checked="{h("c.checked")}" aria-disabled="{h("c.off")}" class="ghost" onClick="{h("c.pick")}" '
            f'style="display: flex; align-items: center; gap: 8px; width: 100%; height: 32px; padding: 0 8px; border: 0; border-radius: 6px; background: transparent; color: var(--fg); font-size: 14px; text-align: left; cursor: pointer; {h("c.rowStyle")}">'
            f'<span aria-hidden="true" style="{h("c.dot")}"></span><span style="flex: 1">{h("c.name")}</span><span style="font-size: 12px; color: var(--muted-fg)">{h("c.hint")}</span>'
            f'<span style="width: 14px; display: inline-flex">{sec("c.on", svg(I["check"], 14))}</span></button></sc-for>')
def colour_menu():
    trig = (f'<button type="button" class="ghost" aria-haspopup="menu" aria-expanded="{h("mo.colour")}" aria-label="Colour: {h("colName")}" title="Colour: {h("colName")}" onClick="{h("mt.colour")}" '
            f'style="display: inline-flex; align-items: center; gap: 2px; height: 32px; padding: 0 6px; border: 0; border-radius: 8px; background: transparent; color: var(--fg); cursor: pointer; flex-shrink: 0">'
            f'<span aria-hidden="true" style="{h("colDot")}"></span>{svg(I["chev"], 12)}</button>')
    pop = (f'<sc-if value="{h("mo.colour")}" hint-placeholder-val="{h("false")}"><button type="button" tabIndex="-1" aria-label="Close menu" onClick="{h("closeMenu")}" style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 6; border: 0; padding: 0; background: transparent; cursor: default"></button>'
           f'<div role="menu" aria-label="Colour" onKeyDown="{h("menuKey")}" style="position: absolute; z-index: 7; top: 36px; right: 0; min-width: 220px; padding: 4px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 10px; background: var(--card); box-shadow: 0 8px 24px rgba(0,0,0,0.10)">'
           f'{colour_items(False)}</div></sc-if>')
    return f'<span style="position: relative; display: inline-flex">{trig}{pop}</span>'

def download_menu():
    """Download becomes a menu when the policy allows downloading: the copy as issued, or with the reader's notes (a job)."""
    trig = (f'<button type="button" class="ghost" aria-haspopup="menu" aria-expanded="{h("mo.download")}" onClick="{h("mt.download")}" style="display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 10px; '
            f'border: 0; border-radius: 8px; background: transparent; color: var(--fg); font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer">{svg(I["download"], 14)}Download{svg(I["chev"], 12)}</button>')
    item = lambda label, sub, click: (f'<button type="button" role="menuitem" class="ghost" onClick="{h(click)}" style="display: flex; flex-direction: column; align-items: flex-start; gap: 1px; width: 100%; padding: 6px 8px; border: 0; border-radius: 6px; '
                                      f'background: transparent; color: var(--fg); text-align: left; cursor: pointer"><span style="font-size: 14px">{label}</span>{muted(sub, 12)}</button>')
    pop = (f'<sc-if value="{h("mo.download")}" hint-placeholder-val="{h("false")}"><button type="button" tabIndex="-1" aria-label="Close menu" onClick="{h("closeMenu")}" style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 6; border: 0; padding: 0; background: transparent; cursor: default"></button>'
           f'<div role="menu" aria-label="Download" onKeyDown="{h("menuKey")}" style="position: absolute; z-index: 7; top: 36px; right: 0; width: 300px; padding: 4px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 10px; background: var(--card); box-shadow: 0 8px 24px rgba(0,0,0,0.10)">'
           + item('Download', 'Your copy as issued, with your name on every page.', 'download')
           + item('Download with my notes', 'Your copy with your notes in it, prepared for you first.', 'op.downloadNotes') + '</div></sc-if>')
    return sec('can.download', f'<span style="position: relative; display: inline-flex">{trig}{pop}</span>')

def tool_row():
    """Desktop: a row under the bar with the tools (Read, Highlight, Note, Draw, the colour), then what to do with the tool that
    is on (or, in Read, that notes are private), the keyboard alternative, Undo and Done."""
    sep = '<span aria-hidden="true" style="width: 1px; height: 20px; margin: 0 4px; background: var(--border); flex-shrink: 0"></span>'
    tools = (f'<div role="group" aria-label="Mark the page" style="display: flex; align-items: center; gap: 2px">'
             + tool_btn('pointer', 'Read', 'read') + tool_btn('highlighter', 'Highlight', 'highlight') + tool_btn('sticky', 'Note', 'note') + tool_btn('penline', 'Draw', 'draw') + colour_menu() + '</div>')
    said = (f'<span role="status" style="display: inline-flex; align-items: center; gap: 8px; flex: 1; min-width: 0; font-size: 13px">'
            + sec('tl.active', strong(h('tl.name'), 13) + f'<span style="color: var(--text-2)">{h("tl.hint")}</span>')
            + sec('tl.reading', f'<span style="display: inline-flex; align-items: center; gap: 6px; color: var(--muted-fg)">{svg(I["lock"], 14)}{PRIVATE}</span>') + '</span>')
    return sec('S.reading', f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 4px 12px; border-bottom: 1px solid var(--border); background: var(--card)">'
               + tools + sep + said
               + sec('tl.note', btn('Add a note to this page', 'kb.place', False, 'outline', 'plus'))
               + sec('tl.draw', btn('Undo last stroke', 'tl.undo', False, 'ghost', 'undo'))
               + sec('tl.active', btn('Done', 'tl.go.read', False, 'primary')) + '</div>')
def phone_tool_strip():
    return sec('tl.active', f'<div role="toolbar" aria-label="{h("tl.name")}" style="position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 8; display: flex; flex-direction: column; gap: 2px; padding: 6px 8px 6px 12px; '
               f'border: 1px solid var(--border); border-radius: 12px; background: var(--card); box-shadow: 0 8px 24px rgba(0,0,0,0.18)">'
               f'<div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; min-width: 0; display: flex; flex-direction: column">{strong(h("tl.name"), 14)}<span style="font-size: 13px; color: var(--text-2)">{h("tl.hint")}</span></span>'
               + btn('Done', 'tl.go.read', True, 'primary') + '</div>'
               f'<div style="display: flex; align-items: center; justify-content: space-between">{colour_items(True)}'
               + sec('tl.note', icon_btn('plus', 'Add a note to this page', 'kb.place', True, '; color: var(--fg)'))
               + sec('tl.draw', icon_btn('undo', 'Undo last stroke', 'tl.undo', True, '; color: var(--fg)')) + '</div></div>')

# ================================================================ A2: the marks on the page
def a_page(phone):
    """E03's page with the marks: highlights are spans on the text, notes and shared authors are markers, ink an SVG over the page."""
    pg = page_mock(phone)
    for old, new in ((HL_QUOTE, f'<span style="{h("am.own")}">{HL_QUOTE}</span>'),
                     ('to be restored to 120% before the first drawdown', f'<span style="{h("am.sel")}">to be restored to 120% before the first drawdown</span>'),
                     ('Working capital line of <mark style="{{mk.b}}">BDT</mark> 250,000,000 for 12 months', f'<span style="{h("am.shared")}">Working capital line of <mark style="{{{{mk.b}}}}">BDT</mark> 250,000,000 for 12 months</span>')):
        assert pg.count(old) == 1, old
        pg = pg.replace(old, new)
    tgt = 44 if phone else 28
    marker = lambda top, right, label, click, inner, cur='': (f'<button type="button" aria-label="{label}" onClick="{h(click)}"{cur} style="position: absolute; top: {top}; right: {right}; z-index: 3; display: inline-flex; align-items: center; justify-content: center; '
                                                              f'width: {tgt}px; height: {tgt}px; margin: -{tgt // 2}px -{tgt // 2}px 0 0; border: 0; padding: 0; background: transparent; cursor: pointer">{inner}</button>')
    note_face = lambda ring='': (f'<span aria-hidden="true" style="display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 5px; border: 1.5px solid #16a34a; background: #bbf7d0; color: #14532d{ring}">'
                                 f'{svg(I["sticky"], 13)}</span>')
    ink = (f'<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 2; pointer-events: none">'
           f'<path d="M 7 {"37" if phone else "28.5"} Q 4.6 {"37" if phone else "28.5"} 4.6 {"38.5" if phone else "30"} L 4.6 {"56" if phone else "41"} Q 4.6 {"57.5" if phone else "42.5"} 7 {"57.5" if phone else "42.5"}" fill="none" stroke="#2563eb" stroke-width="2.2" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>'
           f'</svg>')
    drawing = (f'<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 2; pointer-events: none">'
               f'<path d="M 54 {"64" if phone else "45.5"} C 60 {"62" if phone else "44"}, 72 {"62.5" if phone else "44.2"}, 80 {"64.5" if phone else "46"} S 90 {"68" if phone else "49"}, 86 {"70" if phone else "50.5"}" fill="none" stroke="{h("inkHex")}" stroke-width="2.4" stroke-linecap="round" vector-effect="non-scaling-stroke"></path></svg>'
               f'<span aria-hidden="true" style="position: absolute; top: {"70%" if phone else "50.5%"}; left: 86%; z-index: 3; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; border: 2px solid {h("inkHex")}; background: #fff"></span>')
    own = sec('am.showOwn', ink + marker('40%' if phone else '28.5%', '4%', f'Your note on page 14: {NOTE_TEXT}', 'ns.open', note_face(), ' aria-haspopup="dialog"'))
    shared = sec('am.showShared', marker('20.5%' if phone else '14.4%', '4%', 'Mahmud Karim’s note, shared with you', 'ns.openShared', initials('MK'), ' aria-haspopup="dialog"'))
    moving = sec('ns.moving', marker('5%', '6%', 'New note at the top right of page 14. Arrow keys move it.', 'ns.edit', note_face('; box-shadow: 0 0 0 2px #fff, 0 0 0 4px #2563eb'))
                 + f'<div role="note" style="position: absolute; top: 8.5%; right: 4%; z-index: 4; max-width: {"230px" if phone else "280px"}; padding: 8px 10px; border-radius: 8px; background: var(--card); color: var(--fg); border: 1px solid var(--border); '
                   f'box-shadow: 0 8px 24px rgba(0,0,0,0.18); font-family: system-ui, sans-serif; font-size: 12px; line-height: 17px">{"Drag the note where it goes, or use the arrow keys. Tap it to write." if phone else "Arrow keys move the note. Enter writes it. Escape takes it away."}</div>')
    selbar = sec('am.selBar', f'<div role="toolbar" aria-label="Selected words" style="position: absolute; top: {"35.5%" if phone else "13.4%"}; {"left: 2%; right: 2%" if phone else "left: 33%"}; z-index: 4; display: flex; gap: 2px; padding: 4px; '
                 f'border: 1px solid var(--border); border-radius: 10px; background: var(--card); box-shadow: 0 8px 24px rgba(0,0,0,0.18); font-family: system-ui, sans-serif">'
                 + btn('Highlight', 'sel.hl', phone, 'ghost', 'highlighter') + btn('Highlight and add a note', 'sel.hlNote', phone, 'ghost', 'notes') + '</div>')
    card = '' if phone else sec('ns.any', f'<section role="dialog" aria-label="{h("nc.title")}" style="position: absolute; top: 31.5%; right: 5%; z-index: 5; width: 300px; padding: 12px 14px; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; '
                                          f'border: 1px solid var(--border); border-radius: 10px; background: var(--card); color: var(--fg); box-shadow: 0 12px 32px rgba(0,0,0,0.18); font-family: system-ui, sans-serif">{note_card(False)}</section>')
    layer = own + shared + sec('tl.draw', drawing) + moving + selbar + card
    return f'<div style="position: relative; width: {"100%" if phone else "620px"}; margin: 0 auto; flex-shrink: 0">{pg}{layer}</div>'

def note_card(phone):
    """A note's card: the reader's own (view, edit, not saved yet, refused) or one shared with them (read only)."""
    close = icon_btn('x', 'Close the note', 'ns.close', phone)
    head = frow(f'<span style="display: inline-flex; align-items: center; gap: 8px; min-width: 0">{sec("nc.own", swatch("nc.sw", 12))}{sec("nc.isShared", initials("MK"))}{strong(h("nc.title"))}</span>', close, between=True, wrap=False)
    quote = sec('nc.hasQuote', f'<p style="margin: 0; padding-inline-start: 8px; border-inline-start: 3px solid #f9a8d4; font-size: 13px; line-height: 19px; color: var(--text-2)">“{h("nc.quote")}”</p>')
    text = f'<p style="margin: 0; font-size: 14px; line-height: 20px; white-space: pre-wrap">{h("nc.text")}</p>'
    aud = f'<span style="display: flex; align-items: flex-start; gap: 6px; font-size: 12px; color: var(--muted-fg)">{svg(I["lock"], 13, " style=\"flex-shrink: 0; margin-top: 1px\"")}<span>{h("nc.aud")}</span></span>'
    acts = f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{btn("Edit", "ns.edit", phone, "outline", "pencil")}{btn("Share", "ns.share", phone, "outline", "share")}{btn("Delete", "ns.del", phone, "danger", "trash")}</div>'
    view = sec('ns.view', text + aud + acts)
    edit = sec('ns.editing', F('Your note', area(NOTE_TEXT, phone, 'nc-text', rows=3), phone, hint='At most 4,000 characters.', id_='nc-text')
               + f'<div style="display: flex; flex-direction: column; gap: 4px"><span style="font-size: 14px; font-weight: 500">Colour</span>{colour_items(True)}</div>'
               + f'<div style="display: flex; gap: 8px; {"flex-direction: column" if phone else "justify-content: flex-end"}">{btn("Cancel", "ns.open", phone) if not phone else ""}{btn("Save", "ns.save", phone, "primary")}{btn("Cancel", "ns.open", phone) if phone else ""}</div>')
    unsaved = sec('ns.unsaved', text + f'<p role="status" style="margin: 0; display: flex; gap: 6px; align-items: flex-start; font-size: 13px; color: var(--warn-fg)">{svg(I["clock"], 14, " style=\"flex-shrink: 0; margin-top: 2px\"")}<span>Not saved yet. We will keep trying.</span></p>'
                  + muted('Your note is kept on this page until it is saved. If you close the book first, it is lost.', 12))
    refused = sec('ns.rejected', f'<div role="alert" style="display: flex; gap: 8px; padding: 8px 10px; border: 1px solid var(--danger-border); border-radius: 8px; background: var(--danger-bg); color: var(--danger-fg); font-size: 13px; line-height: 18px">'
                  f'{svg(I["alert"], 14, " style=\"flex-shrink: 0; margin-top: 2px\"")}<span>This note could not be saved: the page is no longer in your book.</span></div>' + text
                  + f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{btn("Copy the text", "ns.copy", phone, "outline", "copy")}{btn("Discard", "ns.close", phone, "danger")}</div>')
    other = sec('ns.shared', text + muted(f'Shared with you on 17 Nov 2026. Only Mahmud Karim can change it.', 12))
    return head + quote + view + edit + unsaved + refused + other
def phone_note_sheet():
    return sec('ns.any', f'<button type="button" tabIndex="-1" aria-label="Close the note" onClick="{h("ns.close")}" style="position: absolute; top: 0; right: 0; bottom: 0; left: 0; z-index: 10; border: 0; padding: 0; background: rgba(0,0,0,0.4)"></button>'
               f'<section role="dialog" aria-label="{h("nc.title")}" style="position: absolute; left: 0; right: 0; bottom: 0; z-index: 11; display: flex; flex-direction: column; gap: 10px; padding: 8px 16px 16px; border-radius: 16px 16px 0 0; background: var(--card); box-shadow: 0 -8px 32px rgba(0,0,0,0.2)">'
               f'<span aria-hidden="true" style="align-self: center; width: 40px; height: 4px; border-radius: 2px; background: var(--chip)"></span>{note_card(True)}</section>')

# ================================================================ A3: the Notes panel
def mark_row(phone, pfx):
    inner = (f'<span style="display: flex; align-items: center; gap: 6px; font-size: 13px">{swatch(pfx + ".sw", 10)}<span style="font-weight: 600">{h(pfx + ".kind")}</span>'
             f'<span style="color: var(--muted-fg)">{h(pfx + ".where")}</span>' + sec(pfx + '.hasChip', '<span style="' + h(pfx + '.chipSt') + '">' + h(pfx + '.chip') + '</span>') + '</span>'
             + sec(pfx + '.hasQuote', f'<span style="font-size: 13px; line-height: 19px; color: var(--text-2)">“{h(pfx + ".quote")}”</span>')
             + sec(pfx + '.hasText', f'<span style="font-size: 14px; line-height: 20px">{h(pfx + ".text")}</span>'))
    return list_btn(phone, inner, pfx + '.pick')
def group_list(phone, hole, label):
    return (f'<div aria-label="{label}" style="display: flex; flex-direction: column; gap: 12px"><sc-for list="{h(hole)}" as="g" hint-placeholder-count="3"><section aria-label="{h("g.head")}" style="display: flex; flex-direction: column; gap: 2px">'
            f'<h3 style="margin: 0; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--muted-fg)">{h("g.head")}</h3>'
            f'<ul style="list-style: none; margin: 0 -8px; padding: 0; display: flex; flex-direction: column; gap: 2px"><sc-for list="{h("g.rows")}" as="r" hint-placeholder-count="2"><li>{mark_row(phone, "r")}</li></sc-for></ul></section></sc-for></div>')
def p_notes(phone):
    privacy = callout(strong(PRIVATE, 13) + t(NO_ADMIN, 13, 'var(--text-2)'), 'muted', 'lock')
    tabs = (f'<div role="tablist" aria-label="Notes" style="display: flex; gap: 16px; border-bottom: 1px solid var(--border)">'
            f'<sc-for list="{h("ntabs")}" as="tb" hint-placeholder-count="3"><button type="button" role="tab" aria-selected="{h("tb.aria")}" onClick="{h("tb.pick")}" style="{h("tb.style")}">{h("tb.label")}</button></sc-for></div>')
    mine = sec('nt.version', fcol(h3('On this version'), sec('nl.hasMine', group_list(phone, 'nl.mine', 'Your notes')),
                                 sec('nl.noMine', empty('No notes yet. Select text to highlight it, or choose Note or Draw.', phone)),
                                 sec('nl.hasMine', muted('Choose a note to go to its page. Marks follow their paper into newer versions while the paper is unchanged.', 12)), gap=8))
    switch = (f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; {"min-height: 44px" if phone else ""}"><span id="nt-sw" style="font-size: 14px">Show notes shared with me on the pages</span>'
              f'<button type="button" role="switch" aria-checked="{h("sw.on")}" aria-labelledby="nt-sw" onClick="{h("sw.toggle")}" style="position: relative; flex-shrink: 0; width: 36px; height: 20px; border: 0; padding: 0; border-radius: 10px; cursor: pointer; {h("sw.track")}">'
              f'<span aria-hidden="true" style="position: absolute; top: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,0.3); {h("sw.knob")}"></span></button></div>')
    shared = sec('nt.shared', fcol(h3('Shared with me'), switch, sec('sw.offLine', muted('Shared notes are hidden on the pages. They are still listed here.', 12)),
                                   sec('nl.hasShared', group_list(phone, 'nl.shared', 'Notes shared with you')),
                                   sec('nl.noShared', empty(h('nl.noSharedLine'), phone)),
                                   muted('Each note is seen only by the person who wrote it and the people they shared it with. Someone who declares an interest in an item stops seeing the notes on it.', 12), gap=8))
    else_row = (f'<li style="display: flex; flex-direction: column; gap: 6px; padding: 8px 0; border-top: 1px solid var(--hover)">'
                f'<span style="display: flex; align-items: center; gap: 6px; font-size: 13px">{swatch("e.sw", 10)}<span style="font-weight: 600">{h("e.kind")}</span><span style="color: var(--muted-fg)">{h("e.where")}</span></span>'
                f'<span style="font-size: 14px; line-height: 20px">{h("e.text")}</span><span>{btn(h("e.open"), "e.pick", phone, "outline", "history")}</span></li>')
    earlier = sec('nt.earlier', fcol(h3('On an earlier version'),
                                     t('These marks were made on a paper that has since been replaced, or on the cover or contents. They stay with the version they were made on.', 13, 'var(--text-2)'),
                                     sec('nl.hasElse', f'<ul aria-label="On an earlier version" style="list-style: none; margin: 0; padding: 0"><sc-for list="{h("nl.else")}" as="e" hint-placeholder-count="1">{else_row}</sc-for></ul>'),
                                     sec('nl.noElse', empty('Every one of your marks is in this version.', phone)), gap=8))
    return fcol(privacy, tabs, mine, shared, earlier, gap=12)

# ================================================================ A4, A6: dialogs
def note_preview(phone):
    return (f'<div style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle)">'
            f'<span style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted-fg)"><span aria-hidden="true" style="width: 10px; height: 10px; border-radius: 3px; background: #fde68a; border: 1px solid #ca8a04"></span>Highlight · page 14 · item 5</span>'
            f'<span style="font-size: 13px; color: var(--text-2)">“{HL_QUOTE}”</span><span style="font-size: 14px">{HL_TEXT}</span></div>')
def d_share(phone, shared=False):
    people = ''.join(check(n, shared and n == 'Mahmud Karim', phone, hint=sub) for n, sub in READERS)
    who = (f'<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: {"2px" if phone else "8px"}"><legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500">Who can see this note</legend>'
           + check('The secretary', shared, phone, hint='Nasrin Akter now, and whoever is secretary later.')
           + f'<span style="margin-top: 6px; font-size: 12px; font-weight: 600; color: var(--muted-fg)">People who read this book</span>{people}</fieldset>')
    state = (callout(strong('Shared with Mahmud Karim and the secretary.'), 'info', 'users') if shared
             else callout(strong('Only you can see this note until you share it.'), 'muted', 'lock'))
    after = fcol(muted('They are told that you shared a note with them, not what it says.', 12),
                 muted('If you declare an interest in this item, the people you shared it with stop seeing it. Anyone who declares an interest in it stops seeing it too.', 12),
                 muted('Administrators never see notes, shared or not.', 12), gap=4)
    return '\n'.join([note_preview(phone), state, who, after])
def d_not_shareable(phone):
    return fcol(t('Those pages are made for each reader, so they are not the same in another person’s book. The note stays yours, on this version.', 14, 'var(--text-2)'),
                muted('Notes on the papers can be shared.', 13), gap=8)
def d_delete(phone):
    return fcol(t(f'“{NOTE_TEXT}”', 14, 'var(--text-2)'),
                t('Its words are removed for good, also from your other devices. This cannot be undone.', 14), gap=8)
def d_print_notes(phone):
    body = d_print(phone).replace('fe.print_from', 'fe.printWithNotes_from')
    notes = (check('Include my notes', False, phone, hint='Your marks are drawn on the pages, and a last page, “My notes”, lists what your notes say. Notes shared with you are not printed.')
             + details('What the last page looks like', f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px solid var(--border); border-radius: 6px; background: #fff; color: #111827; font-family: Georgia, serif; font-size: 12px; line-height: 17px">'
                       f'<span style="font-family: system-ui, sans-serif; font-size: 9px; color: #6b7280; text-align: center">Farhana Rahman · {COMMITTEE} · Revision 2 · 17 Nov 2026 · Copy 7Q4KM2XR</span>'
                       f'<strong style="font-size: 14px">My notes</strong><span>1 · page 14 · “{HL_QUOTE}”: {HL_TEXT}</span><span>2 · page 14 · {NOTE_TEXT}</span></div>'))
    tgt = '<div role="note" style="display: flex; gap: 10px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--subtle)'
    assert body.count(tgt) == 1 and body.count('Printing is recorded.</strong>') == 1
    return body.replace(tgt, notes + tgt, 1) \
        .replace('Printing is recorded.</strong>', 'Printing is recorded, and so is whether your notes were included.</strong>', 1)
def d_download_notes(phone):
    return fcol(t('We prepare your copy of revision 2 with your 5 notes in it, as comments that PDF readers show.', 14),
                fcol(t(ok_line('Your name is on every page. Downloading is recorded.', 'user', 'info'), 14), t(ok_line('It can take a minute for a long book. Keep reading: this page tells you when it is ready.', 'clock', 'info'), 14),
                     t(ok_line('The prepared file is deleted once you download it, or after an hour.', 'trash', 'info'), 14), gap=6),
                muted('Only your own notes are included, not notes shared with you.', 12), gap=12)
A_DIALOGS = {
    'printWithNotes': dict(VIEWER_DIALOGS['print'], body=d_print_notes),
    'printing': VIEWER_DIALOGS['printing'], 'notAllowed': VIEWER_DIALOGS['notAllowed'],
    'share': dict(title='Share this note', lead='', body=d_share, ok='Share', wide=True, refuse='Shirin Akter no longer reads this book. Untick her and try again.', toast='Note shared with Mahmud Karim and the secretary. They have been told.'),
    'shareShared': dict(title='Share this note', lead='', body=lambda phone: d_share(phone, True), ok='Save', wide=True, second=('Stop sharing', 'stopSharing'), refuse='Shirin Akter no longer reads this book. Untick her and try again.', toast='Sharing changed. Mahmud Karim and the secretary still see it.'),
    'notShareable': dict(title='This note cannot be shared', lead='Notes on cover and contents pages cannot be shared.', body=d_not_shareable, ok='Close', solo=True),
    'deleteNote': dict(title='Delete this note?', lead='', body=d_delete, ok='Delete', danger=True, toast='Note deleted.'),
    'downloadNotes': dict(title='Download with my notes', lead='', body=d_download_notes, ok='Prepare the file', refuse='You have prepared 10 files in the last hour. Try again later.', toast='Preparing your copy with notes. You can keep reading.'),
}

# ================================================================ the export band (the background job), under the bar
def export_band(phone):
    def band(key, tone, icon_html, html, action=''):
        return sec('ex.' + key, f'<div role="status" style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 8px 12px; padding: 8px {"12px" if phone else "16px"}; border-bottom: 1px solid var(--{tone}-border); background: var(--{tone}-bg); color: var(--fg); font-size: 14px">'
                   f'<span style="display: flex; align-items: flex-start; gap: 8px; flex: 1">{icon_html}<span>{html}</span></span>{action}</div>')
    ic = lambda name, tone: svg(I[name], 16, f' style="flex-shrink: 0; margin-top: 2px; color: var(--{tone}-fg)"')
    spin = '<span aria-hidden="true" style="flex-shrink: 0; width: 14px; height: 14px; margin-top: 2px; border-radius: 50%; border: 2px solid var(--info-border); border-top-color: var(--info-fg)"></span>'
    dismiss = lambda: icon_btn('x', 'Dismiss', 'ex.dismiss', phone)
    return (band('preparing', 'info', spin, strong('Preparing your copy with notes…') + ' ' + t('You can keep reading. This page tells you when it is ready.', 13, 'var(--text-2)'))
            + band('ready', 'ok', ic('check', 'ok'), strong('Your copy with notes is ready.') + ' ' + t(f'<span style="{MONO}; font-size: 12px">board-book-revision-2-notes.pdf</span> is deleted once you download it, or at 16:20.', 13, 'var(--text-2)'),
                   f'<span style="display: flex; gap: 8px">{btn("Download", "ex.get", phone, "primary", "download")}</span>')
            + band('expired', 'warn', ic('clock', 'warn'), strong('The prepared file was deleted after an hour.') + ' ' + t('Prepare it again when you need it.', 13, 'var(--text-2)'),
                   f'<span style="display: flex; gap: 8px">{btn("Prepare it again", "op.downloadNotes", phone)}{dismiss()}</span>')
            + band('failed', 'danger', ic('alert', 'danger'), strong('Your copy with notes could not be prepared.') + ' ' + t('Nothing was downloaded.', 13, 'var(--text-2)'),
                   f'<span style="display: flex; gap: 8px">{btn("Try again", "op.downloadNotes", phone)}{dismiss()}</span>'))

# ================================================================ phones: the ⋯ sheet gains the tools and Download with my notes
def more_row(label, click, icon):
    return (f'<button type="button" class="ghost" onClick="{h(click)}" style="display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 0 4px; border: 0; border-top: 1px solid var(--hover); background: transparent; color: var(--fg); font-size: 15px; text-align: left">'
            f'{svg(I[icon], 18, " style=\"color: var(--text-2)\"")}{label}</button>')

# ================================================================ the whole viewer with the annotations
def ext_for(phone, board, top=''):
    e = dict(page=a_page, notices=export_band(phone), top=new_line(board) + top,
             panels=sec('pn.notes', sheet_or_side('Notes', p_notes(phone), phone, 'bv-nt')))
    if phone:
        e.update(phone_bar=ibtn('notes', 'Notes', 'tg.notes', True, expanded='pn.notesAria'),
                 more_rows=more_row('Highlight', 'tl.go.highlight', 'highlighter') + more_row('Add a note', 'tl.go.note', 'sticky') + more_row('Draw', 'tl.go.draw', 'penline'),
                 more_out=sec('can.download', more_row('Download with my notes', 'op.downloadNotes', 'download')),
                 float=phone_tool_strip() + phone_note_sheet())
    else:
        e.update(bar_panels=ibtn('notes', 'Notes', 'tg.notes', False, expanded='pn.notesAria', bg='pn.notesBg'), download=download_menu(), under_bar=tool_row())
    return e
HIT_END = '{{hit.after}}…</span></button></li>'
def a_viewer(phone, board):
    html = viewer(phone, board, ext_for(phone, board, TOPS.get(board, '')))
    assert html.count(HIT_END) == 1
    hl = sec('hit.on', f'<span style="display: flex; padding: 2px 8px 6px">{btn("Highlight this", "hit.hl", phone, "outline", "highlighter")}</span>')
    return html.replace(HIT_END, HIT_END[:-5] + hl + '</li>')
def board_note(text): return f'<div style="margin-top: 6px">{muted(text, 12)}</div>'
TOPS = {'A3': board_note('The notice “Mahmud Karim shared notes with you on the board book for Management Credit Committee” opens the book here, at the Notes panel (<code style="' + MONO + '">?copy=mine&amp;panel=notes</code>).')}

for _a in ("const PANELS = ['bookmarks', 'changes', 'search', 'info'];", menus_js(['versions', 'more']), dialogs_js(VIEWER_DIALOGS)): assert VIEWER_JS.count(_a) == 1, _a
A_JS = (VIEWER_JS.replace("const PANELS = ['bookmarks', 'changes', 'search', 'info'];", "const PANELS = ['bookmarks', 'changes', 'search', 'info', 'notes'];")
        .replace(menus_js(['versions', 'more']), menus_js(['versions', 'more', 'colour', 'download']))
        .replace(dialogs_js(VIEWER_DIALOGS), dialogs_js(A_DIALOGS))) + r"""
    // ---------------------------------------------------------------- E04: tools, marks, the note's card, the Notes panel, the export job
    const COLOURS = """ + json.dumps(COLOURS) + r""";
    const tk = st.tool !== undefined ? st.tool : (this.props.tool || 'read');
    const live = S.reading && !earlier;
    const TOOLNAME = { highlight: 'Highlight', note: 'Note', draw: 'Draw' };
    const TOOLHINT = PHONE ? { highlight: 'Select words to highlight them.', note: 'Tap where the note goes.', draw: 'Draw with your finger or a pen.' }
      : { highlight: 'Select words on the page to highlight them. Escape goes back to Read.', note: 'Click where the note goes, or add it from the keyboard.', draw: 'Draw with a pen, mouse or finger. Drawing needs a pointer: from the keyboard, add a note instead.' };
    const tl = { go: {}, active: S.reading && !!TOOLNAME[tk], reading: S.reading && !TOOLNAME[tk], name: TOOLNAME[tk] || '', hint: TOOLHINT[tk] || '', note: S.reading && tk === 'note', draw: S.reading && tk === 'draw',
      undo: () => this.setState({ toast: 'Last stroke undone.' }) };
    ['read', 'highlight', 'note', 'draw'].forEach((k) => { const on = k === tk || (k === 'read' && tk === 'selected'); tl[k + 'Aria'] = on ? 'true' : 'false'; tl[k + 'Bg'] = on ? 'var(--active)' : 'transparent';
      tl.go[k] = () => this.setState({ tool: k, menu: '', note: 'none' }); });
    const ck = st.colour || (tk === 'draw' ? 'BLUE' : (tk === 'note' ? 'GREEN' : 'YELLOW'));
    const cur = COLOURS.find((c) => c[0] === ck) || COLOURS[0];
    const cols = COLOURS.map(([k, name, fill, ink]) => { const off = k === 'BLACK' && tk === 'highlight'; const on = k === ck;
      return { name: name, hint: off ? 'Not for highlights' : '', checked: on ? 'true' : 'false', off: off ? 'true' : 'false', on: on, rowStyle: off ? 'opacity: 0.5; cursor: not-allowed' : '',
        dot: 'display: inline-block; width: ' + (PHONE ? '26px; height: 26px' : '14px; height: 14px') + '; border-radius: 50%; background: ' + (tk === 'draw' ? ink : fill) + '; border: 1.5px solid ' + ink + (on && PHONE ? '; box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--fg)' : '') + (off ? '; opacity: 0.4' : ''),
        pick: () => { if (!off) this.setState({ colour: k, menu: '' }); } }; });
    // marks: own (highlight with a note, a note, a drawing), and one highlight Mahmud Karim shared with Farhana
    const mkk = this.props.marks || 'ownAndShared';
    const showShared = st.showShared !== undefined ? st.showShared : true;
    const am = { showOwn: live && mkk !== 'none', showShared: live && mkk === 'ownAndShared' && showShared, selBar: live && tk === 'selected' };
    am.own = am.showOwn ? 'background: #fde68a; box-decoration-break: clone; -webkit-box-decoration-break: clone; padding: 1px 0; border-radius: 2px' : '';
    am.sel = am.selBar ? 'background: rgba(37, 99, 235, 0.28); padding: 1px 0' : '';
    am.shared = am.showShared ? 'background: #fce7f3; outline: 1.5px dashed #db2777; outline-offset: 1px; border-radius: 2px' : '';
    // the note's card
    const nk = st.note !== undefined ? st.note : (this.props.noteState || 'none');
    const ns = {}; ['popover', 'shared', 'editing', 'moving', 'unsaved', 'rejected'].forEach((k) => { ns[k] = live && nk === k; });
    ns.view = ns.popover; ns.any = ns.popover || ns.shared || ns.editing || ns.unsaved || ns.rejected;
    Object.assign(ns, { open: () => this.setState({ note: 'popover', menu: '' }), openShared: () => this.setState({ note: 'shared', menu: '' }), close: () => this.setState({ note: 'none' }),
      edit: () => this.setState({ note: 'editing' }), save: () => this.setState({ note: 'popover', toast: 'Note saved.' }), share: () => this.setState({ dlg: 'share', err: 'none' }),
      del: () => this.setState({ dlg: 'deleteNote', err: 'none' }), copy: () => this.setState({ toast: 'The text is copied.' }) });
    const nc = ns.shared ? { title: 'Mahmud Karim · page 14', own: false, isShared: true, hasQuote: true, quote: '""" + SH_QUOTE + r"""', text: '""" + SH_TEXT + r"""', aud: '', sw: '' }
      : { title: 'Your note · page 14', own: true, isShared: false, hasQuote: false, quote: '', text: '""" + NOTE_TEXT + r"""', aud: 'Only you can see this note.', sw: 'background: #bbf7d0; border: 1.5px solid #16a34a' };
    // keyboard path: a search result offers Highlight this; Add a note to this page places a note at the top right
    sr.hits.forEach((x, i) => { x.on = x.cur === 'true'; x.hl = () => this.setState({ toast: 'Highlight added on page ' + x.page + '.' }); });
    const kb = { place: () => this.setState({ note: 'moving', tool: 'read' }) };
    const sel = { hl: () => this.setState({ tool: 'read', toast: 'Highlight added on page 14.' }), hlNote: () => this.setState({ tool: 'read', note: 'editing' }) };
    // the Notes panel
    const ntk0 = this.props.notesTab || 'version'; const emptyAll = ntk0 === 'empty';
    const ntk = st.notesTab || (emptyAll ? 'version' : ntk0);
    const unsavedRow = ns.unsaved; const refusedRow = ns.rejected;
    const chipStyle = (tone) => 'display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border-radius: 6px; font-size: 11px; font-weight: 500; white-space: nowrap; '
      + (tone === 'neutral' ? 'border: 1px solid var(--border); background: var(--muted); color: var(--text-2)' : 'border: 1px solid var(--' + tone + '-border); background: var(--' + tone + '-bg); color: var(--' + tone + '-fg)');
    const col = (k) => { const c = COLOURS.find((x) => x[0] === k); return 'background: ' + c[2] + '; border: 1px solid ' + c[3]; };
    const row = (page, kind, colour, quote, text, chip, tone, byAuthor) => ({ kind: kind, where: byAuthor ? 'page ' + page : '', sw: col(colour), quote: quote, hasQuote: !!quote, text: text, hasText: !!text, chip: chip || '', hasChip: !!chip,
      chipSt: chipStyle(tone || 'neutral'), pick: () => this.setState({ at: page, menu: '' }) });
    const MINE = earlier ? [{ head: 'Page 2 · Contents', rows: [row(2, 'Note', 'YELLOW', '', 'Ask the secretary for the September stock statements.', 'Not shareable')] }]
      : [{ head: 'Page 11 · Action taken report', rows: [row(11, 'Highlight', 'YELLOW', 'overdue amount of BDT 4,200,000 cleared on 30 October', '')] },
         { head: 'Page 14 · Credit memo CR/2026/0142', rows: [row(14, 'Highlight', 'YELLOW', '""" + HL_QUOTE + r"""', '""" + HL_TEXT + r"""', 'Shared', 'info'),
             row(14, 'Note', 'GREEN', '', '""" + NOTE_TEXT + r"""', unsavedRow ? 'Not saved yet' : (refusedRow ? 'Not saved' : ''), unsavedRow ? 'warn' : 'danger'), row(14, 'Drawing', 'BLUE', '', '')] },
         { head: 'Page 28 · Valuation report: Meghna Agro warehouse', rows: [row(28, 'Highlight', 'GREEN', 'the warehouse owned by Meghna Agro was inspected on 2 November', '')] }];
    const SHARED = earlier ? [] : [{ head: 'Mahmud Karim', rows: [row(14, 'Highlight', 'PINK', '""" + SH_QUOTE + r"""', '""" + SH_TEXT + r"""', 'Shared 17 Nov', 'neutral', true)] },
      { head: 'Nasrin Akter, secretary', rows: [row(36, 'Note', 'BLUE', '', 'The October figures were corrected on 16 Nov. This page has the new ones.', 'Shared 17 Nov', 'neutral', true)] }];
    const ELSE = earlier ? [] : [{ kind: 'Note', where: 'revision 1 · Contents, page 2', sw: col('YELLOW'), text: 'Ask the secretary for the September stock statements.', open: 'Open revision 1',
      pick: () => this.setState({ state: 'earlier', at: 2, panel: 'notes', notesTab: 'version' }) }];
    const mine = emptyAll ? [] : MINE, shared = emptyAll ? [] : SHARED, els = emptyAll ? [] : ELSE;
    const count = (gs) => gs.reduce((n, g) => n + g.rows.length, 0);
    const nl = { mine: mine, hasMine: mine.length > 0, noMine: mine.length === 0, shared: shared, hasShared: shared.length > 0, noShared: shared.length === 0,
      noSharedLine: earlier ? 'Notes shared with you are shown in your current version only.' : 'No one has shared a note with you in this book.', else: els, hasElse: els.length > 0, noElse: els.length === 0 };
    const ntabs = mkTabs([['version', 'Mine (' + count(mine) + ')'], ['shared', 'Shared with me (' + count(shared) + ')'], ['earlier', 'Earlier (' + els.length + ')']], ntk, 'notesTab')
      .map((x) => Object.assign(x, { style: x.style.replace('padding: 0 2px', 'padding: 0 1px').replace('font-size: 14px', 'font-size: 13px').replace(/height: 36px; padding: 0 14px/, 'height: 36px; padding: 0 12px') }));
    const nt = { version: ntk === 'version', shared: ntk === 'shared', earlier: ntk === 'earlier' };
    const sw = { on: showShared ? 'true' : 'false', track: 'background: ' + (showShared ? 'var(--primary)' : 'var(--chip)'), knob: showShared ? 'left: 18px' : 'left: 2px', offLine: !showShared,
      toggle: () => this.setState({ showShared: !showShared }) };
    // download with my notes: a background job; the file is kept until downloaded, or for an hour
    const exk = st.exportState || this.props.exportState || 'none';
    const ex = {}; ['preparing', 'ready', 'expired', 'failed'].forEach((k) => { ex[k] = live && exk === k; });
    Object.assign(ex, { get: () => this.setState({ exportState: 'none', toast: 'Downloading board-book-revision-2-notes.pdf. The download is recorded. The prepared file is now deleted.' }), dismiss: () => this.setState({ exportState: 'none' }) });
    op.print = op.printWithNotes;
    sb.printWithNotes = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: 'printing', err: 'none' }); };
    sb.downloadNotes = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', exportState: 'preparing', menu: '' }); };
    const SAY = { moving: 'New note at the top right of page 14. Use the arrow keys to move it, then press Enter to write it.', unsaved: 'Not saved yet. We will keep trying.', rejected: 'This note could not be saved: the page is no longer in your book.' };
    Object.assign(vals, { tl: tl, cols: cols, colName: cur[1], colDot: 'display: inline-block; width: 14px; height: 14px; border-radius: 50%; background: ' + (tk === 'draw' ? cur[3] : cur[2]) + '; border: 1.5px solid ' + cur[3],
      inkHex: cur[3], am: am, ns: ns, nc: nc, kb: kb, sel: sel, nl: nl, ntabs: ntabs, nt: nt, sw: sw, ex: ex,
      stopSharing: () => this.setState({ dlg: '', toast: 'You stopped sharing this note. Only you can see it now.' }),
      said: SAY[nk] && live ? SAY[nk] : vals.said });
"""

def a_props(state='ready', panel='none', dialog='none', policy='print', tool='read', marks='ownAndShared', notesTab='version', noteState='none', exportState='none'):
    dp = dlg_props(A_DIALOGS).replace('"default":"none"},"error"', f'"default":"{dialog}"}},"error"', 1)
    return ('"state":{"editor":"enum","options":["opening","preparing","ready","newer","earlier","idleClosed","notAvailable","signedOut"],"default":"' + state + '"},'
            '"panel":{"editor":"enum","options":["none","bookmarks","changes","search","info","notes"],"default":"' + panel + '"},'
            '"policy":{"editor":"enum","options":["readOnly","print","download"],"default":"' + policy + '"},'
            '"searchState":{"editor":"enum","options":["results","many","none"],"default":"results"},'
            '"tool":{"editor":"enum","options":["read","selected","highlight","note","draw"],"default":"' + tool + '"},'
            '"marks":{"editor":"enum","options":["none","own","ownAndShared"],"default":"' + marks + '"},'
            '"notesTab":{"editor":"enum","options":["version","shared","earlier","empty"],"default":"' + notesTab + '"},'
            '"noteState":{"editor":"enum","options":["none","popover","shared","editing","moving","unsaved","rejected"],"default":"' + noteState + '"},'
            '"exportState":{"editor":"enum","options":["none","preparing","ready","expired","failed"],"default":"' + exportState + '"},' + dp)

# ================================================================ build
VIEWERS = [  # board, canvas title, boards (A-numbers), defaults
    ('BookNotes', 'Board book notes: the tools and the marks on the page (A1, A2)', 'A1, A2', dict(noteState='popover')),
    ('BookNotesPanel', 'Board book notes: the Notes panel (A3)', 'A3', dict(panel='notes')),
    ('BookNoteShare', 'Board book notes: sharing and deleting a note (A4)', 'A4', dict(dialog='share')),
    ('BookNotesPrint', 'Board book notes: print and download with my notes (A6)', 'A6', dict(policy='download', exportState='preparing')),
    ('BookNotesStates', 'Board book notes: the keyboard path and the states (A5, A7)', 'A5, A7', dict(tool='note', noteState='moving')),
]
BOARDS = [(n, ti, 900, 'bk' + n + 'Title') for n, ti, _, _ in VIEWERS]
NOTE = (
    'Board book notes (Phase 5 E04), annotations in the secure book viewer: what is designed here, for the owner’s review before E04 T5 and T6 are built\n\n'
    '• A1, A2 BookNotes: the viewer’s bar gains Read, Highlight, Note, Draw and a colour (six colours; no black highlights). Selecting words in Read offers Highlight and Highlight and add a note. On the page: highlights in their colour, a note’s marker that opens its card (Edit, Share, Delete), drawings, and notes shared with the reader in a dashed outline with the author’s initials, read only. Phones: Notes in the bar, the tools in ⋯, a tool strip at the bottom, the card as a sheet.\n'
    '• A3 BookNotesPanel: a Notes panel beside Bookmarks, What changed and Search: Mine (by page), Shared with me (by author, with “Show notes shared with me on the pages”), Earlier (marks that stay on the version they were made on, with Open revision 1). It opens with “Only you see your notes unless you share one. Administrators never see them …”.\n'
    '• A4 BookNoteShare: Share this note: the secretary and the people who read this book, “Only you can see this note until you share it.”, then “Shared with Mahmud Karim and the secretary.” with Stop sharing; “This note cannot be shared” for cover and contents pages; Delete this note? (its words are removed for good).\n'
    '• A6 BookNotesPrint: Print gains “Include my notes” (the marks on the pages and a last page, My notes). Under Print and download, Download becomes a menu with Download with my notes: a file prepared for the reader in the background (preparing, ready, deleted after an hour, failed).\n'
    '• A5, A7 BookNotesStates: the keyboard path (Highlight this on a search result, Add a note to this page, the arrow keys move a new note) and the states: no notes yet, not saved yet, refused.\n'
    '• Tweaks on all five: `tool`, `marks`, `panel` (… notes), `notesTab`, `noteState`, `exportState`, `policy`, `state`, `dialog` (share, shareShared, notShareable, deleteNote, printWithNotes, downloadNotes …), `error`. Questions for the owner are in NOTES.md, “Annotations (Phase 5 E04)”.')

if __name__ == '__main__':
    for phone in (False, True):
        sfx = P(phone)
        for name, _title, board, defaults in VIEWERS:
            page(f'{name}{sfx}.dc.html', 'Board book · MCC 12/2026', 'Meetings', f'MyMeetings{sfx}.dc.html', phone, a_viewer(phone, board),
                 all_dialogs(A_DIALOGS, phone), a_props(**defaults), A_JS, 900)

    c = proj / 'canvas.json'; d = json.loads(c.read_text())
    mine = tuple(b for b, *_ in BOARDS)
    for k in [k for k in d['boards'] if k.startswith(mine)]: del d['boards'][k]  # placed afresh below
    d['order'] = [k for k in d['order'] if not k.startswith(mine)]
    for *_, key in BOARDS: d['notes'].pop(key, None)
    last = max(v['y'] + v.get('h', 900) for k, v in d['boards'].items() if v.get('page') == 'committees' and not k.startswith(mine))
    y0 = last + 360  # rows are 360 apart; a row's title note sits 260 above its boards
    y = canvas_rows(d, 'committees', BOARDS, y0)
    d['notes'].setdefault('bookNotesNote', {'page': 'committees', 'x': 2030, 'y': y0, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
    d['notes']['bookNotesNote']['y'] = y0
    d['notes']['bookNotesNote']['text'] = NOTE
    if 'noteOrder' in d and 'bookNotesNote' not in d['noteOrder']: d['noteOrder'].append('bookNotesNote')
    c.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
    print('ok', y0, y)
