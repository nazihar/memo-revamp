"""Shared pieces for the Committees canvas page (committee, meeting, outcome and analytics pages).

These are work pages, seen by Farhana Rahman (Head of Credit, member of the Management Credit Committee), so their shell
is the user shell of the Approvals dashboard boards (her sidebar: Work with the committee items, Administration with
Overview and Audit), with the page's own item marked. kit.desk_pre / kit.phone_parts give the admin shell (Arif Rahman).
"""
import re
from kit import *

def _unmark_desk(s):
    return re.sub(r'<a href="#" class="nav-item" title="Dashboard" aria-current="page" style="([^"]*?); background: var\(--active\); font-weight: 500">',
                  r'<a href="Dashboard.dc.html" class="nav-item" title="Dashboard" style="\1">', s)

def user_pre(title, active=None, href=None):
    """Desktop user shell (sidebar + top bar) up to the content, with [active] marked in the sidebar (None: no item)."""
    t = (proj / 'Dashboard.dc.html').read_text()
    pre = _unmark_desk(t[:t.index('    <!-- Content -->\n') + len('    <!-- Content -->\n')])
    if active:
        pre = re.sub(rf'<a href="[^"]*" class="nav-item" title="{re.escape(active)}" style="([^"]*)">',
                     lambda m: f'<a href="{href}" class="nav-item" title="{active}" aria-current="page" style="{m.group(1)}; background: var(--active); font-weight: 500">', pre, count=1)
        assert pre.count('aria-current="page"') == 1, active
    return pre.replace('<title>Approvals dashboard</title>', f'<title>{title}</title>')

def user_phone_parts(title, active=None, href=None):
    """Phone user shell from the Approvals dashboard phone board: (head up to <main>, navigation drawer), [active] marked."""
    tp = (proj / 'DashboardPhone.dc.html').read_text()
    head = tp[:tp.index('  <main')].replace('<title>Approvals dashboard on a phone</title>', f'<title>{title}</title>')
    drawer = tp[tp.index('  <!-- Navigation drawer -->'):tp.index('<script type="text/x-dc"')]
    drawer = re.sub(r'<a href="#" class="nav-item" aria-current="page" style="([^"]*?); background: var\(--active\); font-weight: 500">',
                    r'<a href="DashboardPhone.dc.html" class="nav-item" style="\1">', drawer, count=1)
    if active:
        m = re.search(r'<a href="[^"]*" class="nav-item" style="([^"]*)">(\s*<svg[^>]*>(?:(?!</a>).)*?</svg>\s*\n\s*' + re.escape(active) + r'\s*\n)', drawer, flags=re.S)
        assert m, active
        drawer = drawer[:m.start()] + f'<a href="{href}" class="nav-item" style="{m.group(1)}; background: var(--active); font-weight: 500" aria-current="page">' + m.group(2) + drawer[m.end():]
    assert drawer.count('aria-current="page"') == (1 if active else 0)
    return head, drawer

# ================================================================ building blocks for the committee boards
I.update({
    'scroll': '<path d="M15 12h-5"></path><path d="M15 8h-5"></path><path d="M19 17V5a2 2 0 0 0-2-2H4"></path><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"></path>',
    'calplus': '<path d="M8 2v4"></path><path d="M16 2v4"></path><path d="M21 13V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8"></path><path d="M3 10h18"></path><path d="M16 19h6"></path><path d="M19 16v6"></path>',
    'download': '<path d="M12 15V3"></path><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><path d="m7 10 5 5 5-5"></path>',
    'tri': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path>',
    'dot': '<circle cx="12" cy="12" r="4" fill="currentColor"></circle>',
    'half': '<circle cx="12" cy="12" r="9"></circle><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"></path>',
    'printer': '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"></path><rect x="6" y="14" width="12" height="8" rx="1"></rect>',
    'info': '<circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path>',
    'send': '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"></path><path d="m21.854 2.147-10.94 10.939"></path>',
    'list': '<path d="M10 12h11"></path><path d="M10 18h11"></path><path d="M10 6h11"></path><path d="M4 10h2"></path><path d="M4 6h1v4"></path><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"></path>',
    'grip': '<circle cx="9" cy="12" r="1"></circle><circle cx="9" cy="5" r="1"></circle><circle cx="9" cy="19" r="1"></circle><circle cx="15" cy="12" r="1"></circle><circle cx="15" cy="5" r="1"></circle><circle cx="15" cy="19" r="1"></circle>',
    'lock': '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>',
    'clock': '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>',
    'eye': '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"></path><circle cx="12" cy="12" r="3"></circle>',
    'shield': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path><path d="m9 12 2 2 4-4"></path>',
    'coffee': '<path d="M10 2v2"></path><path d="M14 2v2"></path><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"></path><path d="M6 2v2"></path>',
    'external': '<path d="M15 3h6v6"></path><path d="M10 14 21 3"></path><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>',
    'inbox': '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path>',
})
H = lambda phone: '44px' if phone else '32px'

