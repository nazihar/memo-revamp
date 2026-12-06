"""E09 T13 (redesign close of the committee pages): the board fixes E09-D1 to E09-D17 and E07 D8 on the committee boards.

One-time edit, kept as a record (README "Regenerating": do not rerun; it expects the boards as they were before it).
Each change asserts what it finds, so a second run stops at the first edit already made.
  - CommitteeTypes(Phone): the admin list as memo types (E09-D13): tabs with counts, filter, row menu, footer, no match,
    and "Switch off {name}?" (IMPROVEMENTS 57, decision 6) on the `dialog` tweak.
  - CommitteeType(Phone): the kit's editor form (E07 D8, E09-D14): Back above the title, the code beside the name,
    "Version 4 · Draft", the state's line, the sent-back box, the read-only box, the sticky bar, New draft only on the
    published version, segmented tabs with the Changes count.
  - DocViewer(Phone): one named Back per use, no ✕, no DRAFT on the template preview (E09-D3); room-sized Back (D2).
  - Agenda(Phone): the stale conflicts sentence (E09-D15); AgendaPhone without drag handles, 44 px pills (D2).
  - Committee(Phone): no menu for the secretary on the chair's History row (E09-D4).
  - Paper(Phone): "Back to Management Credit Committee" / "Back to Committees" (E09-D5).
  - MyCommittees(Phone): the former committee's officers line removed (E09-D6).
  - Minutes(Phone): "Circulate without a review?" with a reason on the `dialog` tweak (E09-D8).
  - Decisions(Phone): "By outcome" counts outcome kinds (E09-D9).
  - Meeting(Phone): Correct the decision with every field (E09-D10).
  - Declarations(Phone): Search, Show more, Export disabled for a refused reader (E09-D11).
  - CommitteeAttendance(Phone): "(to 31 May)", "(to 30 Jun)" (E09-D12).
  - Committees(Phone): "2 terms end soon or have ended" (E09-D16).
  - Long forms as side sheets on desktop and tall bottom sheets on phones (E09-D1, decision 4).
  - 44 px buttons on the meeting and minutes pages (E09-D2).
Run from docs/design/web-ui: python3 tools/e09_close.py
"""
import re
from pathlib import Path

P = Path('canvas/project')


def rd(name):
    return (P / name).read_text()


def wr(name, s):
    (P / name).write_text(s)


def sub(s, old, new, n=1):
    c = s.count(old)
    assert c == n, (old[:120], c, n)
    return s.replace(old, new)


def resub(s, pat, repl, n=1, flags=0):
    out, c = re.subn(pat, repl, s, flags=flags)
    assert c == n, (pat[:120], c, n)
    return out


def both(fn):
    def run(base):
        for name, phone in ((base + '.dc.html', False), (base + 'Phone.dc.html', True)):
            wr(name, fn(rd(name), phone))
    return run


# ---------------------------------------------------------------- shared bits
def btn(phone, primary=False, extra=''):
    h, fs = ('44px', '15px') if phone else ('32px', '13px')
    look = 'border: 0; background: var(--primary); color: var(--primary-fg)' if primary else \
        'border: 1px solid var(--border); background: var(--bg); color: var(--fg); box-shadow: 0 1px 2px rgba(0,0,0,0.05)'
    return ('display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: ' + h +
            '; padding: 0 12px; border-radius: 8px; font-size: ' + fs + '; font-weight: 500; white-space: nowrap; '
            'text-decoration: none; cursor: pointer; ' + look + extra)


ALERT_ICON = ('<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
              'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle>'
              '<line x1="12" x2="12" y1="8" y2="12"></line><line x1="12" x2="12.01" y1="16" y2="16"></line></svg>')
DOTS = ('<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"></circle>'
        '<circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg>')
SEARCH = ('<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
          'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--muted-fg); position: absolute; '
          'left: 10px; pointer-events: none"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>')
BACK = ('<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"></path></svg>')
SR = 'position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0)'


def not_done(expr):
    return ('<div role="alert" style="display: flex; gap: 10px; padding: 10px 12px; border: 1px solid var(--danger-border); '
            'border-radius: 8px; background: var(--danger-bg); color: var(--danger-fg); font-size: 13px"><span style="flex-shrink: 0; '
            'margin-top: 1px">' + ALERT_ICON + '</span><span style="display: flex; flex-direction: column; gap: 2px"><strong '
            'style="font-weight: 600">Not done</strong><span>{{' + expr + '}}</span></span></div>')


def main_body(s):
    """The text between the <main …> line and </main> (the board's content)."""
    a = s.index('<main')
    a = s.index('>', a) + 1
    b = s.index('</main>', a)
    return a, b


