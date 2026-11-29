"""Home gains "My meetings" and "My committees" (HomePage.tsx and meetings/MyMeetings.tsx on master, flows N3 and L1).

The app shows a "My meetings" card once the person has a meeting coming up or under way (the next three, each with the
date and times, the committee and the meeting's number, how it is held, the agenda's state and "Will you attend?"),
and a "My committees" shortcut while they sit on a committee. On the boards both sit in the main column between Needs
your decision and Your memos, for Farhana Rahman only (seat on the Management Credit Committee); Home's `approver`
variant (Imran Hossain) has neither. Wording from meetings/messages.ts and meetings/replies/messages.ts.

Run after home_dash.py and committee_nav.py (it uses the {{showSeat}} hole); idempotent.
"""
import json
from pathlib import Path
proj = Path('canvas/project')
CAL = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"></path><path d="M16 2v4"></path><rect width="18" height="18" x="3" y="4" rx="2"></rect><path d="M3 10h18"></path></svg>'
MEET_JS = r"""
    // My meetings: GET /me/meetings (the next three coming up). A guest's card says so; the reply is the viewer's own.
    const chip = (tone) => 'display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 6px; font-size: 12px; font-weight: 500; white-space: nowrap; ' + (tone === 'ok' ? 'border: 1px solid var(--ok-border); background: var(--ok-bg); color: var(--ok-fg)' : 'border: 1px solid var(--border); color: var(--text-2)');
    const meetings = [
      { month: 'NOV', day: '18', committee: 'Management Credit Committee', number: 'MCC 12/2026', when: 'Wednesday 18 November · 09:00–10:30', how: 'In person · Board room, 7th floor, Head Office',
        agenda: 'Agenda published', agendaStyle: chip('ok'), news: '2 changes since you last looked', hasNews: true, guest: false, reply: 'Yes, in person', replyStyle: 'font-weight: 500' },
      { month: 'DEC', day: '3', committee: 'Board Risk Committee', number: 'BRC 6/2026', when: 'Thursday 3 December · 15:00–17:00', how: 'Online',
        agenda: 'Agenda not published yet', agendaStyle: chip(''), news: '', hasNews: false, guest: true, reply: 'Not yet', replyStyle: 'font-weight: 500; color: var(--warn-fg)' }
    ].map((m, i) => Object.assign({}, m, { rowStyle: 'display: flex; align-items: flex-start; gap: 14px; padding: 14px 16px' + (i > 0 ? '; border-top: 1px solid var(--hover)' : '') }));
"""

def desk():
    return f'''
          <!-- My meetings and My committees: only for people who sit on a committee or are invited to its meetings -->
          <sc-if value="{{{{showSeat}}}}" hint-placeholder-val="{{{{true}}}}">
          <section aria-labelledby="h-meet" style="display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px">
              <h2 id="h-meet" style="margin: 0; font-size: 14px; font-weight: 600">My meetings</h2>
              <a href="MyMeetings.dc.html" style="font-size: 13px; font-weight: 500; color: var(--fg)">All my meetings</a>
            </div>
            <ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--card)">
              <sc-for list="{{{{meetings}}}}" as="mt" hint-placeholder-count="2">
                <li style="{{{{mt.rowStyle}}}}">
                  <span aria-hidden="true" style="flex-shrink: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 48px; height: 52px; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle)"><span style="font-size: 10px; font-weight: 600; letter-spacing: 0.06em; color: var(--muted-fg)">{{{{mt.month}}}}</span><span style="font-size: 18px; line-height: 22px; font-weight: 600">{{{{mt.day}}}}</span></span>
                  <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px">
                    <span style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px"><a href="Meeting.dc.html" class="hlink" style="font-weight: 600; color: var(--fg); text-decoration: none">{{{{mt.committee}}}}</a><span style="font-family: 'Geist Mono', ui-monospace, monospace; font-size: 12px; color: var(--muted-fg)">{{{{mt.number}}}}</span></span>
                    <span style="font-size: 13px; color: var(--text-2)">{{{{mt.when}}}} · {{{{mt.how}}}}</span>
                    <span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 12px; color: var(--muted-fg)"><span style="{{{{mt.agendaStyle}}}}">{{{{mt.agenda}}}}</span><sc-if value="{{{{mt.hasNews}}}}" hint-placeholder-val="{{{{true}}}}"><span>{{{{mt.news}}}}</span></sc-if><sc-if value="{{{{mt.guest}}}}" hint-placeholder-val="{{{{false}}}}"><span>You attend as a guest.</span></sc-if></span>
                  </div>
                  <div style="flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 6px">
                    <span style="font-size: 12px; color: var(--muted-fg)">Will you attend? <span style="{{{{mt.replyStyle}}}}">{{{{mt.reply}}}}</span></span>
                    <a href="Meeting.dc.html" class="ghost" style="display: inline-flex; align-items: center; height: 28px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 12px; font-weight: 500; text-decoration: none">Open meeting</a>
                  </div>
                </li>
              </sc-for>
            </ul>
            <a href="MyCommittees.dc.html" class="hrow" style="display: flex; align-items: center; gap: 10px; padding: 10px 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--card); color: var(--fg); text-decoration: none; font-size: 13px">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--muted-fg)"><path d="M18 21a8 8 0 0 0-16 0"></path><circle cx="10" cy="8" r="5"></circle><path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3"></path></svg>
              <span style="flex: 1"><strong style="font-weight: 600">My committees</strong> · Management Credit Committee</span>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--muted-fg)"><path d="m9 18 6-6-6-6"></path></svg>
            </a>
          </section>
          </sc-if>

'''

