"""Adds the admin pages and the operator console to the one list of API changes the design needs: the "API changes"
note on the Screens page and the same section in NOTES.md. Idempotent: does nothing when the items are already there."""
import json
from pathlib import Path
proj = Path('canvas/project')
ADD = ('\n\nAdmin pages (/api/v1/admin)\nNothing new. Each area note says what it reads; the overview’s “Waiting for you” reads existing lists, in several calls.'
       '\n\nOperator console (/api/v1/platform)'
       '\n12. Organisations list — hasAdmin on each row (today only the single view has it), and status and hasAdmin filters, for the Administrator column and the All / Active / Suspended / No administrator tabs.'
       '\n13. Platform audit — the organisation’s name with each entry that concerns one, so the Object column can name it and link to it.')
MARK = 'Operator console (/api/v1/platform)'

c = proj / 'canvas.json'; d = json.loads(c.read_text())
note = d['notes']['apiChanges']
if MARK not in note['text']:
    note['text'] = note['text'].rstrip() + ADD
    c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':'))); print('canvas note updated')

n = Path('NOTES.md'); s = n.read_text()
if MARK not in s:
    anchor = '\n## Behaviour notes'
    assert s.count(anchor) == 1
    s = s.replace(anchor, ADD.replace('\n\n', '\n\n', 1).rstrip() + '\n' + anchor, 1)
    n.write_text(s); print('NOTES.md updated')

# the committee pages, and the two improvements designed on top of them (for a later version); idempotent
ADD2 = ('\n\nCommittee pages (/api/v1/forums, meetings, resolutions, decisions, declarations, actions, analytics, admin/forum-types)'
        '\nNothing new: the boards show what the app reads today. Each page’s note in NOTES.md says which feature it follows.'
        '\n\nFor a later version (improvements designed on the canvas, not needed for this version)'
        '\n14. My committee work — one summary for Home’s “Your committee work” (IMPROVEMENTS 58): for each committee the person runs, papers waiting for triage, changes not published on the next agenda, suggestions on draft minutes to answer, invitations not delivered, actions to verify, late papers waiting for the chair, draft actions not sent.'
        '\n15. Impact of a committee type draft — for “Who this affects” (IMPROVEMENTS 33, 56): the committees using the type, their next meetings and new papers deadlines, whether each stays quorate under the new rule, and the open actions affected; and the count of committees on the list of types.')
MARK2 = 'Committee pages (/api/v1/forums'
c = proj / 'canvas.json'; d = json.loads(c.read_text())
note = d['notes']['apiChanges']
if MARK2 not in note['text']:
    note['text'] = note['text'].rstrip() + ADD2
    c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':'))); print('canvas note: committee pages')
n = Path('NOTES.md'); s = n.read_text()
if MARK2 not in s:
    anchor = '\n## Behaviour notes'
    assert s.count(anchor) == 1
    s = s.replace(anchor, ADD2.rstrip() + '\n' + anchor, 1)
    n.write_text(s); print('NOTES.md: committee pages')