# ---------------------------------------------------------------- E09-D13: CommitteeTypes
def committee_types(s, phone):
    a, b = main_body(s)
    if phone:
        head = ('\n<div style="display: flex; align-items: flex-start; gap: 8px; padding: 12px 16px 8px"><div style="flex: 1; min-width: 0; '
                'display: flex; flex-direction: column; gap: 2px"><h1 style="margin: 0; font-size: 18px; line-height: 26px; font-weight: 600">'
                'Committee types</h1><span style="font-size: 13px; color: var(--muted-fg)">Every change is reviewed by a second administrator '
                'before it applies.</span></div><sc-if value="{{v.manager}}" hint-placeholder-val="{{false}}"><button type="button" '
                'onClick="{{op.newType}}" style="' + btn(True, True, '; flex-shrink: 0') + '">New</button></sc-if></div>'
                '<div style="padding: 0 16px 8px"><label style="position: relative; display: flex; align-items: center"><span style="' + SR +
                '">Filter committee types</span>' + SEARCH.replace('left: 10px', 'left: 12px') + '<input type="search" placeholder="Filter by name or code…" '
                'value="{{q}}" onChange="{{onQ}}" style="width: 100%; height: 44px; padding: 0 12px 0 36px; box-sizing: border-box; border: 1px solid '
                'var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: 16px; outline: none; '
                'box-shadow: 0 1px 2px rgba(0,0,0,0.05)"></label></div>'
                '<div role="tablist" aria-label="Committee types to show" style="flex-shrink: 0; display: flex; gap: 6px; padding: 4px 16px 12px; '
                'overflow-x: auto; scrollbar-width: none"><sc-for list="{{tabs}}" as="f" hint-placeholder-count="3"><button type="button" role="tab" '
                'aria-selected="{{f.aria}}" onClick="{{f.pick}}" style="{{f.style}}">{{f.label}}<span style="{{f.countStyle}}">{{f.count}}</span>'
                '</button></sc-for></div>'
                '<sc-if value="{{hasRows}}" hint-placeholder-val="{{true}}"><ul aria-label="Committee types of the organisation" style="list-style: none; '
                'margin: 0; padding: 0; border-top: 1px solid var(--hover)"><sc-for list="{{types}}" as="r" hint-placeholder-count="5">'
                '<li style="display: flex; align-items: center; gap: 4px; padding: 10px 4px 10px 16px; border-bottom: 1px solid var(--hover)">'
                '<a href="CommitteeTypePhone.dc.html" style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; color: var(--fg); '
                'text-decoration: none"><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px"><span style="font-size: 15px; '
                'font-weight: 500">{{r.name}}</span><span style="font-family: \'Geist Mono\', ui-monospace, monospace; font-size: 12px; color: '
                'var(--text-2)">{{r.code}}</span></span><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; '
                'color: var(--muted-fg)"><span style="{{r.statusStyle}}">{{r.statusLabel}}</span>{{r.phoneMeta}}</span></a>'
                '<button type="button" class="ghost" aria-label="{{r.menuLabel}}" aria-haspopup="dialog" onClick="{{r.toggleMenu}}" style="flex-shrink: 0; '
                'display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border: 0; border-radius: 8px; '
                'background: transparent; color: var(--text-3)">' + DOTS + '</button></li></sc-for></ul></sc-if>'
                '<sc-if value="{{noRows}}" hint-placeholder-val="{{false}}"><div style="padding: 4px 16px 0"><div style="display: flex; flex-direction: column; '
                'align-items: center; gap: 8px; padding: 40px 16px; border: 1px dashed var(--border); border-radius: 10px; text-align: center"><span '
                'style="font-weight: 500; font-size: 16px">No committee type matches.</span><span style="font-size: 14px; color: var(--muted-fg)">Try '
                'another name or code, or another tab.</span><button type="button" class="ghost" onClick="{{clearFilter}}" style="' + btn(True) +
                '; margin-top: 8px">Clear the filter</button></div></div></sc-if>'
                '<p style="margin: 0; padding: 12px 16px 24px; font-size: 13px; color: var(--muted-fg)">{{footNote}}</p>\n  ')
        s = s[:a] + head + s[b:]
        s = sub(s, '<main class="ed-main" style="flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; padding: 16px 16px 24px">',
                '<main class="ed-main" style="flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column">')
    else:
        th = 'padding: 0 12px; text-align: left; font-weight: 500; color: var(--muted-fg); font-size: 13px; white-space: nowrap'
        head = ('\n<div style="display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px"><div style="display: flex; '
                'flex-direction: column; gap: 2px; max-width: 720px"><h1 style="margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; '
                'letter-spacing: -0.01em">Committee types</h1><p style="margin: 0; font-size: 14px; color: var(--muted-fg)">The policy of each kind of '
                'committee: who makes a quorum, the decisions it records and how long members serve. Every change is reviewed by a second administrator '
                'before it applies.</p></div><sc-if value="{{v.manager}}" hint-placeholder-val="{{false}}"><button type="button" onClick="{{op.newType}}" '
                'style="' + btn(False, True) + '">New committee type</button></sc-if></div>'
                '<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px"><div role="tablist" '
                'aria-label="Committee types to show" style="display: inline-flex; align-items: center; gap: 2px; height: 36px; padding: 3px; '
                'box-sizing: border-box; border-radius: 10px; background: var(--muted)"><sc-for list="{{tabs}}" as="f" hint-placeholder-count="3">'
                '<button type="button" role="tab" class="tab" aria-selected="{{f.aria}}" onClick="{{f.pick}}" style="{{f.style}}">{{f.label}}<span '
                'style="{{f.countStyle}}">{{f.count}}</span></button></sc-for></div><label style="position: relative; display: flex; align-items: center">'
                '<span style="' + SR + '">Filter committee types</span>' + SEARCH + '<input type="search" placeholder="Filter by name or code…" '
                'value="{{q}}" onChange="{{onQ}}" style="width: 240px; height: 32px; padding: 0 10px 0 30px; box-sizing: border-box; border: 1px solid '
                'var(--border); border-radius: 8px; font-family: inherit; font-size: 14px; color: var(--fg); background: var(--bg); box-shadow: 0 1px 2px '
                'rgba(0,0,0,0.05); outline: none"></label></div>'
                '<sc-if value="{{hasRows}}" hint-placeholder-val="{{true}}"><div style="display: flex; flex-direction: column; gap: 8px"><div style="border: '
                '1px solid var(--border); border-radius: 10px; background: var(--card); overflow-x: auto"><table style="width: 100%; min-width: 820px; '
                'border-collapse: collapse; font-size: 14px"><caption style="' + SR + '">Committee types of the organisation</caption><thead><tr '
                'style="border-bottom: 1px solid var(--border)"><th scope="col" style="height: 40px; padding: 0 16px; text-align: left; font-weight: 500; '
                'color: var(--muted-fg); font-size: 13px">Name</th><th scope="col" style="' + th + '; width: 100px">Code</th><th scope="col" style="' + th +
                '; width: 100px">Published</th><th scope="col" style="' + th + '; width: 300px">Changes</th><th scope="col" style="' + th +
                '; width: 130px">Status</th><th scope="col" style="width: 44px"><span style="' + SR + '">Actions</span></th></tr></thead><tbody>'
                '<sc-for list="{{types}}" as="r" hint-placeholder-count="5"><tr class="lrow" style="border-bottom: 1px solid var(--hover)"><th scope="row" '
                'style="height: 48px; padding: 0 16px; text-align: left; font-weight: 500; vertical-align: middle"><a href="CommitteeType.dc.html" '
                'style="color: var(--fg); text-decoration: none">{{r.name}}</a></th><td style="padding: 0 12px; vertical-align: middle; font-family: '
                '\'Geist Mono\', ui-monospace, monospace; font-size: 13px; color: var(--text-2)">{{r.code}}</td><td style="padding: 0 12px; '
                'vertical-align: middle; color: {{r.pubColor}}; font-variant-numeric: tabular-nums">{{r.pub}}</td><td style="padding: 0 12px; '
                'vertical-align: middle"><span style="{{r.changesStyle}}">{{r.changes}}</span></td><td style="padding: 0 12px; vertical-align: middle">'
                '<span style="{{r.statusStyle}}">{{r.statusLabel}}</span></td><td style="position: relative; padding: 0 8px 0 0; vertical-align: middle; '
                'text-align: right"><button type="button" class="ghost" aria-label="{{r.menuLabel}}" aria-haspopup="menu" aria-expanded="{{r.menuAria}}" '
                'onClick="{{r.toggleMenu}}" style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border: 0; '
                'background: transparent; border-radius: 6px; cursor: pointer; color: var(--text-3)">' + DOTS + '</button><sc-if value="{{r.menuOpen}}" '
                'hint-placeholder-val="{{false}}"><button type="button" tabIndex="-1" aria-label="Close menu" onClick="{{closeMenu}}" style="position: fixed; '
                'top: 0; right: 0; bottom: 0; left: 0; z-index: 6; border: 0; padding: 0; background: transparent; cursor: default"></button><div role="menu" '
                'aria-label="{{r.menuLabel}}" onKeyDown="{{menuKey}}" style="position: absolute; z-index: 7; top: 34px; right: 8px; width: 200px; padding: 4px; '
                'box-sizing: border-box; border: 1px solid var(--border); border-radius: 10px; background: var(--card); box-shadow: 0 8px 24px rgba(0,0,0,0.10); '
                'text-align: left"><sc-for list="{{r.items}}" as="m" hint-placeholder-count="2"><button type="button" role="menuitem" class="ghost" '
                'onClick="{{m.pick}}" style="{{m.style}}">{{m.label}}</button></sc-for></div></sc-if></td></tr></sc-for></tbody></table></div>'
                '<span style="padding: 0 4px; font-size: 13px; color: var(--muted-fg)">{{footNote}}</span></div></sc-if>'
                '<sc-if value="{{noRows}}" hint-placeholder-val="{{false}}"><div style="display: flex; flex-direction: column; align-items: center; gap: 8px; '
                'padding: 56px 24px; border: 1px dashed var(--border); border-radius: 10px; text-align: center"><span style="font-weight: 500; font-size: 16px">'
                'No committee type matches.</span><span style="font-size: 14px; color: var(--muted-fg)">Try another name or code, or another tab.</span>'
                '<button type="button" class="ghost" onClick="{{clearFilter}}" style="' + btn(False) + '; margin-top: 8px">Clear the filter</button></div>'
                '</sc-if>\n    ')
        s = s[:a] + head + s[b:]
    # The row menu as a bottom sheet (phone) and the Switch off confirmation, before the toast.
    if phone:
        overlay = ('  <sc-if value="{{sheetOpen}}" hint-placeholder-val="{{false}}">\n'
                   '    <button type="button" tabIndex="-1" aria-label="Close" onClick="{{closeMenu}}" style="position: absolute; top: 0; right: 0; bottom: 0; left: 0; '
                   'z-index: 20; border: 0; padding: 0; background: rgba(0,0,0,0.5)"></button>\n'
                   '    <div role="dialog" aria-modal="true" aria-labelledby="ac-sheet" onKeyDown="{{menuKey}}" style="position: absolute; left: 0; right: 0; '
                   'bottom: 0; z-index: 21; display: flex; flex-direction: column; padding: 8px 16px 16px; border-radius: 16px 16px 0 0; background: var(--card); '
                   'box-shadow: 0 -8px 32px rgba(0,0,0,0.2)"><span aria-hidden="true" style="align-self: center; width: 40px; height: 4px; margin-bottom: 8px; '
                   'border-radius: 2px; background: var(--chip)"></span><h2 id="ac-sheet" style="margin: 0 4px 6px; font-size: 16px; font-weight: 600">'
                   '{{sheet.title}}</h2><sc-for list="{{sheet.items}}" as="m" hint-placeholder-count="2"><button type="button" class="ghost" onClick="{{m.pick}}" '
                   'style="{{m.sheetStyle}}">{{m.label}}</button></sc-for><button type="button" onClick="{{closeMenu}}" style="margin-top: 8px; height: 44px; '
                   'border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 15px; font-weight: 500">Close</button></div>\n'
                   '  </sc-if>\n'
                   '  <sc-if value="{{isConfirm}}" hint-placeholder-val="{{false}}">\n'
                   '    <button type="button" tabIndex="-1" aria-label="Close" onClick="{{closeDlg}}" style="position: absolute; top: 0; right: 0; bottom: 0; left: 0; '
                   'z-index: 30; border: 0; padding: 0; background: rgba(0,0,0,0.5)"></button>\n'
                   '    <form role="alertdialog" aria-modal="true" aria-labelledby="cf-title" novalidate onSubmit="{{cf.submit}}" onKeyDown="{{dlgKey}}" '
                   'style="position: absolute; left: 0; right: 0; bottom: 0; z-index: 31; display: flex; flex-direction: column; gap: 14px; padding: 8px 16px 16px; '
                   'border-radius: 16px 16px 0 0; background: var(--card); box-shadow: 0 -8px 32px rgba(0,0,0,0.2)"><span aria-hidden="true" style="align-self: '
                   'center; width: 40px; height: 4px; border-radius: 2px; background: var(--chip)"></span><div style="display: flex; flex-direction: column; gap: 6px">'
                   '<h2 id="cf-title" style="margin: 0; font-size: 18px; line-height: 26px; font-weight: 600">{{cf.title}}</h2><p style="margin: 0; font-size: 14px; '
                   'color: var(--muted-fg)">New committees cannot use this type. Those that do keep working.</p></div><sc-if value="{{cf.hasAlert}}" '
                   'hint-placeholder-val="{{false}}">' + not_done('cf.alert') + '</sc-if><div style="display: flex; flex-direction: column; gap: 8px">'
                   '<button type="submit" style="height: 44px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--destructive); color: '
                   'var(--on-destructive); font-size: 15px; font-weight: 500">Switch off</button><button type="button" class="ghost" onClick="{{closeDlg}}" '
                   'style="height: 44px; padding: 0 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); '
                   'font-size: 15px; font-weight: 500">Keep</button></div></form>\n'
                   '  </sc-if>\n')
    else:
        overlay = ('  <sc-if value="{{isConfirm}}" hint-placeholder-val="{{false}}">\n'
                   '    <div style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 50; display: flex; align-items: center; justify-content: center; '
                   'padding: 16px; box-sizing: border-box"><button type="button" tabIndex="-1" aria-label="Close dialog" onClick="{{closeDlg}}" style="position: '
                   'absolute; top: 0; right: 0; bottom: 0; left: 0; border: 0; padding: 0; background: rgba(0,0,0,0.5); cursor: default"></button>'
                   '<form role="alertdialog" aria-modal="true" aria-labelledby="cf-title" novalidate onSubmit="{{cf.submit}}" onKeyDown="{{dlgKey}}" '
                   'style="position: relative; width: 100%; max-width: 460px; display: flex; flex-direction: column; gap: 16px; padding: 24px; box-sizing: '
                   'border-box; border: 1px solid var(--border); border-radius: 12px; background: var(--card); box-shadow: 0 16px 48px rgba(0,0,0,0.2)">'
                   '<div style="display: flex; flex-direction: column; gap: 6px"><h2 id="cf-title" style="margin: 0; font-size: 18px; line-height: 26px; '
                   'font-weight: 600">{{cf.title}}</h2><p style="margin: 0; font-size: 14px; color: var(--muted-fg)">New committees cannot use this type. '
                   'Those that do keep working.</p></div><sc-if value="{{cf.hasAlert}}" hint-placeholder-val="{{false}}">' + not_done('cf.alert') +
                   '</sc-if><div style="display: flex; justify-content: flex-end; gap: 8px"><button type="button" class="ghost" onClick="{{closeDlg}}" '
                   'style="height: 36px; padding: 0 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); '
                   'font-size: 14px; font-weight: 500; cursor: pointer">Keep</button><button type="submit" style="height: 36px; padding: 0 14px; border: 0; '
                   'border-radius: 8px; background: var(--destructive); color: var(--on-destructive); font-size: 14px; font-weight: 500; cursor: pointer">'
                   'Switch off</button></div></form></div>\n'
                   '  </sc-if>\n')
    s = sub(s, '  <sc-if value="{{hasToast}}"', overlay + '  <sc-if value="{{hasToast}}"')
    s = sub(s, '"dialog":{"editor":"enum","options":["none", "newType"],"default":"none"},"error":{"editor":"enum","options":["none","required","refused"],"default":"none"}',
            '"dialog":{"editor":"enum","options":["none", "newType", "switchOff"],"default":"none"},"error":{"editor":"enum","options":["none","required","refused"],"default":"none"},"noMatch":{"editor":"boolean","default":false}')
    logic = r"""
    const T = (id, name, code, pub, changes, review, active) => ({ id: id, name: name, code: code, pub: pub, changes: changes, review: review, active: active });
    const TYPES = [
      T('board', 'Board', 'BOARD', 2, '', false, true),
      T('baud', 'Board audit committee', 'BAUD', 1, '', false, true),
      T('bcom', 'Board committee', 'BCOM', 3, 'In review v4 · Nusrat Jahan', true, true),
      T('mgmt', 'Management committee', 'MGMT', 3, 'Draft v4', false, true),
      T('wg', 'Working group', 'WG', 0, 'Draft v1', false, false)
    ];
    const filter = st.filter || 'all', q = (st.q || '').toLowerCase();
    const shown = this.props.noMatch ? [] : TYPES.filter((x) => (filter === 'all' || (filter === 'on') === x.active) && (!q || (x.name + ' ' + x.code).toLowerCase().indexOf(q) >= 0));
    const target = TYPES.find((x) => x.id === (st.target || 'mgmt')) || TYPES[3];
    const switchOff = (x) => this.setState({ dlg: 'switchOff', target: x.id, err: 'none', menu: '' });
    const itemsFor = (x) => [item('Open', () => this.setState({ menu: '' }))].concat(v.manager ? [x.active ? item('Switch off', () => switchOff(x), true) : item('Switch on', () => this.setState({ menu: '', toast: 'Done.' }))] : []);
    const types = shown.map((x) => { const open = st.menu === x.id; return {
      name: x.name, code: x.code, pub: x.pub ? 'v' + x.pub : 'Not yet', pubColor: x.pub ? 'var(--fg)' : 'var(--muted-fg)',
      changes: x.changes || 'None', changesStyle: x.review ? 'color: var(--warn-fg); font-weight: 500' : (x.changes ? 'color: var(--text-2)' : 'color: var(--muted-fg)'),
      statusLabel: x.active ? 'Active' : 'Switched off', statusStyle: TONE[x.active ? 'ok' : 'neutral'],
      phoneMeta: (x.pub ? 'Published v' + x.pub : 'Not published yet') + (x.changes ? ' · ' + x.changes : ''),
      items: itemsFor(x), menuOpen: open && !PHONE, menuAria: open ? 'true' : 'false', menuLabel: 'Actions for ' + x.name, toggleMenu: () => this.setState({ menu: open ? '' : x.id }) }; });
    const TABS = [['all', 'All', TYPES.length], ['on', 'In use', TYPES.filter((x) => x.active).length], ['off', 'Switched off', TYPES.filter((x) => !x.active).length]];
    const tabBase = 'display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: 7px; font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap; ';
    const pill = 'flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; height: 44px; padding: 0 14px; border-radius: 22px; font-size: 14px; font-weight: 500; white-space: nowrap; ';
    const tabs = TABS.map(([id, l, n]) => { const on = id === filter; return { label: l, count: String(n), aria: on ? 'true' : 'false', pick: () => this.setState({ filter: id }),
      countStyle: 'display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; font-size: 11px; ' + (on && PHONE ? 'background: var(--primary-divider); color: var(--primary-fg)' : 'background: var(--chip); color: var(--text-2)'),
      style: PHONE ? pill + (on ? 'border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)' : 'border: 1px solid var(--border); background: var(--bg); color: var(--text-2)')
                   : tabBase + (on ? 'border: 1px solid var(--border); background: var(--bg); color: var(--fg); box-shadow: 0 1px 2px rgba(0,0,0,0.06)' : 'border: 1px solid transparent; background: transparent; color: var(--muted-fg)') }; });
    const sheetT = PHONE ? TYPES.find((x) => x.id === st.menu) : null;
    const cfAlert = err === 'refused' && dlg === 'switchOff' ? 'That did not work. Try again.' : '';
    const vals = Object.assign(base, { v: v, dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false,
      types: types, hasRows: types.length > 0, noRows: types.length === 0, tabs: tabs, q: st.q || '', onQ: (ev) => this.setState({ q: ev && ev.target ? ev.target.value : '' }),
      clearFilter: () => this.setState({ q: '', filter: 'all' }),
      footNote: TYPES.length + ' committee types. Every change is reviewed by a second administrator before it applies.',
      sheetOpen: !!sheetT, sheet: sheetT ? { title: 'Actions for ' + sheetT.name, items: itemsFor(sheetT) } : { title: '', items: [] },
      isConfirm: dlg === 'switchOff',
      cf: { title: 'Switch off ' + target.name + '?', hasAlert: !!cfAlert, alert: cfAlert,
        submit: (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (cfAlert) { this.setState({ err: err }); return; } this.setState({ dlg: '', toast: 'Done.' }); } } });"""
    s = sub(s, '\n    const vals = Object.assign(base, { v: v, dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false });', logic)
    return s