def phone():
    return '''    <sc-if value="{{showSeat}}" hint-placeholder-val="{{true}}">
    <section aria-labelledby="ph-meet" style="display: flex; flex-direction: column; gap: 8px">
      <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px">
        <h2 id="ph-meet" style="margin: 0; font-size: 14px; font-weight: 600">My meetings</h2>
        <a href="MyMeetingsPhone.dc.html" style="display: inline-flex; align-items: center; min-height: 44px; margin: -12px 0; font-size: 13px; font-weight: 500; color: var(--fg)">All</a>
      </div>
      <ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--card)">
        <sc-for list="{{meetings}}" as="mt" hint-placeholder-count="2">
          <li style="{{mt.rowStyle}}">
            <span aria-hidden="true" style="flex-shrink: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 44px; height: 48px; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle)"><span style="font-size: 10px; font-weight: 600; letter-spacing: 0.06em; color: var(--muted-fg)">{{mt.month}}</span><span style="font-size: 17px; line-height: 20px; font-weight: 600">{{mt.day}}</span></span>
            <a href="MeetingPhone.dc.html" style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; color: var(--fg); text-decoration: none">
              <span style="font-size: 15px; font-weight: 600">{{mt.committee}}</span>
              <span style="font-size: 13px; color: var(--text-2)">{{mt.when}}</span>
              <span style="font-size: 12px; color: var(--muted-fg)">{{mt.agenda}} · Will you attend? <span style="{{mt.replyStyle}}">{{mt.reply}}</span></span>
            </a>
          </li>
        </sc-for>
      </ul>
      <a href="MyCommitteesPhone.dc.html" style="display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--card); color: var(--fg); text-decoration: none; font-size: 14px"><span style="flex: 1"><strong style="font-weight: 600">My committees</strong> · Management Credit Committee</span><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--muted-fg)"><path d="m9 18 6-6-6-6"></path></svg></a>
    </section>
    </sc-if>
'''