def btn(label, click=None, phone=False, kind='outline', icon=None, href=None, extra='', aria=''):
    """A button (or a link styled as one): outline, primary, ghost or danger (outline with red text)."""
    look = {'outline': 'border: 1px solid var(--border); background: var(--bg); color: var(--fg); box-shadow: 0 1px 2px rgba(0,0,0,0.05)',
            'danger': 'border: 1px solid var(--border); background: var(--bg); color: var(--danger-fg); box-shadow: 0 1px 2px rgba(0,0,0,0.05)',
            'primary': 'border: 0; background: var(--primary); color: var(--primary-fg)', 'ghost': 'border: 0; background: transparent; color: var(--fg)'}[kind]
    st = f'display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: {H(phone)}; padding: 0 12px; border-radius: 8px; font-size: {"15px" if phone else "13px"}; font-weight: 500; white-space: nowrap; text-decoration: none; cursor: pointer; {look}{extra}'
    inner = (svg(I[icon], 14) if icon else '') + label
    a = f' aria-label="{aria}"' if aria else ''
    if href: return f'<a href="{href}" class="{"ghost" if kind != "primary" else ""}"{a} style="{st}">{inner}</a>'
    c = f' onClick="{{{{{click}}}}}"' if click else ''
    return f'<button type="button" class="{"ghost" if kind != "primary" else ""}"{c}{a} style="{st}">{inner}</button>'

def badge(text, tone): return f'<span style="{CHIP}{TONES[tone]}">{text}</span>'
def muted(t, size=13): return f'<span style="font-size: {size}px; color: var(--muted-fg)">{t}</span>'

def row_menu(mid, label, items, phone):
    """A row's ⋯ menu: [items] are (label, hole to call, danger). A popover on desktop, a bottom sheet on phones."""
    trig = (f'<button type="button" class="ghost" aria-label="{label}" aria-haspopup="menu" aria-expanded="{{{{mo.{mid}}}}}" onClick="{{{{mt.{mid}}}}}" '
            f'style="display: inline-flex; align-items: center; justify-content: center; width: {"44px" if phone else "28px"}; height: {"44px" if phone else "28px"}; border: 0; border-radius: 6px; background: transparent; color: var(--text-3); cursor: pointer">{svg(I["dots"], 16)}</button>')
    if phone:
        rows = ''.join(f'<button type="button" class="ghost" onClick="{{{{{h}}}}}" style="display: flex; align-items: center; min-height: 52px; padding: 0 4px; border: 0; border-top: 1px solid var(--hover); background: transparent; font-size: 15px; text-align: left; color: {"var(--danger-fg)" if d else "var(--fg)"}">{l}</button>' for l, h, d in items)
        pop = (f'<sc-if value="{{{{mo.{mid}}}}}" hint-placeholder-val="{{{{false}}}}"><button type="button" tabIndex="-1" aria-label="Close" onClick="{{{{closeMenu}}}}" style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 20; border: 0; padding: 0; background: rgba(0,0,0,0.5)"></button>'
               f'<div role="dialog" aria-modal="true" aria-label="{label}" onKeyDown="{{{{menuKey}}}}" style="position: fixed; left: 0; right: 0; bottom: 0; z-index: 21; display: flex; flex-direction: column; padding: 8px 16px 16px; border-radius: 16px 16px 0 0; background: var(--card); box-shadow: 0 -8px 32px rgba(0,0,0,0.2); text-align: left">'
               f'<span aria-hidden="true" style="align-self: center; width: 40px; height: 4px; margin-bottom: 8px; border-radius: 2px; background: var(--chip)"></span><span style="margin: 0 4px 6px; font-size: 16px; font-weight: 600">{label}</span>{rows}'
               '<button type="button" onClick="{{closeMenu}}" style="margin-top: 8px; height: 44px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 15px; font-weight: 500">Close</button></div></sc-if>')
    else:
        rows = ''.join(f'<button type="button" role="menuitem" class="ghost" onClick="{{{{{h}}}}}" style="display: flex; align-items: center; width: 100%; height: 32px; padding: 0 8px; border: 0; border-radius: 6px; background: transparent; font-size: 14px; text-align: left; white-space: nowrap; cursor: pointer; color: {"var(--danger-fg)" if d else "var(--fg)"}">{l}</button>' for l, h, d in items)
        pop = (f'<sc-if value="{{{{mo.{mid}}}}}" hint-placeholder-val="{{{{false}}}}"><button type="button" tabIndex="-1" aria-label="Close menu" onClick="{{{{closeMenu}}}}" style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 6; border: 0; padding: 0; background: transparent; cursor: default"></button>'
               f'<div role="menu" aria-label="{label}" onKeyDown="{{{{menuKey}}}}" style="position: absolute; z-index: 7; top: 34px; right: 0; min-width: 210px; padding: 4px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 10px; background: var(--card); box-shadow: 0 8px 24px rgba(0,0,0,0.10); text-align: left">{rows}</div></sc-if>')
    return f'<span style="position: relative; display: inline-flex">{trig}{pop}</span>'