# ---------------------------------------------------------------- E07 D8 + E09-D14: CommitteeType
def committee_type(s, phone):
    tpl = 'CommitteeTypesPhone.dc.html' if phone else 'CommitteeTypes.dc.html'
    # Back above the title; the code beside the name; no "All committee types" link.
    back = ('<a href="' + tpl + '" style="align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; ' +
            ('min-height: 44px; ' if phone else '') + 'font-size: 13px; color: var(--muted-fg); text-decoration: none">' + BACK +
            'Back to Committee types</a>')
    s = sub(s, '<div style="display: flex; flex-direction: column; gap: 14px"><div style="display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px">',
            '<div style="display: flex; flex-direction: column; gap: 14px">' + back + '<div style="display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px">')
    s = resub(s, r'(<h1 [^>]*>)Management committee \(MGMT\)</h1>',
              r'\1Management committee</h1><span style="display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--border); font-family: \'Geist Mono\', ui-monospace, monospace; font-size: 12px; color: var(--text-2)">MGMT</span>')
    s = sub(s, '<a href="' + tpl + '" style="font-size: 14px; color: var(--fg)">All committee types</a>', '')
    # "Version 4 · Draft" in the picker; the state's line in place of "Published: v3".
    s = resub(s, r'<option( selected)?>v(\d) · (Draft|In review|Published|Retired)</option>', r'<option\1>Version \2 · \3</option>', n=14)
    s = sub(s, '<span style="font-size: 13px; color: var(--muted-fg)">Published: v3</span>', '<span style="font-size: 13px; color: var(--muted-fg)">{{verNote}}</span>', n=4)
    s = sub(s, 'gap: 6px; width: 230px"><label style="font-size: 13px; font-weight: 500">Version</label>', 'gap: 6px; width: 260px"><label style="font-size: 13px; font-weight: 500">Version</label>', n=0 if phone else 4)
    # The version panel and the reviewer's section become the kit's lines, boxes and the sticky bar.
    m = re.search(r'<section style="border: 1px solid var\(--border\); border-radius: 10px; background: var\(--card\); padding: (?:14px 18px|14px);.*?</section><sc-if value="\{\{c\.reviewer\}\}" hint-placeholder-val="\{\{false\}\}"><section.*?</section></sc-if>', s)
    assert m
    panel = m.group(0)
    used = re.search(r'<span style="font-size: 14px">Used by 4 committees:[^<]*</span>', panel).group(0)
    impact = re.search(r'<sc-if value="\{\{c\.v4\}\}" hint-placeholder-val="\{\{false\}\}">.*?</sc-if>', panel).group(0)
    lines = ('<div style="display: flex; flex-direction: column; gap: 4px; font-size: 14px"><sc-if value="{{c.open}}" hint-placeholder-val="{{false}}">'
             '<span style="font-size: 13px; color: var(--muted-fg)">Changes apply to every committee of this type from its next meeting.</span></sc-if>' +
             used.replace('font-size: 14px', 'font-size: 13px; color: var(--muted-fg)') + impact + '</div>'
             '<sc-if value="{{c.remark}}" hint-placeholder-val="{{false}}"><div style="display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; '
             'border: 1px solid var(--warn-border); border-radius: 8px; background: var(--warn-bg); font-size: 13px"><strong style="font-weight: 600; color: '
             'var(--warn-fg)">Sent back by Nusrat Jahan, 16 Nov 2026</strong><span>Keep the papers deadline at 5 days; 7 is too long for monthly meetings.</span>'
             '</div></sc-if><sc-if value="{{c.readOnly}}" hint-placeholder-val="{{false}}"><div style="padding: 10px 12px; border: 1px solid var(--border); '
             'border-radius: 8px; background: var(--subtle); font-size: 13px; color: var(--text-2)">{{readOnlyText}}</div></sc-if>')
    s = s.replace(panel, lines)
    # The sticky bar, last in the main column (as MemoTypeEditor).
    h, fs = ('44px', '15px') if phone else ('36px', '14px')
    ghost = 'height: ' + h + '; padding: 0 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: ' + fs + '; font-weight: 500; cursor: pointer'
    prim = 'height: ' + h + '; padding: 0 14px; border: 0; border-radius: 8px; background: var(--primary); color: var(--primary-fg); font-size: ' + fs + '; font-weight: 500; cursor: pointer'
    row = 'display: flex; flex-direction: column; align-items: stretch; gap: 8px' if phone else 'display: flex; flex-direction: row; align-items: center; justify-content: flex-end; gap: 10px'
    bar = ('<sc-if value="{{c.bar}}" hint-placeholder-val="{{true}}"><div style="position: sticky; bottom: 0; z-index: 3; padding: 12px ' + ('12px' if phone else '16px') +
           '; border: 1px solid var(--border); border-radius: 10px; background: var(--card); box-shadow: 0 -4px 16px rgba(0,0,0,0.06); display: flex; flex-direction: column; gap: 10px">'
           '<sc-if value="{{c.editable}}" hint-placeholder-val="{{false}}"><div style="' + row + '"><span style="flex: 1; font-size: 13px; color: var(--muted-fg)">{{draftNote}}</span>'
           '<div style="display: flex; gap: 8px"><button type="button" class="ghost" onClick="{{saved}}" style="' + ghost + (('; flex: 1') if phone else '') + '">Save</button>'
           '<button type="button" onClick="{{submitted}}" style="' + prim + (('; flex: 1') if phone else '') + '">Submit for review</button></div></div></sc-if>'
           '<sc-if value="{{c.reviewer}}" hint-placeholder-val="{{false}}"><form novalidate onSubmit="{{noop}}" style="' + row + '"><div style="flex: 1; display: flex; '
           'flex-direction: column; gap: 4px; min-width: 0"><label for="rv-remark" style="' + SR + '">Remark</label><textarea id="rv-remark" rows="1" placeholder="Remark" '
           'aria-describedby="rv-remark-hint" style="width: 100%; min-height: ' + h + '; padding: 8px 10px; box-sizing: border-box; border: 1px solid var(--border); '
           'border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: ' + ('16px' if phone else '14px') + '; resize: vertical; outline: none">'
           '</textarea><span id="rv-remark-hint" style="font-size: 12px; color: var(--muted-fg)">Required to send it back; optional when approving.</span></div>'
           '<div style="display: flex; gap: 8px"><button type="button" class="ghost" onClick="{{noop}}" style="' + ghost + (('; flex: 1') if phone else '') + '">Send back</button>'
           '<button type="button" onClick="{{op.stepUp}}" style="' + prim + (('; flex: 1') if phone else '') + '">Approve and publish</button></div></form></sc-if></div></sc-if>')
    i = s.index('</main>')
    j = s.rindex('</div>', 0, i)  # the content wrapper's end
    s = s[:j] + bar + s[j:]
    # Tabs: segmented on desktop, pills on phones, Changes with its count.
    if not phone:
        s = sub(s, '<div role="tablist" aria-label="Parts of the committee type" style="display: flex; gap: 20px; border-bottom: 1px solid var(--border)">',
                '<div role="tablist" aria-label="Parts of the committee type" style="align-self: flex-start; display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px; min-height: 36px; padding: 3px; box-sizing: border-box; border-radius: 10px; background: var(--muted)">')
    s = sub(s, 'onClick="{{tb.pick}}" style="{{tb.style}}">{{tb.label}}</button></sc-for>',
            'onClick="{{tb.pick}}" style="{{tb.style}}">{{tb.label}}<sc-if value="{{tb.hasCount}}" hint-placeholder-val="{{false}}"><span style="{{tb.countStyle}}">{{tb.count}}</span></sc-if></button></sc-for>')
    s = sub(s, "['changes', c.v4 ? 'Changes (5)' : 'Changes']", "['changes', 'Changes']")
    s = sub(s, 'v4: s.draft || s.review, old: s.published || s.retired, canNewDraft: s.published || s.retired };',
            'v4: s.draft || s.review, old: s.published || s.retired, canNewDraft: s.published };\n    c.bar = c.editable || c.reviewer;')
    js = r"""tabs: mkTabs(TABDEFS, tab, 'tab').map((x, i) => { const on = TABDEFS[i][0] === tab; return Object.assign(x, { hasCount: TABDEFS[i][0] === 'changes' && c.v4, count: '5',
        countStyle: 'display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; margin-left: 6px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; font-size: 11px; ' + (on && PHONE ? 'background: var(--primary-divider); color: var(--primary-fg)' : 'background: var(--chip); color: var(--text-2)'),
        style: PHONE ? x.style.replace('height: 36px', 'height: 44px') : 'display: inline-flex; align-items: center; height: 30px; padding: 0 10px; border-radius: 7px; font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap; ' + (on ? 'border: 1px solid var(--border); background: var(--bg); color: var(--fg); box-shadow: 0 1px 2px rgba(0,0,0,0.06)' : 'border: 1px solid transparent; background: transparent; color: var(--muted-fg)') }); }),
      verNote: s.draft ? 'Started by Arif Rahman, 14 Nov 2026.' : (s.review ? 'Submitted by Nusrat Jahan, 16 Nov 2026.' + (reviewer ? ' Check the changes, then publish it or send it back.' : '') : (s.published ? 'Published 2 Sep 2026 by Nusrat Jahan.' : 'Published 3 Mar 2025 by Nusrat Jahan.')),
      readOnlyText: s.published ? 'Only a draft can change. Start a new draft to change it.' : (s.retired ? 'This version is retired and cannot change.' : (s.review ? 'In review: nothing can change until it is published or sent back.' : 'You can read this draft; your roles do not let you change it.')),
      draftNote: unsaved ? 'Unsaved changes. Save before submitting.' : 'Submit it for review when it is ready. A second administrator publishes it.',"""
    s = sub(s, "tabs: mkTabs(TABDEFS, tab, 'tab'),", js)
    return s