changed = []
for name, block, anchor in (('Home.dc.html', desk(), '          <!-- Your memos -->'), ('HomePhone.dc.html', phone(), '    <sc-if value="{{showDash}}" hint-placeholder-val="{{true}}">\n    <section aria-labelledby="ph-unit"')):
    p = proj / name; s = p.read_text()
    if 'h-meet' in s or 'ph-meet' in s: continue
    assert s.count(anchor) == 1, (name, anchor)
    s = s.replace(anchor, block.lstrip('\n') + anchor, 1)
    if name == 'HomePhone.dc.html':
        s = s.replace("    const closeNav = () => this.setState({ navOpen: false });", MEET_JS.replace("'display: flex; align-items: flex-start; gap: 14px; padding: 14px 16px'", "'display: flex; align-items: flex-start; gap: 12px; padding: 12px 14px'") + "    const closeNav = () => this.setState({ navOpen: false });", 1)
        s = s.replace('      unit: unit, showDash: HEAD,', '      meetings: meetings, unit: unit, showDash: HEAD,', 1)
        # the phone drawer's Decisions / Committee analytics use {{showSeat}} too; make sure it is returned once
    else:
        s = s.replace("    const closeNav = () => this.setState({ navOpen: false });", MEET_JS + "    const closeNav = () => this.setState({ navOpen: false });", 1)
        s = s.replace('showSeat: HEAD,', 'showSeat: HEAD, meetings: meetings,', 1)
    p.write_text(s); changed.append(name)

# Home gets taller; tools/layout.py spaces the rows and keeps the Home note beside the board
c = proj / 'canvas.json'; d = json.loads(c.read_text())
if d['boards']['Home.dc.html']['h'] < 1400:
    d['boards']['Home.dc.html']['h'] = 1400
    c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':'))); changed.append('canvas.json')
print(changed or 'nothing to do')

# the next three meetings include ALCO 11/2026 (Tue 24 Nov), as My meetings and My committees show; idempotent
ALCO = ("      { month: 'NOV', day: '24', committee: 'Asset Liability Committee', number: 'ALCO 11/2026', when: 'Tuesday 24 November · 15:00–16:30', how: 'Hybrid · Board room, 7th floor, Head Office',\n"
        "        agenda: 'Agenda published', agendaStyle: chip('ok'), news: '', hasNews: false, guest: false, reply: 'Yes, online', replyStyle: 'font-weight: 500' },\n")
for name in ('Home.dc.html', 'HomePhone.dc.html'):
    f = proj / name; t = f.read_text()
    if 'ALCO 11/2026' in t: continue
    a = "guest: false, reply: 'Yes, in person', replyStyle: 'font-weight: 500' },\n"
    i = t.index(a, t.index("number: 'MCC 12/2026'")) + len(a)
    f.write_text(t[:i] + ALCO + t[i:]); print('ALCO meeting on', name)

# ---------------------------------------------------------------- IMPROVEMENTS 58: a secretary's card on Home (designed)
# viewer `secretary` (Nasrin Akter, secretary of the Management Credit Committee) and "Your committee work": per committee she
# runs, what waits for her, each line linking to the page where it is done. Only lines with something in them show.
WORK = [  # count, text, sub, href, tone
    ('2', 'Papers waiting for triage', 'Oldest: 6 days, CR/2026/0158 Limit increase for Rupali Foods', 'Committee', 'warn'),
    ('3', 'Changes not published on the agenda of MCC 12/2026', 'The meeting is tomorrow at 09:00: publish revision 3', 'Agenda', 'warn'),
    ('1', 'Suggestion on the draft minutes of MCC 11/2026 to answer', 'Comments close on Friday 20 November', 'Minutes', ''),
    ('1', 'Invitation not delivered', 'Mahmud Karim: the update of 17 Nov, 16:20 failed', 'Meeting', 'danger'),
    ('1', 'Action to verify', 'MCC A10/2026 Collect the missing guarantees for Padma Textiles', 'Action', ''),
]
def _work_js(phone):
    sfx = 'Phone' if phone else ''
    tone = {'warn': 'border: 1px solid var(--warn-border); background: var(--warn-bg); color: var(--warn-fg)', 'danger': 'border: 1px solid var(--danger-border); background: var(--danger-bg); color: var(--danger-fg)', '': 'border: 1px solid var(--border); color: var(--text-2)'}
    rows = ',\n'.join("      { count: '%s', text: '%s', sub: '%s', href: '%s%s.dc.html', countStyle: 'flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; min-width: 28px; height: 24px; padding: 0 6px; border-radius: 12px; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; %s' }"
                      % (c, t, s.replace("'", "\\'"), h, sfx, tone[k]) for c, t, s, h, k in WORK)
    return "    const work = [\n" + rows + "\n    ].map((w, i) => Object.assign({}, w, { rowStyle: 'display: flex; align-items: center; gap: 12px; padding: " + ("12px 14px" if phone else "10px 14px 10px 16px") + "; color: var(--fg); text-decoration: none' + (i > 0 ? '; border-top: 1px solid var(--hover)' : '') }));\n"