def tab_strip(label, phone, hole='tabs'):
    """Underlined section tabs on desktop, scrolling pills on phones; [hole] holds {label, aria, pick, style}."""
    if phone:
        return (f'<div role="tablist" aria-label="{label}" style="display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 0 -16px; padding: 0 16px">'
                f'<sc-for list="{{{{{hole}}}}}" as="tb" hint-placeholder-count="5"><button type="button" role="tab" aria-selected="{{{{tb.aria}}}}" onClick="{{{{tb.pick}}}}" style="{{{{tb.style}}}}">{{{{tb.label}}}}</button></sc-for></div>')
    return (f'<div role="tablist" aria-label="{label}" style="display: flex; gap: 20px; border-bottom: 1px solid var(--border)">'
            f'<sc-for list="{{{{{hole}}}}}" as="tb" hint-placeholder-count="5"><button type="button" role="tab" aria-selected="{{{{tb.aria}}}}" onClick="{{{{tb.pick}}}}" style="{{{{tb.style}}}}">{{{{tb.label}}}}</button></sc-for></div>')
TABS_JS = r"""
    // tabs: [id, label] → { label, aria, pick, style }; underline on desktop, pills on phones
    const mkTabs = (defs, cur, key, extra) => defs.map(([id, label]) => { const on = id === cur; const o = {}; o[key] = id; return { label: label, aria: on ? 'true' : 'false', pick: () => this.setState(Object.assign(o, { menu: '' }, extra || {})),
      style: PHONE ? 'flex-shrink: 0; display: inline-flex; align-items: center; height: 36px; padding: 0 14px; border-radius: 18px; font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; ' + (on ? 'border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)' : 'border: 1px solid var(--border); background: var(--bg); color: var(--text-2)')
                   : 'display: inline-flex; align-items: center; height: 40px; padding: 0 2px; margin-bottom: -1px; border: 0; border-bottom: 2px solid ' + (on ? 'var(--fg)' : 'transparent') + '; background: transparent; font-size: 14px; font-weight: 500; white-space: nowrap; cursor: pointer; color: ' + (on ? 'var(--fg)' : 'var(--muted-fg)') }; });
    const mkToggles = (defs, cur, key) => defs.map(([id, label]) => { const on = id === cur; const o = {}; o[key] = id; return { label: label, aria: on ? 'true' : 'false', pick: () => this.setState(o),
      style: 'display: inline-flex; align-items: center; height: ' + (PHONE ? '40px' : '30px') + '; padding: 0 12px; border-radius: 8px; font-size: 13px; font-weight: 500; white-space: nowrap; flex-shrink: 0; cursor: pointer; ' + (on ? 'border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)' : 'border: 1px solid var(--border); background: var(--bg); color: var(--fg)') }; });
"""
def toggles(label, hole, phone):
    """A row of pressed/unpressed buttons (a filter): [hole] holds {label, aria, pick, style}."""
    return (f'<div role="group" aria-label="{label}" style="display: flex; gap: 8px; {"overflow-x: auto; scrollbar-width: none" if phone else "flex-wrap: wrap"}">'
            f'<sc-for list="{{{{{hole}}}}}" as="tg" hint-placeholder-count="4"><button type="button" aria-pressed="{{{{tg.aria}}}}" onClick="{{{{tg.pick}}}}" style="{{{{tg.style}}}}">{{{{tg.label}}}}</button></sc-for></div>')

