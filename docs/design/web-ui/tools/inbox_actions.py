"""The Inbox's "My actions" tab (InboxPage.tsx and actions/MyActions.tsx on master, Phase 4 E07 flow AK).

My actions sits beside My tasks for people with committee actions. Three lists, each with its count: To do, To verify
(actions marked done that you check) and I'm involved (someone else's action you help with). Rows by due date, the
overdue first: the colour in words with its icon ("Overdue", "Due soon", "On track", "Done, to be verified"), the
action's reference and title, "Committee · due 28 Nov (originally 14 Nov, revised once)", and Open. A key explains the
colours. Empty lists say what would appear. Wording from actions/messages.ts.

Adds the tab to every Inbox board (Main, InboxWatching, InboxTeam, InboxReading and the phone boards), its content where
the board shows other tabs, and the "Inbox · My actions" boards (InboxActions, InboxActionsPhone: My tasks' boards
opened on the tab, with a `list` tweak for the three lists and an `empty` tweak). Rows open Action(Phone).dc.html on the
Committees page. Run after committee_nav.py; idempotent.
"""
import json, re
from pathlib import Path
proj = Path('canvas/project')

DOT = {'red': 'var(--danger-fg)', 'amber': 'var(--warn-fg)', 'green': 'var(--ok-fg)', 'blue': 'var(--info-fg)'}
ACT_JS = r"""
    // My actions: GET /me/actions?tab=mine|verify|involved (each page carries the three counts and the key's due-soon days).
    const actList = st.actList || this.props.list || 'mine';
    const RAG = { red: 'border: 1px solid var(--danger-border); background: var(--danger-bg); color: var(--danger-fg)', amber: 'border: 1px solid var(--warn-border); background: var(--warn-bg); color: var(--warn-fg)',
                  green: 'border: 1px solid var(--ok-border); background: var(--ok-bg); color: var(--ok-fg)', blue: 'border: 1px solid var(--info-fg); background: var(--info-bg); color: var(--info-fg)' };
    const A = (rag, word, ref, title, committee, due) => ({ rag: rag, word: word, ref: ref, title: title, line: committee + ' · ' + due });
    const ACTS = {
      mine: [A('red', 'Overdue', 'MCC A12/2026', 'Report the security cover of Meghna Agro after the revaluation', 'Management Credit Committee', 'due 12 Nov'),
             A('amber', 'Due soon', 'MCC A14/2026', 'Re-run the stress test on the agro portfolio', 'Management Credit Committee', 'due 19 Nov'),
             A('green', 'On track', 'BRC A9/2026', 'Update the credit risk appetite limits for SME lending', 'Board Risk Committee', 'due 28 Nov (originally 14 Nov, revised once)')],
      verify: [A('blue', 'Done, to be verified', 'MCC A10/2026', 'Collect the missing guarantees for Padma Textiles', 'Management Credit Committee', 'marked done by Tanvir Ahmed on 16 Nov')],
      involved: [A('amber', 'At risk', 'BRC A7/2026', 'Close the audit finding on collateral records', 'Board Risk Committee', 'due 25 Nov'),
                 A('green', 'On track', 'MCC A11/2026', 'Review the watch list for the jute sector', 'Management Credit Committee', 'due 4 Dec')]
    };
    const EMPTY_ACT = { mine: 'You have no actions. Actions given to you by a committee will appear here.', verify: 'Nothing is waiting for you to verify. Actions marked as done that you check will appear here.',
                        involved: 'You are not named on anyone else’s action. Actions you help with will appear here.' };
    const actRows = this.props.empty ? [] : ACTS[actList];
    const listBase = 'display: inline-flex; align-items: center; height: ' + (PHONE_ACT ? '44px' : '32px') + '; padding: 0 12px; border-radius: 8px; font-size: ' + (PHONE_ACT ? '14px' : '13px') + '; font-weight: 500; cursor: pointer; white-space: nowrap; flex-shrink: 0; ';
    const actVals = {
      isActions: tab === 'actions',
      actLists: [['mine', 'To do'], ['verify', 'To verify'], ['involved', 'I’m involved']].map(([id, l]) => ({ label: l + ' (' + (this.props.empty ? 0 : ACTS[id].length) + ')', aria: id === actList ? 'true' : 'false', pick: () => this.setState({ actList: id }),
        style: listBase + (id === actList ? 'border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)' : 'border: 1px solid var(--border); background: var(--bg); color: var(--fg)') })),
      acts: actRows.map((a, i) => Object.assign({}, a, { ragStyle: 'flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: 6px; font-size: 12px; font-weight: 500; white-space: nowrap; ' + RAG[a.rag],
        dot: 'width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex-shrink: 0', rowStyle: (i > 0 ? 'border-top: 1px solid var(--hover); ' : '') })),
      hasActs: actRows.length > 0, noActs: actRows.length === 0, actEmpty: EMPTY_ACT[actList]
    };
"""
KEY = ('<div aria-label="Key" role="group" style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; font-size: 12px; color: var(--muted-fg)"><span style="font-weight: 600; color: var(--text-2)">Key</span>'
       + ''.join(f'<span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="width: 8px; height: 8px; border-radius: 50%; background: {DOT[c]}"></span>{t}</span>'
                 for c, t in (('red', 'Overdue or off track'), ('amber', 'Due within 3 working days, at risk, or no recent update'), ('green', 'On track'), ('blue', 'Done, to be verified')))
       + '</div>')

