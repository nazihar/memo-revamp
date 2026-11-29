"""The memo page and committees (memo/MemoCommittees.tsx, actions/ActionLinks.tsx, memo-messages.ts on master).

The story on the boards: CR/2026/0142 is a large credit, so its workflow escalates it to the Management Credit Committee
after the Chief Risk Officer, and waits for the committee's decision before the Managing Director.
- Memo (Farhana Rahman deciding, 17 Nov): the route shows the committee step still to come.
- Approved: the committee panel in the right column ("Committees": the paper, Decided, "Decided at MCC 12/2026 — Approved
  with conditions — MCC/2026/031" and its timeline), and the history entries the committee adds.
- Home's meeting of the committee is MCC 12/2026 on Wednesday 18 November, 09:00–10:30 (the paper is decided there,
  before the Managing Director approves at 11:05).
The open state of the panel ("With the Management Credit Committee", Accepted, "Next: decided at a meeting") and the
"Raised from action …" line are on Memo page parts (tools/parts.py, section 10). Papers open Paper(Phone).dc.html on
the Committees page. Idempotent.
"""
from pathlib import Path
proj = Path('canvas/project')
DOT = lambda done: f'<span aria-hidden="true" style="flex-shrink: 0; width: 8px; height: 8px; margin-top: 5px; border-radius: 50%; {"background: var(--primary)" if done else "border: 1.5px solid var(--border-strong); box-sizing: border-box"}"></span>'
EVENTS = [('Sent to the Management Credit Committee', '17 Nov, 15:21 · Recorded by the system'), ('Accepted for the meeting of 18 Nov', '17 Nov, 16:10 · by Nasrin Akter'),
          ('Decided: approved with conditions', '18 Nov, 10:20 · MCC 12/2026')]

def panel(phone):
    tl = ''.join(f'<li style="display: flex; gap: 8px; font-size: 12px">{DOT(True)}<span style="display: flex; flex-direction: column"><span style="color: var(--fg)">{t}</span><span style="color: var(--muted-fg)">{w}</span></span></li>' for t, w in EVENTS)
    return f'''
          <section aria-labelledby="a-com-h" style="border: 1px solid var(--border); border-radius: 10px; padding: {"12px 14px" if phone else "14px 16px"}; display: flex; flex-direction: column; gap: 10px; background: var(--card)">
            <div style="display: flex; flex-direction: column; gap: 2px"><h2 id="a-com-h" style="margin: 0; font-size: 14px; font-weight: 600">Committees</h2><span style="font-size: 12px; color: var(--muted-fg)">Where this memo stands with each committee it was sent to, newest first.</span></div>
            <div style="display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px solid var(--hover)">
              <span style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px"><a href="Paper{"Phone" if phone else ""}.dc.html" style="font-size: {"14px" if phone else "13px"}; font-weight: 500; color: var(--fg)">Management Credit Committee</a><span style="display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 6px; border: 1px solid var(--ok-border); background: var(--ok-bg); color: var(--ok-fg); font-size: 11px; font-weight: 500">Decided</span></span>
              <span style="font-size: 13px; font-weight: 500">Decided at MCC 12/2026 — Approved with conditions — <span style="font-family: 'Geist Mono', ui-monospace, monospace; font-size: 12px">MCC/2026/031</span></span>
              <ol aria-label="What has happened to the paper" style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px">{tl}</ol>
            </div>
          </section>
'''

HIST_NEW = ("      { time: '18 Nov 10:20', who: 'Management Credit Committee', what: 'decided: approved with conditions (MCC/2026/031)', round: 2 },\n"
            "      { time: '17 Nov 15:21', who: 'System', what: 'sent the memo to the Management Credit Committee', round: 2 },\n")
ROUTE_NEW = "      { state: 'upcoming', title: 'Management Credit Committee', who: 'Waits for the committee’s decision', status: 'Not yet · meeting of 18 Nov' },\n"
changed = []
for name in ('Approved.dc.html', 'ApprovedPhone.dc.html'):
    p = proj / name; s = o = p.read_text(); phone = 'Phone' in name
    if 'a-com-h' not in s:
        anchors = ['    <!-- More -->'] if phone else ['          <section aria-labelledby="a-people-h"']
        a = next((x for x in anchors if x in s), None)
        if a: s = s.replace(a, panel(phone).lstrip('\n') + a, 1)
        else: print('no anchor for the panel in', name)
    if 'decided: approved with conditions (MCC/2026/031)' not in s:
        h = "      { time: '17 Nov 15:20', who: 'Imran Hossain', what: 'approved, acting for Shirin Akter', round: 2 },\n"
        if h in s: s = s.replace(h, HIST_NEW + h, 1)
        elif not phone: print('no history anchor in', name)  # the phone board shows History as one row
    if s != o: p.write_text(s); changed.append(name)
for name in ('Memo.dc.html', 'MemoPhone.dc.html'):
    p = proj / name; s = o = p.read_text()
    a = "      { state: 'upcoming', title: 'Chief Risk Officer', who: 'Shirin Akter', status: 'Not yet' },\n"
    if 'Management Credit Committee' not in s and a in s: s = s.replace(a, a + ROUTE_NEW, 1)
    elif a not in s and 'Management Credit Committee' not in s: print('no route anchor in', name)
    if s != o: p.write_text(s); changed.append(name)
# Home: the committee's meeting is on 18 Nov (also in tools/committee_home.py)
for name in ('Home.dc.html', 'HomePhone.dc.html'):
    p = proj / name; s = o = p.read_text()
    s = s.replace("month: 'NOV', day: '19', committee: 'Management Credit Committee', number: 'MCC 12/2026', when: 'Thursday 19 November · 10:00–12:00'",
                  "month: 'NOV', day: '18', committee: 'Management Credit Committee', number: 'MCC 12/2026', when: 'Wednesday 18 November · 09:00–10:30'")
    if s != o: p.write_text(s); changed.append(name)
print(changed or 'nothing to do')

# the Approved board's right column is longer than the board; give it room (tools/layout.py spaces the rows)
import json
c = proj / 'canvas.json'; d = json.loads(c.read_text())
if d['boards']['Approved.dc.html']['h'] < 1600:
    d['boards']['Approved.dc.html']['h'] = 1600; c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':'))); print('Approved 1600px')
if d['boards']['Memo.dc.html']['h'] < 1360:
    d['boards']['Memo.dc.html']['h'] = 1360; c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':'))); print('Memo 1360px')