def table(caption, heads, rows, minw=760):
    """A table on a card. [heads]: (label, width or '', hidden); [rows]: lists of cell html (first cell is the row header)."""
    th = ''.join(f'<th scope="col" style="height: 40px; {TH}{"; padding-left: 16px" if i == 0 else ""}{"; width: " + w if w else ""}">' + (f'<span style="{SR}">{l}</span>' if hid else l) + '</th>' for i, (l, w, hid) in enumerate(heads))
    body = ''.join('<tr class="lrow" style="border-bottom: 1px solid var(--hover)">' + ''.join(
        (f'<th scope="row" style="padding: 10px 12px 10px 16px; text-align: left; font-weight: 400; vertical-align: top">{c}</th>' if i == 0 else f'<td style="padding: 10px 12px; vertical-align: top">{c}</td>') for i, c in enumerate(r)) + '</tr>' for r in rows)
    # menus in the rows open over the card's edge, so the card does not clip (desktop tables fit the board; phones use lists)
    return (f'<div style="{CARD}"><table style="width: 100%; min-width: {minw}px; border-collapse: collapse; font-size: 14px"><caption style="{SR}">{caption}</caption>'
            f'<thead><tr style="border-bottom: 1px solid var(--border)">{th}</tr></thead><tbody>{body}</tbody></table></div>')

def plist(label, items):
    """The phone version of a table: a full-width list of cards (each item is html)."""
    return (f'<ul aria-label="{label}" style="list-style: none; margin: 0 -16px; padding: 0; border-top: 1px solid var(--hover)">'
            + ''.join(f'<li style="display: flex; align-items: flex-start; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--hover)">{x}</li>' for x in items) + '</ul>')
def stack(*lines): return '<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">' + ''.join(lines) + '</span>'

def empty(text, phone, hole=None):
    box = (f'<div style="display: flex; flex-direction: column; align-items: center; gap: 10px; padding: {"40px 16px" if phone else "48px 24px"}; border: 1px dashed var(--border); border-radius: 10px; text-align: center">'
           f'<span aria-hidden="true" style="display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 8px; background: var(--muted); color: var(--fg)">{svg(I["inbox"], 18)}</span><span style="font-size: 14px; color: var(--muted-fg); max-width: 480px">{text}</span></div>')
    return f'<sc-if value="{{{{{hole}}}}}" hint-placeholder-val="{{{{false}}}}">{box}</sc-if>' if hole else box

# ---------------------------------------------------------------- form controls (static values; errors by the `error` tweak)
def _box(phone): return f'height: {"44px" if phone else "36px"}; padding: 0 10px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: {"16px" if phone else "14px"}; outline: none; box-shadow: 0 1px 2px rgba(0,0,0,0.05)'
def F(label, control, phone, hint='', req=False, err=None, opt=False, id_=''):
    """A field: label (required star, or "(optional)"), the control, the hint, and an error line shown by {{fe.<err[0]>}}."""
    star = ' <span aria-hidden="true" style="color: var(--danger-fg)">*</span>' if req else (' <span style="font-weight: 400; color: var(--muted-fg)">(optional)</span>' if opt else '')
    e = f'<sc-if value="{{{{fe.{err[0]}}}}}" hint-placeholder-val="{{{{false}}}}"><span style="font-size: 12px; color: var(--danger-fg)">{err[1]}</span></sc-if>' if err else ''
    return (f'<div style="display: flex; flex-direction: column; gap: 6px; min-width: 0"><label{f" for=\"{id_}\"" if id_ else ""} style="font-size: 14px; font-weight: 500">{label}{star}</label>{control}'
            + (f'<span style="font-size: 12px; color: var(--muted-fg)">{hint}</span>' if hint else '') + e + '</div>')