# ---------------------------------------------------------------- E09-D3: DocViewer
def doc_viewer(s, phone):
    s = resub(s, r'<button type="button" class="ghost" aria-label="Close" style="[^"]*">(<svg[^>]*>(<[^>]*>)*</svg>)?</button>', '', n=4)
    # The template's Back, as the other uses'.
    m = re.search(r'<button type="button" class="ghost" onClick="\{\{noop\}\}" style="[^"]*">(<svg[^>]*>(<[^>]*>)*</svg>)Back to the agenda</button>', s)
    s = sub(s, '<h1 id="dv-template"', m.group(0).replace('Back to the agenda', 'Back to the committee type') + '<h1 id="dv-template"')
    # No DRAFT on the template preview (the server stamps only readers' copies of draft minutes).
    t0 = s.index('<sc-if value="{{k.template}}"')
    part = s[t0:]
    part2, c = re.subn(r'<span aria-hidden="true" style="[^"]*rotate\(-30deg\)[^"]*">DRAFT</span>', '', part, count=1)
    assert c == 1
    s = s[:t0] + part2
    if not phone:
        # Back is room-sized (44 px), as the app's size="room" (E09-D2).
        s = resub(s, r'(<button type="button" class="ghost" onClick="\{\{noop\}\}" style="display: inline-flex; align-items: center; justify-content: center; gap: 6px; )height: 32px; (padding: 0 12px; border-radius: 8px; )font-size: 13px;([^"]*">(<svg[^>]*>(<[^>]*>)*</svg>)Back to)',
                  r'\1height: 44px; \2font-size: 14px;\3', n=4)
    return s


