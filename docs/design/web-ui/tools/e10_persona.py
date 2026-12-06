"""Overview D10 (redesign E10 T4): the initiator's boards are seen by the initiator.

`Sent`, `Closed` and `Draft` show the memo as Tanvir Ahmed, its initiator, sees it ("Tanvir Ahmed (you)"), but
their shell was copied from the approver's boards: Farhana Rahman in the account menu, and her sidebar (Dashboard,
Decisions, Committee analytics, Administration > Overview and Audit). This puts Tanvir in the account menu and gives
him the sidebar `app/navigation.ts` would: a credit officer with no unit scope, no committee seat and no admin role
sees Home, Inbox, Saved searches, Status, Committees and Organisation.

One-time: checks each change before making it and stops if a board is not as expected. Do not rerun.
The phone boards draw no sidebar or account name, so they are unchanged.
"""

import re
import sys
from pathlib import Path

PROJECT = Path(__file__).resolve().parent.parent / 'canvas' / 'project'
BOARDS = ['Sent', 'Closed', 'Draft']
DROP = ['Dashboard', 'Decisions', 'CommitteeAnalytics']


def fix(text: str, name: str) -> str:
    for board in DROP:
        pattern = re.compile(r'\n\s*<a href="' + board + r'\.dc\.html" class="nav-item".*?</a>', re.S)
        text, n = pattern.subn('', text, count=1)
        if n != 1:
            sys.exit(f'{name}: no sidebar link to {board}')
    admin = re.compile(
        r'\n\s*<div style="display: flex; flex-direction: column; padding: 8px 0 0">\s*'
        r'<div class="grp-label"[^>]*>Administration</div>.*?</div>(?=\s*</nav>)',
        re.S,
    )
    text, n = admin.subn('', text, count=1)
    if n != 1:
        sys.exit(f'{name}: no Administration group')
    swaps = [
        ('aria-label="Account menu, Farhana Rahman"', 'aria-label="Account menu, Tanvir Ahmed"'),
        ('flex-shrink: 0">FR</span>', 'flex-shrink: 0">TA</span>'),
        ('line-height: 16px">Farhana Rahman</span>', 'line-height: 16px">Tanvir Ahmed</span>'),
        ('color: var(--muted-fg)">f.rahman@[domain]</span>', 'color: var(--muted-fg)">t.ahmed@[domain]</span>'),
    ]
    for old, new in swaps:
        if text.count(old) != 1:
            sys.exit(f'{name}: expected one {old!r}')
        text = text.replace(old, new)
    return text


def main() -> None:
    for name in BOARDS:
        path = PROJECT / f'{name}.dc.html'
        text = path.read_text(encoding='utf-8')
        if 'Account menu, Tanvir Ahmed' in text:
            print(f'{name}: already done')
            continue
        path.write_text(fix(text, name), encoding='utf-8', newline='\n')
        print(f'{name}: Tanvir Ahmed, initiator')


if __name__ == '__main__':
    main()