def inp(value, phone, id_='', typ='text', mono=False, ph=''):
    return f'<input{f" id=\"{id_}\"" if id_ else ""} type="{typ}" value="{value}" placeholder="{ph}" style="width: 100%; {_box(phone)}{"; " + MONO if mono else ""}">'
def area(value, phone, id_='', rows=3, ph=''):
    return f'<textarea{f" id=\"{id_}\"" if id_ else ""} rows="{rows}" placeholder="{ph}" style="width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: {"16px" if phone else "14px"}; line-height: 20px; resize: vertical">{value}</textarea>'
def sel(options, phone, sel_=0, id_=''):
    o = ''.join(f'<option{" selected" if i == sel_ else ""}>{x}</option>' for i, x in enumerate(options))
    return (f'<span style="position: relative; display: flex; align-items: center"><select{f" id=\"{id_}\"" if id_ else ""} style="width: 100%; {_box(phone)}; padding-right: 30px; appearance: none">{o}</select>'
            + svg(I['chev'], 14, ' style="position: absolute; right: 10px; color: var(--muted-fg); pointer-events: none"') + '</span>')
def picker(value, phone, ph='Search people…'):
    """The people / position picker: a combobox that searches the directory as you type."""
    shown = f'<span style="flex: 1; color: var(--fg)">{value}</span>' if value else f'<span style="flex: 1; color: var(--muted-fg)">{ph}</span>'
    return f'<span role="combobox" aria-expanded="false" style="display: flex; align-items: center; gap: 8px; {_box(phone)}">{svg(I["search"], 14, " style=\"color: var(--muted-fg)\"")}{shown}</span>'
def check(label, on, phone, hint=''):
    return (f'<label style="display: flex; align-items: flex-start; gap: 10px; font-size: 14px; {"min-height: 44px; " if phone else ""}cursor: pointer"><input type="checkbox"{" checked" if on else ""} style="margin: 2px 0 0; width: {18 if phone else 16}px; height: {18 if phone else 16}px; accent-color: var(--primary); flex-shrink: 0">'
            f'<span style="display: flex; flex-direction: column; gap: 2px"><span>{label}</span>' + (f'<span style="font-size: 12px; color: var(--muted-fg)">{hint}</span>' if hint else '') + '</span></label>')
def radios(legend, name, options, sel_, phone):
    rows = ''.join(f'<label style="display: flex; align-items: center; gap: 10px; font-size: 14px; {"min-height: 40px; " if phone else ""}cursor: pointer"><input type="radio" name="{name}"{" checked" if i == sel_ else ""} style="margin: 0; width: 16px; height: 16px; accent-color: var(--primary)">{o}</label>' for i, o in enumerate(options))
    return f'<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500">{legend}</legend>{rows}</fieldset>'
def pair(a, b, phone): return f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "1fr 1fr"}; gap: 12px">{a}{b}</div>'
def note(text, tone='warn'):
    c = {'warn': 'border: 1px solid var(--warn-border); background: var(--warn-bg); color: var(--warn-fg)', 'muted': 'border: 1px solid var(--border); background: var(--subtle); color: var(--text-2)'}[tone]
    return f'<div style="padding: 10px 12px; border-radius: 8px; {c}; font-size: 13px">{text}</div>'

