"""Committees reach the sidebar and the account menu (app/navigation.ts and AccountMenuFull.tsx on master, 2026-11-29).

Work, after Status and before Organisation, in the app's order:
  Committees (everyone) · Decisions (a seat on a committee, or forum.read / forums.manage) · Declarations of interest
  (forum.read / forums.manage only) · Committee analytics (a seat, or forum.read / forums.manage).
Administration, after Memo types: Committee types (forum.types.manage / forum.types.approve).
Account menu, after My security: My committees, My meetings.

Who sees what on the boards:
- Screens page: Farhana Rahman sits on the Management Credit Committee (a seat), so Committees, Decisions and Committee
  analytics; not Declarations (her Auditor role has no forum.read). On Home's `approver` variant (Imran Hossain, no seat)
  Decisions and Committee analytics are hidden.
- Admin page: Arif Rahman, organisation administrator (every permission but those granted on purpose, so forums.manage
  and the committee type permissions, not forum.read): all four, and Committee types.

The new items link to the boards of the Committees page (Committees, Decisions, Declarations, CommitteeAnalytics,
CommitteeTypes and their phone boards). Run after every script that builds boards; idempotent.
"""
import json, re
from pathlib import Path
proj = Path('canvas/project')
d = json.loads((proj / 'canvas.json').read_text())
page = {k: v.get('page', 'screens') for k, v in d['boards'].items()}

ICON = {
    'Committees': '<path d="M18 21a8 8 0 0 0-16 0"></path><circle cx="10" cy="8" r="5"></circle><path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3"></path>',
    'Decisions': '<path d="m14.5 12.5-8 8a2.119 2.119 0 1 1-3-3l8-8"></path><path d="m16 16 6-6"></path><path d="m8 8 6-6"></path><path d="m9 7 8 8"></path><path d="m21 11-8-8"></path>',
    'Declarations of interest': '<path d="M15 12h-5"></path><path d="M15 8h-5"></path><path d="M19 17V5a2 2 0 0 0-2-2H4"></path><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"></path>',
    'Committee analytics': '<line x1="18" x2="18" y1="20" y2="10"></line><line x1="12" x2="12" y1="20" y2="4"></line><line x1="6" x2="6" y1="20" y2="14"></line>',
    'Committee types': '<line x1="3" x2="21" y1="22" y2="22"></line><line x1="6" x2="6" y1="18" y2="11"></line><line x1="10" x2="10" y1="18" y2="11"></line><line x1="14" x2="14" y1="18" y2="11"></line><line x1="18" x2="18" y1="18" y2="11"></line><polygon points="12 2 20 7 4 7"></polygon>',
    'My committees': '<path d="M18 21a8 8 0 0 0-16 0"></path><circle cx="10" cy="8" r="5"></circle><path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3"></path>',
    'My meetings': '<path d="M8 2v4"></path><path d="M16 2v4"></path><rect width="18" height="18" x="3" y="4" rx="2"></rect><path d="M3 10h18"></path><path d="M8 14h.01"></path><path d="M12 14h.01"></path><path d="M16 14h.01"></path><path d="M8 18h.01"></path><path d="M12 18h.01"></path><path d="M16 18h.01"></path>',
}
BOARD = {'Committees': 'Committees', 'Decisions': 'Decisions', 'Declarations of interest': 'Declarations', 'Committee analytics': 'CommitteeAnalytics', 'Committee types': 'CommitteeTypes',
         'My committees': 'MyCommittees', 'My meetings': 'MyMeetings'}
ACTIVE = [' aria-current="page"', '; background: var(--active); font-weight: 500']

def plain(a):
    for x in ACTIVE: a = a.replace(x, '')
    return a