# ---------------------------------------------------------------- E09-D15 and AgendaPhone
def agenda(s, phone):
    s = resub(s, r'<span style="font-size: 12px; color: var\(--muted-fg\)">A member who declares a conflict will not see the papers \(from the next release: conflicts of interest\)\.</span>', '')
    if phone:
        s = resub(s, r'<button type="button" class="ghost" aria-label="Drag to move: [^"]*" style="[^"]*cursor: grab">(<svg[^>]*>(<[^>]*>)*</svg>)?</button>', '', n=10)
        s = sub(s, "style: PHONE ? 'flex-shrink: 0; display: inline-flex; align-items: center; height: 36px;", "style: PHONE ? 'flex-shrink: 0; display: inline-flex; align-items: center; height: 44px;")
        s = resub(s, r'(<button type="button" role="tab"[^>]*?)height: 36px', r'\1height: 44px', n=9)
    return s


# ---------------------------------------------------------------- E09-D4
def committee(s, phone):
    return resub(s, r'<sc-if value="\{\{v\.officer\}\}"( hint-placeholder-val="\{\{false\}\}"><span style="[^"]*"><button type="button" class="ghost" aria-label="Actions for Managing Director")',
                 r'<sc-if value="{{v.admin}}"\1')


# ---------------------------------------------------------------- E09-D5
def paper(s, phone):
    m = re.search(r'<sc-if value="\{\{v\.officer\}\}" hint-placeholder-val="\{\{false\}\}">(<a href="(Committee(?:Phone)?)\.dc\.html"[^>]*>(<svg[^>]*>(<[^>]*>)*</svg>)?)All papers of the committee</a></sc-if>', s)
    assert m
    a = m.group(1)
    new = ('<sc-if value="{{v.officer}}" hint-placeholder-val="{{false}}">' + a + 'Back to Management Credit Committee</a></sc-if>'
           '<sc-if value="{{v.author}}" hint-placeholder-val="{{false}}">' + a.replace(m.group(2) + '.dc.html', m.group(2).replace('Committee', 'Committees') + '.dc.html') +
           'Back to Committees</a></sc-if>')
    s = s.replace(m.group(0), new)
    return sub(s, "const v = { officer: viewer === 'secretary' };", "const v = { officer: viewer === 'secretary', author: viewer !== 'secretary' };")