# ---------------------------------------------------------------- dialogs: one spec per dialog, errors and refusal by the `error` tweak
def dialog(key, spec, phone):
    """spec: title, lead, body(phone) -> html, ok label, danger, wide (a side sheet / tall bottom sheet), cancel label, solo (one Close button)."""
    title, lead, body, ok, danger, wide = spec['title'], spec['lead'], spec['body'], spec['ok'], spec.get('danger', False), spec.get('wide', False)
    okst = f'height: {"44px" if phone else "36px"}; padding: 0 14px; border: 0; border-radius: 8px; background: {"var(--destructive)" if danger else "var(--primary)"}; color: {"var(--on-destructive)" if danger else "var(--primary-fg)"}; font-size: {"15px" if phone else "14px"}; font-weight: 500; cursor: pointer'
    hd = heading(f'dl-{key}', title, lead) if lead else heading(f'dl-{key}', title, '').replace('<p style="margin: 0; font-size: 14px; color: var(--muted-fg)"></p>', '')
    inner_body = body(phone) + '\n' + alert(f'al.{key}')
    if spec.get('solo'):  # one button that closes (a dialog that only shows something)
        foot = (f'        <div style="display: flex; flex-direction: column"><button type="button" onClick="{{{{closeDlg}}}}" style="{okst.replace("var(--primary)", "var(--bg)").replace("var(--primary-fg)", "var(--fg)").replace("border: 0", "border: 1px solid var(--border)")}">{ok}</button></div>' if phone
                else f'        <div style="display: flex; justify-content: flex-end"><button type="button" onClick="{{{{closeDlg}}}}" style="{okst.replace("var(--primary)", "var(--bg)").replace("var(--primary-fg)", "var(--fg)").replace("border: 0", "border: 1px solid var(--border)")}">{ok}</button></div>')
    else: foot = buttons(ok, okst, phone, spec.get('cancel', 'Cancel'))
    if spec.get('second'):  # e.g. Save as draft beside the primary button
        sec_btn = f'<button type="button" class="ghost" onClick="{{{{{spec["second"][1]}}}}}" style="height: {"44px" if phone else "36px"}; padding: 0 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: {"15px" if phone else "14px"}; font-weight: 500; cursor: pointer">{spec["second"][0]}</button>'
        foot = foot.replace('<button type="submit"', sec_btn + '<button type="submit"', 1) if not phone else foot.replace('<button type="button" class="ghost" onClick="{{closeDlg}}"', sec_btn + '<button type="button" class="ghost" onClick="{{closeDlg}}"', 1)
    role = 'alertdialog' if danger else 'dialog'
    if wide: html = frame_scroll(hd, inner_body, foot, f'dl-{key}', role, f'sb.{key}', phone, width=560)
    else: html = frame('\n'.join([hd, inner_body, foot]), f'dl-{key}', role, f'sb.{key}', phone)
    return f'\n  <sc-if value="{{{{dg.{key}}}}}" hint-placeholder-val="{{{{false}}}}">\n    {html}\n  </sc-if>'

def dialogs_js(specs):
    """The JS that opens, checks and submits [specs]: {key: {req: [field keys], refuse: text, toast: text}}."""
    import json as _j
    cfg = {k: {'req': v.get('req', []), 'refuse': v.get('refuse', 'That did not work. Try again.'), 'toast': v.get('toast', 'Saved.')} for k, v in specs.items()}
    return ("    const DLG = " + _j.dumps(cfg, ensure_ascii=False) + ";\n"
            "    const dg = {}, op = {}, sb = {}, al = {}, fe = {};\n"
            "    Object.keys(DLG).forEach((k) => { dg[k] = dlg === k; op[k] = () => this.setState({ dlg: k, err: 'none', menu: '' });\n"
            "      al[k] = { hasAlert: dlg === k && err === 'refused', alert: DLG[k].refuse };\n"
            "      DLG[k].req.forEach((f) => { fe[k + '_' + f] = dlg === k && err === 'required'; });\n"
            "      sb[k] = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', toast: DLG[k].toast }); }; });\n")
def menus_js(ids):
    import json as _j
    return ("    const mo = {}, mt = {};\n    " + _j.dumps(ids) + ".forEach((id) => { mo[id] = st.menu === id; mt[id] = () => this.setState({ menu: st.menu === id ? '' : id }); });\n")

# ---------------------------------------------------------------- page assembly (user shell, main column, dialogs)
h = lambda x: '{{' + x + '}}'
MAIN = lambda phone: ('  <main class="ed-main" style="flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; padding: 16px 16px 24px">\n' if phone
                      else '    <main style="flex: 1; padding: 20px 24px 32px; display: flex; flex-direction: column; gap: 16px; min-width: 0">\n')
END_MAIN = lambda phone: '  </main>\n' if phone else '    </main>\n  </div>\n'
def title_block(title, lead, phone, actions='', badge_html='', back=None):
    b = (f'<a href="{back[1]}" style="align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; {"min-height: 44px; margin: -12px 0 -8px; " if phone else ""}font-size: 13px; color: var(--muted-fg); text-decoration: none">{svg(I["back"], 14)}{back[0]}</a>' if back else '')
    h1 = f'<h1 style="margin: 0; font-size: {"18px" if phone else "20px"}; line-height: 28px; font-weight: 600; letter-spacing: -0.01em">{title}</h1>'
    head = f'<div style="display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1 1 420px"><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px">{h1}{badge_html}</div>{lead}</div>'
    return b + f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px">{head}' + (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{actions}</div>' if actions else '') + '</div>'