def clone(anchor, label, phone, own):
    """A nav item like [anchor], for [label]: its own href, title, text and icon; never marked current."""
    a = plain(anchor)
    href = '#' if own == BOARD[label] else BOARD[label] + ('Phone' if phone else '') + '.dc.html'
    a = re.sub(r'href="[^"]*"', f'href="{href}"', a, count=1)
    a = re.sub(r'title="[^"]*"', f'title="{label}"', a, count=1)
    a = re.sub(r'(<svg[^>]*>).*?(</svg>)', lambda m: m.group(1) + ICON[label] + m.group(2), a, count=1, flags=re.S)
    if phone:
        return re.sub(r'(</svg>\s*\n\s*)([^<\n][^<]*?)(\s*\n\s*</a>)', lambda m: m.group(1) + label + m.group(3), a, count=1)
    return re.sub(r'<span class="lbl">[^<]*</span>', f'<span class="lbl">{label}</span>', a, count=1)

def find_item(s, text, phone):
    """The sidebar or drawer item whose text is [text]."""
    if phone:
        m = re.search(r'<a href="[^"]*" class="nav-item"[^>]*>\s*<svg[^>]*>(?:(?!</a>).)*?</svg>\s*\n\s*' + re.escape(text) + r'\s*\n\s*</a>', s, flags=re.S)
    else:
        m = re.search(r'<a href="[^"]*" class="nav-item" title="' + re.escape(text) + r'"[^>]*>.*?</a>', s, flags=re.S)
    return m

changed = []
for p in sorted(proj.glob('*.dc.html')):
    name = p.name; pg = page.get(name, 'screens')
    if pg not in ('screens', 'admin'): continue
    s = o = p.read_text(); phone = name.endswith('Phone.dc.html') or name == 'Phone.dc.html'
    own = name.replace('Phone.dc.html', '').replace('.dc.html', '')
    st = find_item(s, 'Status', phone)
    if st and not find_item(s, 'Committees', phone):
        labels = ['Committees', 'Decisions', 'Declarations of interest', 'Committee analytics'] if pg == 'admin' else ['Committees', 'Decisions', 'Committee analytics']
        items = []
        for lab in labels:
            it = clone(st.group(0), lab, phone, own)
            # Home's approver variant (Imran Hossain) holds no seat: no Decisions, no Committee analytics
            if own == 'Home' and lab in ('Decisions', 'Committee analytics'):
                it = '<sc-if value="{{showSeat}}" hint-placeholder-val="{{true}}">' + it + '</sc-if>'
            items.append(it)
        sep = '\n      ' if phone else '\n      '
        s = s[:st.end()] + sep + sep.join(items) + s[st.end():]
    if pg == 'admin':
        mt = find_item(s, 'Memo types', phone)
        if mt and not find_item(s, 'Committee types', phone):
            s = s[:mt.end()] + '\n      ' + clone(mt.group(0), 'Committee types', phone, own) + s[mt.end():]
    # the account menu, where a board draws it open
    sec = re.search(r'<a href="[^"]*" role="menuitem" class="ghost"[^>]*>\s*<svg[^>]*>(?:(?!</a>).)*?</svg>\s*\n\s*My security\s*\n\s*</a>', s, flags=re.S)
    if sec and 'My committees' not in s[sec.start():sec.start() + 6000]:
        mk = lambda lab: re.sub(r'(</svg>\s*\n\s*)My security', lambda m: m.group(1) + lab,
                                re.sub(r'(<svg[^>]*>).*?(</svg>)', lambda m: m.group(1) + ICON[lab] + m.group(2),
                                       re.sub(r'href="[^"]*"', f'href="{BOARD[lab]}.dc.html"', sec.group(0), count=1), count=1, flags=re.S), count=1)
        s = s[:sec.end()] + '\n          ' + mk('My committees') + '\n          ' + mk('My meetings') + s[sec.end():]
    if own == 'Home' and '{{showSeat}}' in s and 'showSeat:' not in s:
        s = s.replace('showAdmin: HEAD,', 'showAdmin: HEAD, showSeat: HEAD,', 1)
    if s != o: p.write_text(s); changed.append(name)
print(len(changed), 'boards changed')