# ---------------------------------------------------------------- E09-D6
def my_committees(s, phone):
    return sub(s, '<span style="font-size: 13px; color: var(--muted-fg)">Chair: Mahmud Karim&nbsp;&nbsp;&nbsp;Secretary: Sadia Islam&nbsp;&nbsp;&nbsp;6 members</span>', '')


# ---------------------------------------------------------------- E09-D8
def minutes(s, phone):
    a = s.index('  <sc-if value="{{dg.circulate}}"')
    b = s.index('\n  </sc-if>\n', a) + len('\n  </sc-if>\n')
    block = s[a:b]
    nb = block.replace('dg.circulate', 'dg.circulateNoReview').replace('dl-circulate', 'dl-circulateNoReview').replace('sb.circulate', 'sb.circulateNoReview')
    nb = nb.replace('al.circulate.', 'al.circulateNoReview.').replace('fe.circulate_by', 'fe.circulateNoReview_by')
    nb = sub(nb, 'Circulate the minutes for comments?</h2>', 'Circulate without a review?</h2>')
    nb = sub(nb, 'Each member gets their own copy and is asked for comments by the deadline. Silence counts as no comments.',
             'No chair or vice-chair is able to review the draft: they declared an interest, or there is none. You can circulate it for comments now, saying why.')
    fs = '16px' if phone else '14px'
    reason = ('<div style="display: flex; flex-direction: column; gap: 6px; min-width: 0"><label style="font-size: 14px; font-weight: 500">Reason <span aria-hidden="true" '
              'style="color: var(--danger-fg)">*</span></label><textarea rows="2" style="width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid '
              'var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: ' + fs + '; line-height: 20px; resize: vertical">'
              '</textarea><sc-if value="{{fe.circulateNoReview_reason}}" hint-placeholder-val="{{false}}"><span style="font-size: 12px; color: var(--danger-fg)">Say why.</span>'
              '</sc-if></div>\n        <sc-if value="{{al.circulateNoReview.hasAlert}}"')
    nb = sub(nb, '\n        <sc-if value="{{al.circulateNoReview.hasAlert}}"', reason)
    s = s[:b] + nb + s[b:]
    s = sub(s, '"circulate": {"req": ["by"], "refuse": "The chair has not agreed the draft yet. Send it to the chair first.", "toast": "The minutes are circulated for comments."}',
            '"circulate": {"req": ["by"], "refuse": "That did not work. Try again.", "toast": "The minutes are circulated for comments."}, '
            '"circulateNoReview": {"req": ["by", "reason"], "refuse": "That did not work. Try again.", "toast": "The minutes are circulated for comments."}')
    s = sub(s, '"circulate", "recordAgreement"', '"circulate", "circulateNoReview", "recordAgreement"')
    return s