CHEV = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0; color: var(--muted-fg)"><path d="m9 18 6-6-6-6"></path></svg>'
def _work_html(phone):
    sfx = 'Phone' if phone else ''
    return (f'''          <!-- Your committee work (IMPROVEMENTS 58): for secretaries, per committee they run -->
          <sc-if value="{{{{showWork}}}}" hint-placeholder-val="{{{{false}}}}">
          <section aria-labelledby="h-work" style="display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px">
              <h2 id="h-work" style="margin: 0; font-size: 14px; font-weight: 600">Your committee work</h2>
              <a href="Committee{sfx}.dc.html" style="font-size: 13px; font-weight: 500; color: var(--fg)">Open the committee</a>
            </div>
            <div style="border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--card)">
              <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; padding: 12px 16px; border-bottom: 1px solid var(--hover)"><a href="Committee{sfx}.dc.html" style="font-weight: 600; color: var(--fg); text-decoration: none">Management Credit Committee</a><span style="font-size: 13px; color: var(--muted-fg)">You are its secretary</span></div>
              <ul style="list-style: none; margin: 0; padding: 0">
                <sc-for list="{{{{work}}}}" as="w" hint-placeholder-count="5"><li><a href="{{{{w.href}}}}" style="{{{{w.rowStyle}}}}"><span style="{{{{w.countStyle}}}}">{{{{w.count}}}}</span><span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><span style="font-size: {"14px" if phone else "13px"}; font-weight: 500">{{{{w.text}}}}</span><span style="font-size: 12px; color: var(--muted-fg)">{{{{w.sub}}}}</span></span>{CHEV}</a></li></sc-for>
              </ul>
            </div>
          </section>
          </sc-if>
''')
SEC_DESK = """    const SEC = (this.props.viewer || 'head') === 'secretary';
    const SX = {
      tiles: [{ label: 'Waiting for you', value: '1', sub: 'Oldest: 0–2 working days', href: 'Main.dc.html' }, { label: 'Overdue', value: '0', sub: 'Nothing overdue', href: 'Main.dc.html' },
              { label: 'Your memos in review', value: '0', sub: 'None', href: 'Main.dc.html' }, { label: 'Returned to you', value: '0', sub: 'Nothing to change', href: 'Main.dc.html' }],
      tasks: [{ subject: 'Secretariat stationery budget, FY2027', ref: 'FIN/2026/0331', action: 'Give opinion', due: 'Due in 4 days', kind: 'later' }],
      mine: [{ subject: 'Committee calendar 2027', where: 'Not submitted · changed 12 Nov', status: 'Draft', href: 'Draft.dc.html' }],
      notes: [{ text: 'The invitation update to Mahmud Karim was not delivered', time: '16:21', unread: true, urgent: true }, { text: 'Farhana Rahman suggested a correction to the minutes of MCC 11/2026', time: 'Yesterday', unread: true },
              { text: 'Abdul Kader agreed the agenda of MCC 12/2026', time: '10 Nov', unread: false }],
      saved: ['Papers for the Management Credit Committee'],
      me: { name: 'Nasrin Akter', first: 'Nasrin', initials: 'NA', email: 'n.akter@[domain]' } };
"""
SEC_PHONE = """    const SEC = (this.props.viewer || 'head') === 'secretary';
    const SX = {
      tiles: [{ label: 'Waiting for you', value: '1', href: 'Phone.dc.html' }, { label: 'Overdue', value: '0', href: 'Phone.dc.html' }, { label: 'In review', value: '0', href: 'Phone.dc.html' }, { label: 'Returned to you', value: '0', href: 'Phone.dc.html' }],
      tasks: [{ subject: 'Secretariat stationery budget, FY2027', ref: 'FIN/2026/0331', action: 'Give opinion', due: 'In 4 days', s: 'border: 1px solid var(--border); color: var(--text-2)' }],
      mine: [{ subject: 'Committee calendar 2027', where: 'Not submitted', status: 'Draft', href: 'DraftPhone.dc.html', s: 'border: 1px solid var(--border); color: var(--text-2)' }],
      notes: [{ text: 'The invitation update to Mahmud Karim was not delivered', time: '16:21', unread: true, urgent: true }, { text: 'Farhana Rahman suggested a correction to the minutes of MCC 11/2026', time: 'Yesterday', unread: true }],
      me: { name: 'Nasrin Akter', first: 'Nasrin', initials: 'NA' } };
"""
for name in ('Home.dc.html', 'HomePhone.dc.html'):
    f = proj / name; t = f.read_text(); ph = 'Phone' in name
    if 'const SEC =' in t: continue
    t = t.replace('"viewer":{"editor":"enum","options":["head","approver"],"default":"head"}', '"viewer":{"editor":"enum","options":["head","approver","secretary"],"default":"head"}', 1)
    t = t.replace("    const HEAD = (this.props.viewer || 'head') === 'head';\n", "    const HEAD = (this.props.viewer || 'head') === 'head';\n" + (SEC_PHONE if ph else SEC_DESK) + _work_js(ph), 1)
    for k in ('tiles', 'tasks', 'mine', 'notes') + (() if ph else ('saved',)):
        a = f'    const {k} = (HEAD ? ['
        assert a in t, (name, k); t = t.replace(a, f'    const {k} = (SEC ? SX.{k} : HEAD ? [', 1)
    if ph:
        t = t.replace("showSeat: HEAD, inboxCount: HEAD ? '8' : '6', ageLine: HEAD ? 'Oldest waiting: 6–10 working days.' : 'Oldest waiting: 3–5 working days.',",
                      "showSeat: HEAD || SEC, inboxCount: SEC ? '1' : HEAD ? '8' : '6', ageLine: SEC ? 'Oldest waiting: 0–2 working days.' : HEAD ? 'Oldest waiting: 6–10 working days.' : 'Oldest waiting: 3–5 working days.', showWork: SEC, work: work,", 1)
        t = t.replace("      me: HEAD ? { name: 'Farhana Rahman', first: 'Farhana', initials: 'FR' }", "      me: SEC ? SX.me : HEAD ? { name: 'Farhana Rahman', first: 'Farhana', initials: 'FR' }", 1)
        t = t.replace("      meetings: meetings, unit: unit,", "      meetings: SEC ? meetings.slice(0, 1) : meetings, unit: unit,", 1)
        i = t.index('<h2 id="ph-meet"'); j = t.rfind('<sc-if value="{{showSeat}}"', 0, i); j = t.rfind('\n', 0, j) + 1
    else:
        t = t.replace("showSeat: HEAD, meetings: meetings, moreText: HEAD ? '3 more in your Inbox, none due this week.' : '2 more in your Inbox, none due this week.', inboxCount: HEAD ? '8' : '6',",
                      "showSeat: HEAD || SEC, meetings: SEC ? meetings.slice(0, 1) : meetings, moreText: SEC ? 'Nothing else in your Inbox.' : HEAD ? '3 more in your Inbox, none due this week.' : '2 more in your Inbox, none due this week.', inboxCount: SEC ? '1' : HEAD ? '8' : '6', showWork: SEC, work: work,", 1)
        t = t.replace("      me: HEAD ? { name: 'Farhana Rahman', first: 'Farhana', initials: 'FR', email: 'f.rahman@[domain]' }", "      me: SEC ? SX.me : HEAD ? { name: 'Farhana Rahman', first: 'Farhana', initials: 'FR', email: 'f.rahman@[domain]' }", 1)
        j = t.index('          <!-- My meetings and My committees')
    assert 'showWork: SEC' in t and 'SEC ? SX.me' in t, name
    t = t[:j] + _work_html(ph) + t[j:]
    f.write_text(t); print('secretary viewer and committee work on', name)
