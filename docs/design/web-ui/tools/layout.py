"""Put the canvas rows back in reading order. Run after any script that adds or moves a board.

Each row is one screen: the desktop board at x 0 and its phone board at x 1520, with a title note above.
Rows are spaced by the taller board of the pair, so long galleries never run into the next row.
"""
import json
from pathlib import Path

proj = Path('canvas/project')
ROWS = [  # (desktop board, phone board or 'note:<key>' when there is none, title note key, title text or None to keep)
    ('Home', 'HomePhone', 'homeTitle', 'Home'),
    ('Main', 'Phone', 'inboxTitle', 'Inbox · My tasks'),
    ('InboxReading', 'note:InboxReadingPhone', 'InboxReadingTitle', None),
    ('InboxWatching', 'InboxWatchingPhone', 'InboxWatchingTitle', None),
    ('InboxTeam', 'InboxTeamPhone', 'InboxTeamTitle', None),
    ('InboxActions', 'InboxActionsPhone', 'InboxActionsTitle', None),
    ('NewMemo', 'NewMemoPhone', 'newMemoTitle', None),
    ('Draft', 'DraftPhone', 'draftTitle', None),
    ('Sent', 'SentPhone', 'sentTitle', None),
    ('Memo', 'MemoPhone', 'memoTitle', 'Memo in review (approver)'),
    ('Returned', 'ReturnedPhone', 'returnedTitle', None),
    ('Approved', 'ApprovedPhone', 'approvedTitle', None),
    ('Closed', 'ClosedPhone', 'closedTitle', None),
    ('Rejected', 'RejectedPhone', 'rejectedTitle', None),
    ('Withdrawn', 'WithdrawnPhone', 'withdrawnTitle', None),
    ('Cancelled', 'CancelledPhone', 'cancelledTitle', None),
    ('Discarded', 'DiscardedPhone', 'discardedTitle', None),
    ('Imported', 'ImportedPhone', 'importedTitle', None),
    ('Document', 'DocumentPhone', 'docTitle', None),
    ('MemoParts', 'MemoPartsPhone', 'memoPartsTitle', None),
    ('MemoDialogs', 'MemoDialogsPhone', 'memoDialogsTitle', None),
    ('StepUp', 'StepUpPhone', 'StepUpTitle', None),
    ('Search', 'SearchPhone', 'searchTitle', None),
    ('Saved', 'SavedPhone', 'savedTitle', None),
    ('Notifications', 'NotificationsPhone', 'notifTitle', None),
    ('Dashboard', 'DashboardPhone', 'dashTitle', None),
    ('Org', 'OrgPhone', 'orgTitle', None),
    ('Position', 'PositionPhone', 'positionTitle', None),
    ('Security', 'SecurityPhone', 'secTitle', None),
    ('Prefs', 'PrefsPhone', 'prefsTitle', None),
    ('SignIn', 'SignInPhone', 'signinTitle', None),
    ('Status', 'StatusPhone', 'statusTitle', None),
    ('States', 'StatesPhone', 'StatesTitle', None),
]

c = proj / 'canvas.json'
d = json.loads(c.read_text())
B, N = d['boards'], d['notes']
listed = {r[0] + '.dc.html' for r in ROWS} | {r[1] + '.dc.html' for r in ROWS if not r[1].startswith('note:')} | {'Rules.dc.html'}
others = [b for b, v in B.items() if v.get('page', 'screens') != 'screens']  # boards on other canvas pages stay where they are
missing = set(B) - listed - set(others)
if missing:
    raise SystemExit(f'Add these boards to ROWS first: {sorted(missing)}')
y = -1860
order = []
for desk, phone, note, title in ROWS:
    N[note]['y'], N[note]['x'] = y, 0
    if title:
        N[note]['text'] = title
    N[note].pop('page', None)
    by = y + 260
    B[desk + '.dc.html']['y'] = by
    order.append(desk + '.dc.html')
    if phone.startswith('note:'):  # no phone board: a note sits in its place
        N[phone[5:]]['y'], N[phone[5:]]['x'] = by, 1520
        ph = 0
    else:
        B[phone + '.dc.html']['y'] = by
        order.append(phone + '.dc.html')
        ph = B[phone + '.dc.html'].get('h', 844)
    y = by + max(B[desk + '.dc.html'].get('h', 900), ph) + 360
d['order'] = order + [b for b in d['order'] if b in others]
# side notes that belong to a row follow it
if 'homeDashNote' in N: N['homeDashNote']['y'] = B['Home.dc.html']['y']
if 'committeesNote' in N: N['committeesNote']['y'] = B['InboxActions.dc.html']['y']
c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print(f'{len(ROWS)} rows laid out')
