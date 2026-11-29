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