# ---------------------------------------------------------------- E09-D9
def decisions(s, phone):
    return resub(s, r'>Sanctioned \(2\)</a> · (<a href="#"[^>]*>)Sanctioned with conditions \(2\)</a> · <a href="#"[^>]*>Approved \(1\)</a>',
                 r'>Approved (3)</a> · \1Approved with conditions (2)</a>')


# ---------------------------------------------------------------- E09-D10
def meeting(s, phone):
    lines = s.split('\n')

    def find(pred):
        r = [l for l in lines if pred(l)]
        assert len(r) >= 1, 'missing'
        return r[0]
    cond = find(lambda l: '>Conditions</span>' in l and l.startswith('<div'))
    valid = find(lambda l: 'Valid until <span' in l and l.startswith('<div'))
    vote = find(lambda l: l.startswith('<details') and 'Record a vote' in l)
    dissent = find(lambda l: l.startswith('<details') and 'Dissent and abstentions' in l)
    a = s.index('aria-labelledby="dl-correctDecision"')
    r = s.index('Resolution (as it will be minuted)', a)
    e = s.index('\n', r) + 1
    box = 'min-height: 44px; ' if phone else ''
    recheck = ('<label style="display: flex; align-items: center; gap: 8px; ' + box + 'font-size: 14px"><input type="checkbox">Check the quorum again at the time the item was taken</label>\n')
    s = s[:e] + cond + '\n' + valid + '\n' + vote + '\n' + dissent + '\n' + recheck + s[e:]
    return s


# ---------------------------------------------------------------- E09-D11
def declarations(s, phone):
    s = sub(s, '>Load more</button>', '>Show more</button>')
    m = re.search(r'<sc-if value="\{\{a\.allowed\}\}" hint-placeholder-val="\{\{false\}\}">(<button type="button" class="" onClick="\{\{exported\}\}" style="([^"]*)">(<svg[^>]*>(<[^>]*>)*</svg>)Export to Excel</button>)</sc-if>', s)
    assert m
    off = m.group(1).replace(' onClick="{{exported}}"', ' disabled').replace('cursor: pointer;', 'cursor: not-allowed; opacity: 0.5;')
    s = s.replace(m.group(0), m.group(0) + '<sc-if value="{{a.refused}}" hint-placeholder-val="{{false}}">' + off + '</sc-if>')
    i = s.index('<form aria-label="Filters"')
    j = s.index('</form>', i)
    search = ('<div style="display: flex; align-items: flex-end"><button type="submit" style="' + btn(phone, True, '; width: 100%' if phone else '') + '">Search</button></div>')
    s = s[:j] + search + s[j:]
    return s