def lead(t, phone): return f'<p style="margin: 0; font-size: {"13px" if phone else "14px"}; color: var(--muted-fg); max-width: 760px">{t}</p>'
def a(t, href, mono=False, weight=500): return f'<a href="{href}" style="{MONO + "; font-size: 13px; " if mono else ""}font-weight: {weight}; color: var(--fg); text-decoration: none">{t}</a>'
def sec(cond, html): return f'<sc-if value="{h(cond)}" hint-placeholder-val="{h("false")}">{html}</sc-if>'
def write(name, html, props, w, hgt, js):
    (proj / name).write_text(html + script(props, w, hgt, js))
PH_SUFFIX = lambda phone: 'Phone' if phone else ''
DESK_JS = lambda body: DESK_HEAD_JS + BASE_JS + '    ' + TONE_JS + TABS_JS + body + DESK_SHELL_JS
PHONE_JS = lambda body: PHONE_HEAD_JS + BASE_JS + '    ' + TONE_JS + TABS_JS + body + PHONE_SHELL_JS
def page(name, title, active, href, phone, body, dialogs, props, js, hgt=1000):
    if phone:
        head, drawer = user_phone_parts(title + ' on a phone', active, href)
        if '.ed-main>*' not in head: head = head.replace('</style>', '.ed-main>*{flex-shrink:0}\n</style>', 1)  # the phone page scrolls; its parts keep their height
        write(name, head + MAIN(True) + body + '\n' + END_MAIN(True) + dialogs + toast(True) + drawer, props, 390, 844, PHONE_JS(js))
    else:
        pre = user_pre(title, active, href)
        write(name, pre + MAIN(False) + body + '\n' + END_MAIN(False) + dialogs + toast(False) + '</div>\n</x-dc>\n', props, 1440, hgt, DESK_JS(js))

def all_dialogs(specs, phone): return ''.join(dialog(k, v, phone) for k, v in specs.items()) + '\n'
def dlg_props(specs): return '"dialog":{"editor":"enum","options":' + json.dumps(['none'] + list(specs)) + ',"default":"none"},"error":{"editor":"enum","options":["none","required","refused"],"default":"none"},'

def canvas_rows(d, page_id, rows, y):
    """Place [rows] (board base name, title, desktop height, note key) on the canvas page from [y]; returns the next y."""
    for n, t2, hgt, key in rows:
        for k, v in ((n + '.dc.html', {'x': 0, 'y': y, 'w': 1440, 'h': hgt, 'title': t2 + ' — Desktop', 'expand': 'fill', 'is_interactive': True, 'page': page_id}),
                     (n + 'Phone.dc.html', {'x': 1520, 'y': y, 'w': 390, 'h': 844, 'title': t2 + ' — Phone', 'is_interactive': True, 'page': page_id})):
            d['boards'].setdefault(k, v)
            if k not in d['order']: d['order'].append(k)
        d['notes'].setdefault(key, {'page': page_id, 'x': 0, 'y': y - 260, 'text': t2, 'kind': 'title1', 'maxW': 1910})
        if 'noteOrder' in d and key not in d['noteOrder']: d['noteOrder'].append(key)
        y += hgt + 360
    return y

def admin_page(name, title, active, href, phone, body, dialogs, props, js, hgt=1000):
    """A page in the administrator's shell (Arif Rahman: kit.desk_pre / kit.phone_parts) with [active] marked."""
    if phone:
        head, drawer = phone_parts(title + ' on a phone', active, href)
        if '.ed-main>*' not in head: head = head.replace('</style>', '.ed-main>*{flex-shrink:0}\n</style>', 1)
        write(name, head + MAIN(True) + body + '\n' + END_MAIN(True) + dialogs + toast(True) + drawer, props, 390, 844, PHONE_JS(js))
    else:
        pre = desk_pre(title, active, href)
        write(name, pre + MAIN(False) + body + '\n' + END_MAIN(False) + dialogs + toast(False) + '</div>\n</x-dc>\n', props, 1440, hgt, DESK_JS(js))
