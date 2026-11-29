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