def block(phone):
    pad = 'margin: 0 16px; ' if phone else ''
    row = ('display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 12px 16px; color: var(--fg); text-decoration: none' if phone
           else 'display: flex; align-items: center; gap: 16px; min-height: 56px; padding: 10px 16px; color: var(--fg); text-decoration: none')
    return f'''
    <!-- My actions -->
    <sc-if value="{{{{isActions}}}}" hint-placeholder-val="{{{{false}}}}">
      <div style="display: flex; flex-direction: column; gap: 12px; {"padding: 4px 0 16px" if phone else ""}">
        <div role="group" aria-label="Which actions" style="display: flex; gap: 8px; {"overflow-x: auto; padding: 0 16px; scrollbar-width: none" if phone else "flex-wrap: wrap"}"><sc-for list="{{{{actLists}}}}" as="al" hint-placeholder-count="3"><button type="button" aria-pressed="{{{{al.aria}}}}" onClick="{{{{al.pick}}}}" style="{{{{al.style}}}}">{{{{al.label}}}}</button></sc-for></div>
        <sc-if value="{{{{hasActs}}}}" hint-placeholder-val="{{{{true}}}}">
        <ul style="list-style: none; {pad}padding: 0; {"" if phone else "margin: 0; "}border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--card)">
          <sc-for list="{{{{acts}}}}" as="ac" hint-placeholder-count="3">
            <li style="{{{{ac.rowStyle}}}}"><a href="Action{"Phone" if phone else ""}.dc.html" class="hrow" style="{row}">
              {"" if phone else '<span style="flex-shrink: 0; width: 170px">'}<span style="{{{{ac.ragStyle}}}}"><span aria-hidden="true" style="{{{{ac.dot}}}}"></span>{{{{ac.word}}}}</span>{"" if phone else "</span>"}
              <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 500"><span style="font-family: 'Geist Mono', ui-monospace, monospace; font-size: 12px; font-variant-numeric: tabular-nums">{{{{ac.ref}}}}</span> {{{{ac.title}}}}</span><span style="font-size: 13px; color: var(--muted-fg)">{{{{ac.line}}}}</span></span>
              {"" if phone else '<span aria-hidden="true" style="font-size: 13px; font-weight: 500; text-decoration: underline; text-underline-offset: 4px">Open</span>'}
            </a></li>
          </sc-for>
        </ul>
        </sc-if>
        <sc-if value="{{{{noActs}}}}" hint-placeholder-val="{{{{false}}}}"><div style="{pad}padding: {"40px 20px" if phone else "48px 24px"}; border: 1px dashed var(--border); border-radius: 10px; text-align: center; font-size: 14px; color: var(--muted-fg)">{{{{actEmpty}}}}</div></sc-if>
        <div style="{pad}">{KEY}</div>
      </div>
    </sc-if>
'''