# ---------------------------------------------------------------- E09-D12
def attendance(s, phone):
    for who, date, n in (('Kamal Hasan', '31 May', '5'), ('Karim Reza', '30 Jun', '6')):
        if phone:
            s = resub(s, '(' + who + r'</a></span>(?:(?!</li>).){0,600}?Expected</span><span[^>]*>)' + n + '(</span>)', r'\g<1>' + n + ' (to ' + date + r')\2', n=2)
        else:
            s = resub(s, '(' + who + r'</a></th><td[^>]*>Member</td><td[^>]*>)' + n + '(</td>)', r'\g<1>' + n + ' (to ' + date + r')\2', n=2)
    return s


# ---------------------------------------------------------------- E09-D16
def committees(s, phone):
    return sub(s, '1 term ends soon or has ended', '2 terms end soon or have ended', n=2)


# ---------------------------------------------------------------- E09-D1: long forms as side sheets
LONG = {
    'Committee': ['addMember', 'editMember', 'editCommittee', 'clone', 'cover', 'scheduleMeeting', 'newAction', 'editSettings', 'reschedule', 'editSettings13', 'changeDate13'],
    'Committees': ['newCommittee'],
    'Paper': ['cover'],
    'Meeting': ['editSettings', 'reschedule', 'changeDate', 'declare', 'correctEntry', 'actionForm', 'correctDecision', 'myDeclaration', 'recordDecl'],
    'Action': ['update', 'done', 'record', 'edit'],
    'Minutes': ['askOthers', 'propose'],
    'Agenda': ['itemDetails', 'itemPapers', 'itemAccess'],
}
WRAP = 'display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box">'


def side_sheets(base):
    for name, phone in ((base + '.dc.html', False), (base + 'Phone.dc.html', True)):
        s = rd(name)
        for dl in LONG[base]:
            key = 'aria-labelledby="dl-' + dl + '"'
            f = s.index(key)
            if s.find(key, f + 1) >= 0:
                raise AssertionError((name, dl, 'twice'))
            t0 = s.rindex('<form', 0, f)
            st0 = s.index('style="', f) + 7
            st1 = s.index('"', st0)
            style = s[st0:st1]
            if phone:
                assert 'position: absolute; left: 0; right: 0; bottom: 0;' in style, (name, dl)
                ns = style.replace('position: absolute; left: 0; right: 0; bottom: 0;', 'position: absolute; top: 48px; left: 0; right: 0; bottom: 0;')
                ns = ns.replace('max-height: 92%; ', '')
                if 'overflow' not in ns and 'flex-direction: column' not in ns:
                    ns += '; overflow-y: auto'
                elif 'overflow' not in ns:
                    ns += '; overflow-y: auto'
            else:
                w0 = s.rindex('<div style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 50; ', 0, t0)
                w1 = s.index('>', w0) + 1
                assert s[w0:w1].endswith(WRAP), (name, dl)
                s = s[:w0] + s[w0:w1].replace(WRAP, 'display: flex; align-items: stretch; justify-content: flex-end; padding: 0; box-sizing: border-box">') + s[w1:]
                f = s.index(key)
                st0 = s.index('style="', f) + 7
                st1 = s.index('"', st0)
                style = s[st0:st1]
                ns = style.replace('max-width: 460px', 'max-width: 560px')
                assert 'max-width: 560px' in ns, (name, dl)
                ns = ns.replace('max-height: calc(100vh - 32px); ', '')
                ns = ns.replace('border: 1px solid var(--border); border-radius: 12px;', 'border: 0; border-left: 1px solid var(--border); border-radius: 0;')
                ns = ns.replace('box-shadow: 0 16px 48px rgba(0,0,0,0.2)', 'box-shadow: -16px 0 48px rgba(0,0,0,0.2)')
                ns = ns.replace('width: 100%; max-width: 560px;', 'width: 100%; max-width: 560px; height: 100vh; overflow-y: auto;')
                assert 'height: 100vh' in ns and 'border-radius: 0' in ns, (name, dl, ns[:200])
            s = s[:st0] + ns + s[st1:]
        wr(name, s)


# ---------------------------------------------------------------- E09-D2: 44 px buttons on the room pages
def room_buttons(base):
    s = rd(base + '.dc.html')
    a, b = main_body(s)
    body = s[a:b]

    def fix(m):
        tag = m.group(0)
        if 'role="tab"' in tag:
            return tag
        tag = re.sub(r'(?<![-\w])height: (32|36)px', 'height: 44px', tag)
        tag = re.sub(r'(?<![-\w])width: (28|32|36)px', 'width: 44px', tag)
        tag = tag.replace('font-size: 13px', 'font-size: 14px')
        return tag
    body2 = re.sub(r'<(button|a) [^>]*(?<![-\w])height: (32|36)px[^>]*>', fix, body)
    assert body2 != body
    s = s[:a] + body2 + s[b:]
    wr(base + '.dc.html', s)
    p = rd(base + 'Phone.dc.html')
    p = re.sub(r'(<(button|a) [^>]*(?<![-\w]))height: (32|36)px', r'\1height: 44px', p)
    p = p.replace('align-items: center; height: 36px; padding: 0 14px; border-radius: 18px', 'align-items: center; height: 44px; padding: 0 14px; border-radius: 22px')
    wr(base + 'Phone.dc.html', p)


if __name__ == '__main__':
    both(committee_types)('CommitteeTypes')
    both(committee_type)('CommitteeType')
    both(doc_viewer)('DocViewer')
    both(agenda)('Agenda')
    both(committee)('Committee')
    both(paper)('Paper')
    both(my_committees)('MyCommittees')
    both(minutes)('Minutes')
    both(decisions)('Decisions')
    both(meeting)('Meeting')
    both(declarations)('Declarations')
    both(attendance)('CommitteeAttendance')
    both(committees)('Committees')
    for base in LONG:
        side_sheets(base)
    for base in ('Meeting', 'Minutes'):
        room_buttons(base)
    print('done')
