"""Committee and meeting notifications (notification-messages.ts and notification/Notifications.kt on master).

- Notifications (desktop and phone): four new samples in the app's in-app wording: the agenda changed and an action given
  (Memo approvals, WORKFLOW, where the app files committee papers, agendas, minutes and actions), an invitation (Meeting
  invitations, CALENDAR, new), and comments asked on draft minutes. A "Meeting invitations" filter and its calendar icon.
- Notification settings (desktop and phone): the "Meeting invitations" category, and the committee events named in the
  Memo approvals and Access and administration descriptions (terms of office and membership are ADMINISTRATION).
Links go to the boards of the Committees page (Meeting, Action, Minutes). Idempotent.
"""
import re
from pathlib import Path
proj = Path('canvas/project')
CAL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"></path><path d="M16 2v4"></path><rect width="18" height="18" x="3" y="4" rx="2"></rect><path d="M3 10h18"></path></svg>'
NEW = lambda ph: [
    ("{ id: 'n4', day: 'Yesterday',", f"      {{ id: 'm1', day: 'Today', cat: 'WORKFLOW', text: 'The agenda for Management Credit Committee on 18 Nov has changed', {'' if ph else 'sub: ' + repr('MCC 12/2026 · 2 changes since you last looked') + ', '}time: '07:30', href: 'Meeting{'Phone' if ph else ''}.dc.html' }},\n"),
    ("{ id: 'n4', day: 'Yesterday',", f"      {{ id: 'm2', day: 'Yesterday', cat: 'CALENDAR', text: 'You are invited to the meeting of Board Risk Committee on 3 Dec: tell us whether you will attend', {'' if ph else 'sub: ' + repr('BRC 6/2026 · 15:00–17:00, online · you attend as a guest') + ', '}time: '17:05', href: 'Meeting{'Phone' if ph else ''}.dc.html' }},\n"),
    ("{ id: 'n5', day: 'Yesterday',", f"      {{ id: 'm3', day: 'Yesterday', cat: 'WORKFLOW', text: 'Management Credit Committee has given you an action, due 19 Nov (MCC A14/2026)', {'' if ph else 'sub: ' + repr('Re-run the stress test on the agro portfolio') + ', '}time: '12:40', href: 'Action{'Phone' if ph else ''}.dc.html' }},\n"),
    ("{ id: 'n9', day: 'Earlier this week',", f"      {{ id: 'm4', day: 'Earlier this week', cat: 'WORKFLOW', text: 'Your comments on the draft minutes of Management Credit Committee on 5 Nov are asked for, by 20 Nov', {'' if ph else 'sub: ' + repr('MCC 11/2026') + ', '}time: 'Mon 09:15', href: 'Minutes{'Phone' if ph else ''}.dc.html' }},\n"),
]
changed = []
for name in ('Notifications.dc.html', 'NotificationsPhone.dc.html'):
    p = proj / name; s = o = p.read_text(); ph = 'Phone' in name
    if "id: 'm1'" in s: continue
    for anchor, add in NEW(ph):
        i = s.index('      ' + anchor) if ('      ' + anchor) in s else s.index(anchor)
        s = s[:i] + add + s[i:]
    s = s.replace("{ id: 'WORKFLOW', label: 'Memo approvals' },", "{ id: 'WORKFLOW', label: 'Memo approvals' }, { id: 'CALENDAR', label: 'Meeting invitations' },", 1)
    s = s.replace("{ id: 'WORKFLOW', label: 'Approvals' },", "{ id: 'WORKFLOW', label: 'Approvals' }, { id: 'CALENDAR', label: 'Meetings' },", 1)
    s = s.replace("isAdmin: d.cat === 'ADMINISTRATION',", "isAdmin: d.cat === 'ADMINISTRATION', isCalendar: d.cat === 'CALENDAR',", 1)
    s = s.replace("isAdmin: n.cat === 'ADMINISTRATION',", "isAdmin: n.cat === 'ADMINISTRATION', isCalendar: n.cat === 'CALENDAR',", 1)
    m = re.search(r'(\s*)<sc-if value="\{\{n\.isAdmin\}\}" hint-placeholder-val="\{\{false\}\}">.*?</sc-if>', s, flags=re.S)
    if m: s = s[:m.end()] + f'{m.group(1)}<sc-if value="{{{{n.isCalendar}}}}" hint-placeholder-val="{{{{false}}}}">{CAL}</sc-if>' + s[m.end():]
    if s != o: p.write_text(s); changed.append(name)

for name, full in (('Prefs.dc.html', True), ('PrefsPhone.dc.html', False)):
    p = proj / name; s = o = p.read_text()
    if "id: 'CALENDAR'" in s: continue
    if full:
        s = s.replace("desc: 'Tasks for you, reminders, overdue tasks, and your memos being decided, returned or rejected' },",
                      "desc: 'Tasks for you, reminders, overdue tasks, your memos being decided, returned or rejected, and committee papers, agendas, minutes and actions' },", 1)
        s = s.replace("      { id: 'ADMINISTRATION', label: 'Access and administration', desc: 'Roles given to you and changes an administrator made to your account' },",
                      "      { id: 'CALENDAR', label: 'Meeting invitations', desc: 'Invitations to committee meetings and changes to them; the email carries a calendar entry' },\n"
                      "      { id: 'ADMINISTRATION', label: 'Access and administration', desc: 'Roles given to you, your committee seats and terms of office, and changes an administrator made to your account' },", 1)
    else:
        s = s.replace("desc: 'Tasks for you, reminders, and your memos being decided' },", "desc: 'Tasks for you, reminders, your memos being decided, and committee papers and actions' },", 1)
        s = s.replace("      { id: 'ADMINISTRATION', label: 'Access and administration', desc: 'Roles given to you and changes to your account' },",
                      "      { id: 'CALENDAR', label: 'Meeting invitations', desc: 'Invitations to meetings and changes to them' },\n"
                      "      { id: 'ADMINISTRATION', label: 'Access and administration', desc: 'Roles given to you, committee seats, and changes to your account' },", 1)
    # invitations come in memo and by email (with the calendar entry) unless switched off
    s = s.replace("WATCHING: [true, false], ADMINISTRATION:", "WATCHING: [true, false], CALENDAR: [true, true], ADMINISTRATION:", 1)
    if "id: 'CALENDAR'" not in s: print('no anchor in', name)
    if s != o: p.write_text(s); changed.append(name)
print(changed or 'nothing to do')