changed = []
for name in ('Main.dc.html', 'InboxWatching.dc.html', 'InboxTeam.dc.html', 'InboxReading.dc.html', 'Phone.dc.html', 'InboxWatchingPhone.dc.html', 'InboxTeamPhone.dc.html'):
    p = proj / name; s = p.read_text()
    if "id: 'actions', label: 'My actions'" in s: continue
    phone = 'Phone' in name
    s = s.replace("      { id: 'tasks', label: 'My tasks', count: data.length },\n", "      { id: 'tasks', label: 'My tasks', count: data.length },\n      { id: 'actions', label: 'My actions', count: 3 },\n", 1)
    s = s.replace('"options":["tasks","drafts","sent","closed","watching","team"]', '"options":["tasks","actions","drafts","sent","closed","watching","team"]', 1)
    s = s.replace('"$preview"', '"list":{"editor":"enum","options":["mine","verify","involved"],"default":"mine"},"empty":{"editor":"boolean","default":false},"$preview"', 1) if '"list":{' not in s else s
    i = s.index('    const tabDefs = [')
    s = s[:i] + ACT_JS.replace('PHONE_ACT', 'true' if phone else 'false').lstrip('\n') + s[i:]
    s = s.replace("notTasks: tab !== 'tasks' && tab !== 'watching' && tab !== 'team',", "notTasks: tab !== 'tasks' && tab !== 'watching' && tab !== 'team' && tab !== 'actions', ...actVals,", 1)
    anchor = '    <sc-if value="{{notTasks}}" hint-placeholder-val="{{false}}">' if phone else '      <!-- Empty state for other tabs -->'
    if anchor in s: s = s.replace(anchor, block(phone).lstrip('\n') + '\n' + anchor, 1)
    p.write_text(s); changed.append(name)

# the "Inbox · My actions" boards: My tasks' boards opened on the tab
for src, dst, title in (('Main.dc.html', 'InboxActions.dc.html', 'Inbox · My actions'), ('Phone.dc.html', 'InboxActionsPhone.dc.html', 'Inbox · My actions on a phone')):
    s = (proj / src).read_text()
    s = s.replace('"options":["tasks","actions","drafts","sent","closed","watching","team"],"default":"tasks"', '"options":["tasks","actions","drafts","sent","closed","watching","team"],"default":"actions"', 1)
    s = re.sub(r'<title>[^<]*</title>', f'<title>{title}</title>', s, count=1)
    if not (proj / dst).exists() or (proj / dst).read_text() != s:
        (proj / dst).write_text(s); changed.append(dst)

c = proj / 'canvas.json'; d = json.loads(c.read_text())
team = d['boards']['InboxTeam.dc.html']
for k, v in (('InboxActions.dc.html', {'x': 0, 'y': team['y'], 'w': 1440, 'h': team.get('h', 900), 'title': 'Inbox · My actions — Desktop', 'expand': 'fill', 'is_interactive': True}),
             ('InboxActionsPhone.dc.html', {'x': 1520, 'y': team['y'], 'w': 390, 'h': 844, 'title': 'Inbox · My actions — Phone', 'is_interactive': True})):
    if k not in d['boards']:
        d['boards'][k] = v; d['order'].append(k); changed.append(k + ' (canvas)')
if 'InboxActionsTitle' not in d['notes']:
    d['notes']['InboxActionsTitle'] = dict(d['notes']['InboxTeamTitle'], text='Inbox · My actions')
    if 'noteOrder' in d: d['noteOrder'].append('InboxActionsTitle')
    changed.append('title note')
c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print(changed or 'nothing to do')

# a side note on what committees changed on the existing screens (tools/layout.py keeps it beside this row)
c = proj / 'canvas.json'; d = json.loads(c.read_text())
if 'committeesNote' not in d['notes']:
    d['notes']['committeesNote'] = {'x': 2720, 'y': d['boards']['InboxActions.dc.html']['y'], 'w': 620, 'size': 24, 'fill': 'blue', 'text':
        'Committees on the existing screens (master, 29 Nov)\n\n'
        '• Sidebar: Committees, Decisions, Declarations of interest, Committee analytics (by seat or permission); Committee types under Administration. Account menu: My committees, My meetings.\n'
        '• Home: My meetings and My committees, for people on a committee.\n'
        '• Inbox: My actions (this row): To do, To verify, I’m involved, with the colour key.\n'
        '• Memo: the committee step on the route; the Committees panel and history on Approved; open state and “Raised from action” on Memo page parts, section 10.\n'
        '• Workflow builder: “Escalate to a committee” step. Notifications and settings: meeting and committee notices, Meeting invitations.\n'
        '• Language and terms: the committee term. Administration overview: Committee types.\n'
        '• The committee pages themselves come next, on their own canvas page. Details: NOTES.md, “Committees on the existing screens”.'}
    if 'noteOrder' in d and 'committeesNote' not in d['noteOrder']: d['noteOrder'].append('committeesNote')
    c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':'))); print('committees note added')
