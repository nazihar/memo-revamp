"""E06 close (redesign E06 T10, 2026-12-06): the design defects E06-D1 to E06-D23 fixed on the boards, to match the app.

The defects are listed in `docs/plan/web-redesign/epic-06-finding-account-org/design.md` §8. E06-D17 (the operator
console's sign-in frame) was dropped and is not touched here; the Op* boards are E08's. The copy comes from the app:
`features/search`, `features/notifications`, `features/dashboard`, `features/auth`, `features/health` and `features/org`.

Each edit is an exact replacement that must match once; a board already edited is left alone, so the script can run
again. Run from `docs/design/web-ui`, then check the boards with `tools/smoke.py`.
"""
import re
from pathlib import Path

proj = Path('canvas/project')


def sub(text, old, new, board, count=1):
    """Replace `old` by `new` exactly `count` times; skip when already done."""
    if new in text:
        return text
    n = text.count(old)
    assert n == count, f'{board}: expected {count} of {old[:80]!r}, found {n}'
    return text.replace(old, new)


def resub(text, pattern, repl, board, done):
    """Regex replacement for blocks; `done` is a string present once it has been applied."""
    if done in text:
        return text
    new, n = re.subn(pattern, repl, text, count=1, flags=re.S)
    assert n == 1, f'{board}: pattern {pattern[:80]!r} not found'
    return new


def edit(name, fn):
    path = proj / f'{name}.dc.html'
    before = path.read_text(encoding='utf-8')
    after = fn(before, name)
    if after != before:
        path.write_text(after, encoding='utf-8')
        print('edited', name)
    else:
        print('unchanged', name)


CHEVRONS = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0; color: var(--muted-fg)"><path d="m7 15 5 5 5-5"></path><path d="m7 9 5-5 5 5"></path></svg>'
CHEVRON_DOWN = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0; color: var(--muted-fg)"><path d="m6 9 6 6 6-6"></path></svg>'
CHECK = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>'
BOOKMARK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path></svg>'


# ---------------------------------------------------------------- Search (E06-D1, D2, D3)
def search(t, b):
    t = sub(t, '>Amount (BDT)</legend>', '>Amount</legend>', b)
    empty_clear = '              <button type="button" onClick="{{clearFilters}}" style="height: 32px; padding: 0 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 13px; font-weight: 500; cursor: pointer">Clear filters</button>\n'
    t = sub(t, empty_clear, '              <sc-if value="{{hasChips}}" hint-placeholder-val="{{false}}">\n  ' + empty_clear + '              </sc-if>\n', b)
    return t


def search_phone(t, b):
    t = sub(t, '>Amount (BDT)</legend>', '>Amount</legend>', b)
    t = sub(t, "showLabel: 'Show ' + shown.length + (shown.length === 1 ? ' result' : ' results')", "showLabel: 'Show results'", b)
    return t


# ---------------------------------------------------------------- Saved searches (E06-D1, D4)
def saved(t, b):
    return sub(t, "['f', 'Amount ≥ BDT 100,000,000']", "['f', 'Minimum: 100,000,000']", b)


SAVED_EMPTY = '''    <sc-if value="{{empty}}" hint-placeholder-val="{{false}}">
      <div style="display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 64px 24px; text-align: center">
        <span aria-hidden="true" style="display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 8px; background: var(--muted); color: var(--fg)">''' + BOOKMARK + '''</span>
        <span style="font-weight: 500; font-size: 16px">No saved searches yet</span>
        <span style="font-size: 14px; color: var(--muted-fg)">Run a search and choose Save this search.</span>
        <a href="SearchPhone.dc.html" style="display: inline-flex; align-items: center; justify-content: center; height: 44px; padding: 0 16px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 15px; font-weight: 500; text-decoration: none">Go to Search</a>
      </div>
    </sc-if>
'''


def saved_phone(t, b):
    t = sub(t, "'“exposure” · amount ≥ BDT 100,000,000 · from 1 Jan 2026'", "'“exposure” · Minimum: 100,000,000 · from 1 Jan 2026'", b)
    lead = '    <p style="margin: 0; padding: 12px 16px; font-size: 13px; color: var(--muted-fg)">Only you see these.'
    t = sub(t, lead, '    <sc-if value="{{hasItems}}" hint-placeholder-val="{{true}}">\n' + lead, b)
    t = sub(t, '    </ul>\n  </main>', '    </ul>\n    </sc-if>\n' + SAVED_EMPTY + '  </main>', b)
    t = sub(t, '"theme":{"editor":"enum","options":["system","light","dark"],"default":"system"},"$preview"',
            '"theme":{"editor":"enum","options":["system","light","dark"],"default":"system"},"empty":{"editor":"boolean","default":false},"$preview"', b)
    t = sub(t, 'const items = base.filter((s) => !deleted[s.id]).map(', 'const items = (this.props.empty ? [] : base.filter((s) => !deleted[s.id])).map(', b)
    t = sub(t, '      items: items,\n', '      items: items,\n      hasItems: items.length > 0,\n      empty: items.length === 0,\n', b)
    return t


# ---------------------------------------------------------------- Notifications (E06-D5, D6, D7, D23)
NOTE_DATA_OLD_TAIL = "{ id: 'n9', day: 'Earlier this week', cat: 'ADMINISTRATION', text: 'You were given the role Credit approver', sub: 'By the administrator, for Credit Risk', time: 'Sun 16:20', href: '#' }"
NOTE_DATA_NEW_TAIL = ("{ id: 'n9', day: 'Earlier this week', cat: 'ADMINISTRATION', text: 'You were given the role Credit approver', sub: 'For Credit Risk', time: 'Sun 16:20', href: '#' },\n"
                      "      { id: 'n10', day: 'Earlier this week', cat: 'WATCHING', text: '3 updates on memo PRC/2026/0091: you follow it', sub: 'Vendor onboarding for Rahman Traders', time: 'Sun 11:05', href: '#' },\n"
                      "      { id: 'n11', day: 'Older', cat: 'ADMINISTRATION', text: 'You were given the role Committee member', sub: 'For Board Secretariat', time: '16 Nov, 14:20', href: '#' }")


def notifications(t, b):
    t = sub(t, '>Show older</button>', '>Show more</button>', b)
    # D23: mentions and a memo's news are Memo approvals on the server; the sign-in notice names browser and system only.
    t = sub(t, "{ id: 'n3', day: 'Today', cat: 'WATCHING',", "{ id: 'n3', day: 'Today', cat: 'WORKFLOW',", b)
    t = sub(t, "{ id: 'n5', day: 'Yesterday', cat: 'WATCHING', text: 'There is news about memo CR/2025/0388', sub: 'Linked as followed up by CR/2026/0142',",
            "{ id: 'n5', day: 'Yesterday', cat: 'WORKFLOW', text: 'There is news about memo CR/2025/0388', sub: 'Credit line for Meghna Agro, 2025',", b)
    t = sub(t, "sub: 'Dhaka, Bangladesh · not you? Check your devices'", "sub: 'Chrome on Windows · Check your devices'", b)
    # D6: an Older group, and Show more.
    t = sub(t, NOTE_DATA_OLD_TAIL, NOTE_DATA_NEW_TAIL, b)
    t = sub(t, "n4: true, n5: true, n7: true, n9: true, n6: true, n8: false }", "n4: true, n5: true, n7: true, n9: true, n6: true, n8: false, n10: true, n11: true }", b)
    t = sub(t, "const groupsOrder = ['Today', 'Yesterday', 'Earlier this week'];", "const groupsOrder = ['Today', 'Yesterday', 'Earlier this week', 'Older'];", b)
    # D7: Meeting invitations has its own tile.
    t = sub(t, "      ADMINISTRATION: 'background: var(--muted); color: var(--text-2)'\n    };",
            "      ADMINISTRATION: 'background: var(--muted); color: var(--text-2)',\n      CALENDAR: 'background: var(--ok-bg); color: var(--ok-fg)'\n    };", b)
    return t


PHONE_FILTERS = '''  <div role="tablist" aria-label="Show" style="flex-shrink: 0; display: flex; gap: 6px; padding: 12px 16px 0">
    <sc-for list="{{views}}" as="v" hint-placeholder-count="2">
      <button type="button" role="tab" aria-selected="{{v.ariaSel}}" onClick="{{v.pick}}" style="{{v.style}}">
        {{v.label}}
        <sc-if value="{{v.hasCount}}" hint-placeholder-val="{{false}}">
          <span style="{{v.countStyle}}">{{v.count}}</span>
        </sc-if>
      </button>
    </sc-for>
  </div>
  <div class="chips" role="group" aria-label="Kind" style="flex-shrink: 0; display: flex; gap: 6px; padding: 10px 16px 12px; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid var(--hover)">
    <sc-for list="{{kinds}}" as="k" hint-placeholder-count="6">
      <button type="button" aria-pressed="{{k.ariaPressed}}" onClick="{{k.pick}}" style="{{k.style}}">{{k.label}}</button>
    </sc-for>
  </div>
'''

PHONE_ROW_OLD = '''                    <span style="font-size: 12px; line-height: 16px; color: var(--muted-fg)">{{n.kindLabel}} · {{n.time}}</span>
                  </a>
                </li>'''
PHONE_ROW_NEW = '''                    <sc-if value="{{n.hasSub}}" hint-placeholder-val="{{true}}"><span style="font-size: 12px; line-height: 16px; color: var(--muted-fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{n.sub}}</span></sc-if>
                    <span style="font-size: 12px; line-height: 16px; color: var(--muted-fg)">{{n.kindLabel}} · {{n.time}}</span>
                  </a>
                  <sc-if value="{{n.unread}}" hint-placeholder-val="{{false}}">
                    <button type="button" class="ghost" aria-label="{{n.markLabel}}" onClick="{{n.read}}" style="flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-top: 4px; border: 0; border-radius: 8px; background: transparent; color: var(--text-3)">''' + CHECK + '''</button>
                  </sc-if>
                </li>'''

PHONE_DATA = '''    const data = [
      { id: 'n1', day: 'Today', cat: 'WORKFLOW', text: 'Reminder: memo CR/2026/0142 is waiting for your decision', sub: 'Credit line renewal for Meghna Agro · Head of Credit review', time: '09:00', href: 'MemoPhone.dc.html' },
      { id: 'n2', day: 'Today', cat: 'WORKFLOW', text: 'Memo CR/2026/0142 is overdue', sub: 'Due yesterday at 17:00', time: '08:00', href: 'MemoPhone.dc.html', urgent: true },
      { id: 'n3', day: 'Today', cat: 'WORKFLOW', text: 'You were mentioned in a note on memo PRC/2026/0087', sub: 'Rafiq Chowdhury: “@Farhana can Credit confirm the vendor exposure?”', time: '08:42', href: '#' },
      { id: 'm1', day: 'Today', cat: 'WORKFLOW', text: 'The agenda for Management Credit Committee on 18 Nov has changed', sub: 'MCC 12/2026', time: '07:30', href: 'MeetingPhone.dc.html' },
      { id: 'm2', day: 'Yesterday', cat: 'CALENDAR', text: 'You are invited to the meeting of Board Risk Committee on 3 Dec: tell us whether you will attend', sub: 'BRC 6/2026 · 3 Dec, 15:00 · as a guest', time: '17:05', href: 'MeetingPhone.dc.html' },
      { id: 'n4', day: 'Yesterday', cat: 'WORKFLOW', text: 'Memo FIN/2026/0298 is waiting for your approval', sub: 'ATM fleet replacement, phase 2 · Risk review', time: '15:47', href: '#' },
      { id: 'm3', day: 'Yesterday', cat: 'WORKFLOW', text: 'Management Credit Committee has given you an action, due 19 Nov (MCC A14/2026)', sub: 'Re-run the stress test on the agro portfolio', time: '12:40', href: 'ActionPhone.dc.html' },
      { id: 'n5', day: 'Yesterday', cat: 'WORKFLOW', text: 'There is news about memo CR/2025/0388', sub: 'Credit line for Meghna Agro, 2025', time: '11:10', href: '#' },
      { id: 'n6', day: 'Yesterday', cat: 'SECURITY', text: 'New sign-in to your account from Chrome on Windows', sub: 'Chrome on Windows · Check your devices', time: '08:31', href: '#' },
      { id: 'n7', day: 'Earlier this week', cat: 'WORKFLOW', text: 'Memo AUD/2026/0021 was copied to you for information', sub: 'Internal audit plan 2027', time: 'Mon 13:10', href: '#' },
      { id: 'n8', day: 'Earlier this week', cat: 'WORKFLOW', text: 'Your changes to Credit memo — Meghna Agro.docx in the browser editor could not be saved', sub: '', time: 'Mon 10:02', href: '#', urgent: true },
      { id: 'm4', day: 'Earlier this week', cat: 'WORKFLOW', text: 'Your comments on the draft minutes of Management Credit Committee on 5 Nov are asked for, by 20 Nov', sub: 'MCC 11/2026', time: 'Mon 09:15', href: 'MinutesPhone.dc.html' },
      { id: 'n9', day: 'Earlier this week', cat: 'ADMINISTRATION', text: 'You were given the role Credit approver', sub: 'For Credit Risk', time: 'Sun 16:20', href: '#' },
      { id: 'n10', day: 'Earlier this week', cat: 'WATCHING', text: '3 updates on memo PRC/2026/0091: you follow it', sub: 'Vendor onboarding for Rahman Traders', time: 'Sun 11:05', href: '#' },
      { id: 'n11', day: 'Older', cat: 'ADMINISTRATION', text: 'You were given the role Committee member', sub: 'For Board Secretariat', time: '16 Nov, 14:20', href: '#' }
    ].map((d) => Object.assign({}, d, { unread: !readSet[d.id] }));
    const unreadCount = data.filter((d) => d.unread).length;
    const labels = { WORKFLOW: 'Memo approvals', CALENDAR: 'Meeting invitations', WATCHING: 'Memos you follow', SECURITY: 'Security', ADMINISTRATION: 'Access and administration' };
    const setRead = (id) => { const next = Object.assign({}, readSet); next[id] = true; this.setState({ readSet: next }); };

    const pill = 'flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 18px; font-size: 13px; font-weight: 500; white-space: nowrap; ';
    const pillStyle = (on) => pill + (on ? 'border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)' : 'border: 1px solid var(--border); background: var(--bg); color: var(--text-2)');
    const views = [{ id: 'all', label: 'All' }, { id: 'unread', label: 'Unread', count: unreadCount }].map((v) => {
      const on = v.id === view;
      return {
        label: v.label, count: v.count, hasCount: !!v.count, ariaSel: on ? 'true' : 'false',
        style: pillStyle(on),
        countStyle: 'display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; font-size: 11px; ' + (on ? 'background: var(--primary-divider); color: var(--primary-fg)' : 'background: var(--muted); color: var(--text-2)'),
        pick: () => this.setState({ view: v.id })
      };
    });
    const kind = st.kind || 'ALL';
    const kinds = [{ id: 'ALL', label: 'All kinds' }, { id: 'WORKFLOW', label: labels.WORKFLOW }, { id: 'CALENDAR', label: labels.CALENDAR }, { id: 'WATCHING', label: labels.WATCHING },
      { id: 'SECURITY', label: labels.SECURITY }, { id: 'ADMINISTRATION', label: labels.ADMINISTRATION }].map((k) => ({
      label: k.label, ariaPressed: k.id === kind ? 'true' : 'false', style: pillStyle(k.id === kind), pick: () => this.setState({ kind: k.id })
    }));
    const shown = data.filter((d) => (view === 'all' || d.unread) && (kind === 'ALL' || d.cat === kind));
    const groups = ['Today', 'Yesterday', 'Earlier this week', 'Older'].map((g) => ({
      title: g,
      items: shown.filter((d) => d.day === g).map((d) => ({
        text: d.text, sub: d.sub, hasSub: !!d.sub, time: d.time, href: d.href, kindLabel: labels[d.cat],
        unread: d.unread, markLabel: 'Mark as read: ' + d.text,
        srUnread: d.unread ? 'Unread: ' : '','''


def notifications_phone(t, b):
    t = sub(t, '>Show older</button>', '>Show more</button>', b)
    t = sub(t, '>Mark all read</button>', '>Mark all as read</button>', b)
    t = resub(t, r'  <div class="chips" role="tablist" aria-label="Show".*?\n  </div>\n', PHONE_FILTERS.replace('\\', '\\\\'), b, 'role="group" aria-label="Kind"')
    t = sub(t, PHONE_ROW_OLD, PHONE_ROW_NEW, b)
    t = resub(t, r"    const data = \[\n.*?        srUnread: d\.unread \? 'Unread: ' : '',", PHONE_DATA.replace('\\', '\\\\'), b, "{ id: 'n11', day: 'Older'")
    t = sub(t, "const readSet = st.readSet || { n4: true, n5: true, n6: true, n7: true, n9: true };", "const readSet = st.readSet || { n4: true, n5: true, n6: true, n7: true, n9: true, n10: true, n11: true };", b)
    t = sub(t, "      views: views,\n      groups: groups,", "      views: views,\n      kinds: kinds,\n      groups: groups,", b)
    t = sub(t, "      emptyTitle: view === 'unread' ? 'Nothing unread.' : 'Nothing here yet.',",
            "      emptyTitle: kind !== 'ALL' ? 'No ' + labels[kind] + ' notifications.' : (view === 'unread' ? 'Nothing unread.' : 'Nothing here yet.'),", b)
    return t


# ---------------------------------------------------------------- Notification settings (E06-D8, D9, D23)
DESCS = {
    'WORKFLOW': 'Tasks for you, reminders and overdue tasks, your memos being decided, returned or rejected, mentions, and committee papers, agendas, minutes and actions',
    'WATCHING': 'Steps decided, notes added and memos closed on memos you follow',
    'CALENDAR': 'Invitations to committee meetings and changes to them; the email carries a calendar entry',
    'ADMINISTRATION': 'Roles given to you, and your committee seats and terms of office',
    'SECURITY': 'New sign-ins, and changes to your password and two-step sign-in. Always on, to protect your account',
}
LINK_CELL = '<sc-if value="{{c.isLink}}" hint-placeholder-val="{{false}}"><a href="#{{c.target}}" style="font-size: 13px; font-weight: 500; color: var(--fg); text-decoration: underline; text-underline-offset: 3px">{{c.linkText}}</a></sc-if>'
EMAIL_LABELS = "const emailLabels = { DIGEST: 'Daily digest (default)', IMMEDIATE: 'At once', OFF: 'Never' };"


def prefs(t, b):
    t = sub(t, '>Watch memos I create or act on</span>', '>Follow memos I create or act on</span>', b)
    for k, v in [('WORKFLOW', 'Tasks for you, reminders, overdue tasks, your memos being decided, returned or rejected, and committee papers, agendas, minutes and actions'),
                 ('ADMINISTRATION', 'Roles given to you, your committee seats and terms of office, and changes an administrator made to your account'),
                 ('SECURITY', 'New sign-ins, password and two-step sign-in changes. Always on, to protect your account')]:
        t = sub(t, f"desc: '{v}'", f"desc: '{DESCS[k]}'", b)
    sw = '<button type="button" role="switch" aria-checked="{{c.aria}}" aria-label="{{c.label}}" disabled="{{c.locked}}" title="{{c.title}}" onClick="{{c.toggle}}" style="{{c.track}}"><span aria-hidden="true" style="{{c.knob}}"></span></button>'
    t = sub(t, sw, '<sc-if value="{{c.isSwitch}}" hint-placeholder-val="{{true}}">' + sw + '</sc-if>' + LINK_CELL, b)
    t = sub(t, '<fieldset style="margin: 0; padding: 14px 16px; border: 0;', '<fieldset id="np-email-choices" style="margin: 0; padding: 14px 16px; border: 0;', b)
    t = sub(t, "    const channels = ['In memo', 'Email'];", "    const channels = ['In memo', 'Email'];\n    " + EMAIL_LABELS, b)
    t = sub(t, "          aria: on ? 'true' : 'false', locked: !!d.mandatory,\n",
            "          aria: on ? 'true' : 'false', locked: !!d.mandatory,\n"
            "          isSwitch: !(d.id === 'WATCHING' && j === 1), isLink: d.id === 'WATCHING' && j === 1, target: 'np-email-choices', linkText: emailLabels[email] + ', set below',\n", b)
    return t


def prefs_phone(t, b):
    t = sub(t, '>Watch memos I create or act on</span>', '>Follow memos I create or act on</span>', b)
    for k, v in [('WORKFLOW', 'Tasks for you, reminders, your memos being decided, and committee papers and actions'),
                 ('WATCHING', 'Steps decided, notes added and memos closed'),
                 ('CALENDAR', 'Invitations to meetings and changes to them'),
                 ('ADMINISTRATION', 'Roles given to you, committee seats, and changes to your account'),
                 ('SECURITY', 'Always on, to protect your account')]:
        t = sub(t, f"desc: '{v}'", f"desc: '{DESCS[k]}'", b)
    sw = '<button type="button" role="switch" aria-checked="{{c.aria}}" aria-label="{{c.label}}" disabled="{{c.locked}}" onClick="{{c.toggle}}" style="{{c.track}}"><span aria-hidden="true" style="{{c.knob}}"></span></button>'
    t = sub(t, sw, '<sc-if value="{{c.isSwitch}}" hint-placeholder-val="{{true}}">' + sw + '</sc-if>' + LINK_CELL, b)
    t = sub(t, '<fieldset style="margin: 0; padding: 8px 12px 12px;', '<fieldset id="pnp-email-choices" style="margin: 0; padding: 8px 12px 12px;', b)
    t = sub(t, "          channel: ch, aria: on ? 'true' : 'false', locked: !!d.mandatory, label: d.label + ': ' + ch,\n",
            "          channel: ch, aria: on ? 'true' : 'false', locked: !!d.mandatory, label: d.label + ': ' + ch,\n"
            "          isSwitch: !(d.id === 'WATCHING' && j === 1), isLink: d.id === 'WATCHING' && j === 1, target: 'pnp-email-choices', linkText: emailLabels[email] + ', set below',\n", b)
    t = sub(t, "    const kinds = defs.map((d) => ({", "    " + EMAIL_LABELS + "\n    const kinds = defs.map((d) => ({", b)
    return t


# ---------------------------------------------------------------- Approvals dashboard (E06-D10, D11, D12)
def dashboard(t, b):
    old = re.search(r'        <label style="display: flex; align-items: center; gap: 8px; font-size: 13px; color: var\(--muted-fg\)">Scope\n.*?</label>\n', t, re.S)
    new = ('        <div style="display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted-fg)"><span id="dash-scope">Scope</span>\n'
           '          <button type="button" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-labelledby="dash-scope" style="display: inline-flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 180px; height: 32px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: 13px; box-shadow: 0 1px 2px rgba(0,0,0,0.05); cursor: pointer"><span>Credit Risk</span>' + CHEVRONS + '</button>\n'
           '        </div>\n')
    if 'id="dash-scope"' in t:
        return t
    assert old, b
    return t.replace(old.group(0), new)


DASH_PHONE_MAIN = '''<h1 style="margin: 0; font-size: 18px; line-height: 26px; font-weight: 600">Approvals dashboard</h1>
    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
      <div style="display: flex; flex-direction: column; gap: 4px">
        <span id="dp-scope" style="font-size: 12px; color: var(--muted-fg)">Scope</span>
        <button type="button" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-labelledby="dp-scope" style="display: flex; align-items: center; justify-content: space-between; gap: 6px; height: 44px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: 16px; text-align: left"><span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">Credit Risk</span>''' + CHEVRONS + '''</button>
      </div>
      <div style="position: relative; display: flex; flex-direction: column; gap: 4px">
        <span id="dp-period" style="font-size: 12px; color: var(--muted-fg)">Period</span>
        <button type="button" aria-haspopup="listbox" aria-expanded="{{periodAria}}" aria-labelledby="dp-period" onClick="{{togglePeriod}}" style="display: flex; align-items: center; justify-content: space-between; gap: 6px; height: 44px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: 16px; text-align: left"><span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{periodLabel}}</span>''' + CHEVRON_DOWN + '''</button>
        <sc-if value="{{periodOpen}}" hint-placeholder-val="{{false}}">
          <div role="listbox" aria-labelledby="dp-period" style="position: absolute; top: 68px; left: 0; right: 0; z-index: 5; display: flex; flex-direction: column; padding: 4px; border: 1px solid var(--border); border-radius: 8px; background: var(--card); box-shadow: 0 8px 24px rgba(0,0,0,0.12)">
            <sc-for list="{{periods}}" as="o" hint-placeholder-count="3">
              <div role="option" aria-selected="{{o.aria}}" onClick="{{o.pick}}" style="{{o.style}}">{{o.label}}<sc-if value="{{o.on}}" hint-placeholder-val="{{false}}">''' + CHECK + '''</sc-if></div>
            </sc-for>
          </div>
        </sc-if>
      </div>
    </div>
    <span style="font-size: 12px; color: var(--muted-fg)">{{showing}}</span>

    <dl style="margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
      <sc-for list="{{tiles}}" as="k" hint-placeholder-count="4">
        <div style="display: flex; flex-direction: column; gap: 2px; padding: 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--card)">
          <dt style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted-fg)">
            <sc-if value="{{k.critical}}" hint-placeholder-val="{{false}}"><svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--critical)"><circle cx="12" cy="12" r="10"></circle><line x1="12" x2="12" y1="8" y2="12"></line><line x1="12" x2="12.01" y1="16" y2="16"></line></svg></sc-if>
            {{k.label}}
          </dt>
          <dd style="margin: 0; font-size: 24px; line-height: 30px; font-weight: 600; font-variant-numeric: tabular-nums">{{k.value}}</dd>
          <sc-if value="{{k.hasLink}}" hint-placeholder-val="{{false}}"><dd style="margin: 0"><a href="InboxTeamPhone.dc.html" style="display: inline-flex; align-items: center; min-height: 24px; font-size: 12px; font-weight: 500; color: var(--fg)">View list</a></dd></sc-if>
          <sc-if value="{{k.noLink}}" hint-placeholder-val="{{true}}"><dd style="margin: 0; font-size: 12px; color: var(--muted-fg)">{{k.sub}}</dd></sc-if>
        </div>
      </sc-for>
    </dl>

    <figure style="margin: 0; display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--card)">
      <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px">
        <figcaption style="display: flex; flex-direction: column">
          <span style="font-size: 14px; font-weight: 600">Pending by age</span>
          <span style="font-size: 12px; color: var(--muted-fg)">Working days waiting · 38 tasks</span>
        </figcaption>
        <button type="button" class="ghost" aria-pressed="{{t.age}}" onClick="{{toggleAge}}" style="flex-shrink: 0; height: 36px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 13px; font-weight: 500">{{tl.age}}</button>
      </div>
      <sc-if value="{{chart.age}}" hint-placeholder-val="{{true}}">
        <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: end; height: 130px; padding-bottom: 22px; border-bottom: 1px solid var(--border)">
          <sc-for list="{{age}}" as="a" hint-placeholder-count="4">
            <button type="button" onClick="{{a.tap}}" aria-label="{{a.tipText}}" style="position: relative; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding: 0; border: 0; background: transparent; color: var(--fg); font-family: inherit">
              <span style="font-size: 12px; font-weight: 500; margin-bottom: 4px">{{a.value}}</span>
              <span style="{{a.barStyle}}"></span>
              <span style="position: absolute; bottom: -20px; font-size: 11px; color: var(--muted-fg); white-space: nowrap">{{a.label}}</span>
              <sc-if value="{{a.tip}}" hint-placeholder-val="{{false}}"><span role="tooltip" style="position: absolute; bottom: calc(100% - 8px); z-index: 2; padding: 6px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); font-size: 12px; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.10)">{{a.tipText}}</span></sc-if>
            </button>
          </sc-for>
        </div>
      </sc-if>
      <sc-if value="{{t.age}}" hint-placeholder-val="{{false}}">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px">
          <thead><tr style="text-align: left; color: var(--muted-fg)"><th scope="col" style="padding: 6px 0; font-weight: 500; font-size: 12px">Waiting (working days)</th><th scope="col" style="padding: 6px 0; font-weight: 500; font-size: 12px; text-align: right">Tasks</th></tr></thead>
          <tbody><sc-for list="{{age}}" as="a" hint-placeholder-count="4"><tr style="border-top: 1px solid var(--hover)"><td style="padding: 8px 0">{{a.label}}</td><td style="padding: 8px 0; text-align: right; font-variant-numeric: tabular-nums">{{a.value}}</td></tr></sc-for></tbody>
        </table>
      </sc-if>
    </figure>

    <figure style="margin: 0; display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--card)">
      <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px">
        <figcaption style="display: flex; flex-direction: column; gap: 4px">
          <span style="font-size: 14px; font-weight: 600">Pending by person</span>
          <span style="display: flex; gap: 12px; font-size: 12px; color: var(--muted-fg)">
            <span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="width: 10px; height: 10px; border-radius: 2px; background: var(--series-1)"></span>On time</span>
            <span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="width: 10px; height: 10px; border-radius: 2px; background: var(--critical)"></span>Overdue</span>
          </span>
        </figcaption>
        <button type="button" class="ghost" aria-pressed="{{t.people}}" onClick="{{togglePeople}}" style="flex-shrink: 0; height: 36px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 13px; font-weight: 500">{{tl.people}}</button>
      </div>
      <sc-if value="{{chart.people}}" hint-placeholder-val="{{true}}">
        <sc-for list="{{people}}" as="p" hint-placeholder-count="7">
          <button type="button" onClick="{{p.tap}}" aria-label="{{p.tipText}}" style="position: relative; display: flex; flex-direction: column; gap: 4px; padding: 0; border: 0; background: transparent; color: var(--fg); font-family: inherit; text-align: left">
            <span style="display: flex; justify-content: space-between; gap: 8px; width: 100%; font-size: 13px"><span>{{p.name}}</span><span style="color: var(--muted-fg); font-variant-numeric: tabular-nums"><strong style="color: var(--fg); font-weight: 500">{{p.pending}}</strong> {{p.overText}}</span></span>
            <span style="display: flex; gap: 2px; width: 100%; height: 12px">
              <span style="{{p.onStyle}}"></span>
              <sc-if value="{{p.hasOver}}" hint-placeholder-val="{{false}}"><span style="{{p.overStyle}}"></span></sc-if>
            </span>
            <sc-if value="{{p.tip}}" hint-placeholder-val="{{false}}"><span role="tooltip" style="position: absolute; right: 0; top: -30px; z-index: 2; padding: 6px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); font-size: 12px; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.10)">{{p.tipText}}</span></sc-if>
          </button>
        </sc-for>
      </sc-if>
      <sc-if value="{{t.people}}" hint-placeholder-val="{{false}}">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px">
          <thead><tr style="text-align: left; color: var(--muted-fg)"><th scope="col" style="padding: 6px 0; font-weight: 500; font-size: 12px">Person</th><th scope="col" style="padding: 6px 0; font-weight: 500; font-size: 12px; text-align: right">Pending</th><th scope="col" style="padding: 6px 0; font-weight: 500; font-size: 12px; text-align: right">Overdue</th></tr></thead>
          <tbody><sc-for list="{{people}}" as="p" hint-placeholder-count="7"><tr style="border-top: 1px solid var(--hover)"><td style="padding: 8px 0">{{p.name}}</td><td style="padding: 8px 0; text-align: right; font-variant-numeric: tabular-nums">{{p.pending}}</td><td style="padding: 8px 0; text-align: right; font-variant-numeric: tabular-nums">{{p.overdue}}</td></tr></sc-for></tbody>
        </table>
      </sc-if>
    </figure>

    <figure style="margin: 0; display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--card)">
      <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px">
        <figcaption style="display: flex; flex-direction: column; gap: 4px">
          <span style="font-size: 14px; font-weight: 600">Cycle time by memo type</span>
          <span style="display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: var(--muted-fg)">
            <span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="width: 8px; height: 8px; border-radius: 50%; background: var(--series-1)"></span>Median</span>
            <span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="width: 8px; height: 8px; border-radius: 50%; border: 2px solid var(--series-1); box-sizing: border-box"></span>P90 (9 in 10 within)</span>
          </span>
        </figcaption>
        <button type="button" class="ghost" aria-pressed="{{t.cycle}}" onClick="{{toggleCycle}}" style="flex-shrink: 0; height: 36px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 13px; font-weight: 500">{{tl.cycle}}</button>
      </div>
      <sc-if value="{{chart.cycle}}" hint-placeholder-val="{{true}}">
        <sc-for list="{{cycle}}" as="c" hint-placeholder-count="6">
          <button type="button" onClick="{{c.tap}}" aria-label="{{c.tipText}}" style="position: relative; display: flex; flex-direction: column; gap: 4px; padding: 0; border: 0; background: transparent; color: var(--fg); font-family: inherit; text-align: left">
            <span style="display: flex; justify-content: space-between; gap: 8px; width: 100%; font-size: 13px"><span>{{c.type}}</span><span style="color: var(--muted-fg); font-variant-numeric: tabular-nums">{{c.median}} d · P90 {{c.p90}} d</span></span>
            <span style="position: relative; display: block; width: 100%; height: 12px">
              <span style="{{c.rangeStyle}}"></span>
              <span style="{{c.medStyle}}"></span>
              <span style="{{c.p90Style}}"></span>
            </span>
            <sc-if value="{{c.tip}}" hint-placeholder-val="{{false}}"><span role="tooltip" style="position: absolute; right: 0; top: -30px; z-index: 2; padding: 6px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); font-size: 12px; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.10)">{{c.tipText}}</span></sc-if>
          </button>
        </sc-for>
      </sc-if>
      <sc-if value="{{t.cycle}}" hint-placeholder-val="{{false}}">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px">
          <thead><tr style="text-align: left; color: var(--muted-fg)"><th scope="col" style="padding: 4px 0; font-weight: 500; font-size: 12px">Type</th><th scope="col" style="padding: 4px 0; font-weight: 500; font-size: 12px; text-align: right">Decided</th><th scope="col" style="padding: 4px 0; font-weight: 500; font-size: 12px; text-align: right">Median</th><th scope="col" style="padding: 4px 0; font-weight: 500; font-size: 12px; text-align: right">P90</th></tr></thead>
          <tbody><sc-for list="{{cycle}}" as="c" hint-placeholder-count="6"><tr style="border-top: 1px solid var(--hover)"><td style="padding: 8px 0">{{c.type}}</td><td style="padding: 8px 0; text-align: right; font-variant-numeric: tabular-nums">{{c.decided}}</td><td style="padding: 8px 0; text-align: right; font-variant-numeric: tabular-nums">{{c.median}} d</td><td style="padding: 8px 0; text-align: right; font-variant-numeric: tabular-nums">{{c.p90}} d</td></tr></sc-for></tbody>
        </table>
      </sc-if>
      <span style="font-size: 12px; color: var(--muted-fg)">Days from submission to decision.</span>
    </figure>

    <figure style="margin: 0; display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--card)">
      <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px">
        <figcaption style="display: flex; flex-direction: column; gap: 4px">
          <span style="font-size: 14px; font-weight: 600">Throughput per week</span>
          <span style="display: flex; gap: 12px; font-size: 12px; color: var(--muted-fg)">
            <span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="width: 12px; height: 2px; background: var(--series-1)"></span>Created</span>
            <span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="width: 12px; height: 0; border-top: 2px dashed var(--series-2)"></span>Completed</span>
          </span>
        </figcaption>
        <button type="button" class="ghost" aria-pressed="{{t.weeks}}" onClick="{{toggleWeeks}}" style="flex-shrink: 0; height: 36px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: 13px; font-weight: 500">{{tl.weeks}}</button>
      </div>
      <sc-if value="{{chart.weeks}}" hint-placeholder-val="{{true}}">
        <div style="position: relative; height: 120px; border-bottom: 1px solid var(--border); background-image: linear-gradient(var(--hover) 1px, transparent 1px); background-size: 100% 33.333%">
          <svg aria-hidden="true" viewBox="0 0 110 100" preserveAspectRatio="none" style="position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible">
            <polyline points="{{createdPts}}" fill="none" stroke="var(--series-1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></polyline>
            <polyline points="{{completedPts}}" fill="none" stroke="var(--series-2)" stroke-width="2" stroke-dasharray="4 3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></polyline>
          </svg>
          <div style="position: absolute; inset: 0; display: grid; grid-template-columns: repeat(12, minmax(0, 1fr))">
            <sc-for list="{{weeks}}" as="w" hint-placeholder-count="12">
              <button type="button" onClick="{{w.tap}}" aria-label="{{w.tipText}}" style="position: relative; padding: 0; border: 0; background: transparent">
                <sc-if value="{{w.tip}}" hint-placeholder-val="{{false}}"><span role="tooltip" style="{{w.tipStyle}}">{{w.tipText}}</span></sc-if>
              </button>
            </sc-for>
          </div>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--muted-fg)"><span>25 Aug</span><span>10 Nov</span></div>
      </sc-if>
      <sc-if value="{{t.weeks}}" hint-placeholder-val="{{false}}">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px">
          <thead><tr style="text-align: left; color: var(--muted-fg)"><th scope="col" style="padding: 4px 0; font-weight: 500; font-size: 12px">Week of</th><th scope="col" style="padding: 4px 0; font-weight: 500; font-size: 12px; text-align: right">Created</th><th scope="col" style="padding: 4px 0; font-weight: 500; font-size: 12px; text-align: right">Completed</th></tr></thead>
          <tbody><sc-for list="{{weeks}}" as="w" hint-placeholder-count="12"><tr style="border-top: 1px solid var(--hover)"><td style="padding: 6px 0">{{w.label}}</td><td style="padding: 6px 0; text-align: right; font-variant-numeric: tabular-nums">{{w.created}}</td><td style="padding: 6px 0; text-align: right; font-variant-numeric: tabular-nums">{{w.completed}}</td></tr></sc-for></tbody>
        </table>
      </sc-if>
      <span style="font-size: 12px; color: var(--muted-fg)">116 created, 112 completed in 12 weeks.</span>
    </figure>
  </main>
  <!-- Navigation drawer -->'''

DASH_PHONE_VALS = '''    const st = this.state || {};
    const tip = st.tip || '';
    const tables = st.tables || {};
    const weeksN = st.weeks || 12;
    const tapper = (id) => () => this.setState({ tip: tip === id ? '' : id });
    const tbl = (k) => () => { const n = Object.assign({}, tables); n[k] = !tables[k]; this.setState({ tables: n, tip: '' }); };
    const periods = [4, 12, 26].map((n) => ({
      label: 'Last ' + n + ' weeks', on: n === weeksN, aria: n === weeksN ? 'true' : 'false',
      style: 'display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; padding: 0 10px; border-radius: 6px; font-size: 15px; cursor: pointer; ' + (n === weeksN ? 'background: var(--muted); font-weight: 500' : ''),
      pick: () => this.setState({ weeks: n, periodOpen: false })
    }));
    const fromLabel = { 4: '21 Oct', 12: '25 Aug', 26: '19 May' }[weeksN];
    const age = [['0–2 days', 14], ['3–5 days', 11], ['6–10 days', 8], ['Over 10 days', 5]].map((a, i) => ({ label: a[0], value: String(a[1]), tip: tip === 'a' + i, tap: tapper('a' + i), tipText: a[1] + ' tasks waiting ' + a[0], barStyle: 'display: block; width: 24px; height: ' + (a[1] / 16 * 90).toFixed(1) + 'px; border-radius: 4px 4px 0 0; background: var(--series-1)' }));
    const people = [['Farhana Rahman', 8, 2], ['Mahmud Karim', 7, 0], ['Sadia Islam', 6, 3], ['Imran Hossain', 6, 1], ['Shirin Akter', 5, 1], ['Rafiq Chowdhury', 3, 0], ['2 others', 3, 0]].map((p, i) => ({
      name: p[0], pending: String(p[1]), overdue: String(p[2]), hasOver: p[2] > 0, overText: p[2] > 0 ? '(' + p[2] + ' overdue)' : '',
      tip: tip === 'p' + i, tap: tapper('p' + i), tipText: p[0] + ' · ' + p[1] + ' pending, ' + p[2] + ' overdue',
      onStyle: 'display: block; width: ' + ((p[1] - p[2]) / 10 * 100) + '%; height: 100%; border-radius: ' + (p[2] > 0 ? '0' : '0 4px 4px 0') + '; background: var(--series-1)',
      overStyle: 'display: block; width: ' + (p[2] / 10 * 100) + '%; height: 100%; border-radius: 0 4px 4px 0; background: var(--critical)'
    }));
    const pct = (d) => (d / 20 * 100).toFixed(1) + '%';
    const cycle = [['Credit proposal', 41, 6.5, 14], ['Budget request', 18, 4, 9], ['Procurement', 22, 8, 17], ['Policy', 6, 11, 19], ['HR request', 15, 2.5, 6], ['General memo', 10, 1.5, 4]].map((c, i) => ({
      type: c[0], decided: String(c[1]), median: String(c[2]), p90: String(c[3]),
      tip: tip === 'c' + i, tap: tapper('c' + i), tipText: c[0] + ' · ' + c[1] + ' decided · median ' + c[2] + ' d · P90 ' + c[3] + ' d',
      rangeStyle: 'position: absolute; top: 5px; height: 2px; left: ' + pct(c[2]) + '; width: calc(' + pct(c[3] - c[2]) + '); background: var(--series-1)',
      medStyle: 'position: absolute; top: 2px; width: 8px; height: 8px; margin-left: -4px; border-radius: 50%; left: ' + pct(c[2]) + '; background: var(--series-1)',
      p90Style: 'position: absolute; top: 2px; width: 8px; height: 8px; margin-left: -4px; box-sizing: border-box; border-radius: 50%; left: ' + pct(c[3]) + '; border: 2px solid var(--series-1); background: var(--card)'
    }));
    const created = [8, 10, 9, 12, 7, 11, 10, 9, 13, 8, 10, 9];
    const completed = [7, 9, 10, 8, 9, 12, 8, 10, 11, 9, 10, 9];
    const weekLabels = ['25 Aug', '1 Sep', '8 Sep', '15 Sep', '22 Sep', '29 Sep', '6 Oct', '13 Oct', '20 Oct', '27 Oct', '3 Nov', '10 Nov'];
    const weeks = weekLabels.map((l, i) => ({
      label: l, created: String(created[i]), completed: String(completed[i]),
      tip: tip === 'w' + i, tap: tapper('w' + i), tipText: 'Week of ' + l + ': created ' + created[i] + ', completed ' + completed[i],
      tipStyle: 'position: absolute; top: -8px; ' + (i > 5 ? 'right: 50%' : 'left: 50%') + '; z-index: 2; padding: 6px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); color: var(--fg); font-size: 12px; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.10)'
    }));
    const pts = (arr) => arr.map((v, i) => (5 + i * (100 / 11)).toFixed(2) + ',' + (100 - v / 15 * 100).toFixed(2)).join(' ');
    const tl = (k) => tables[k] ? 'Show as chart' : 'Show as table';
    const periodShort = 'in ' + weeksN + ' weeks';
    return {
      themeClass: (this.state && this.state.theme) || this.props.theme || 'system',
      navOpen: navOpen,
      navAria: navOpen ? 'true' : 'false',
      openNav: () => this.setState({ navOpen: true }),
      closeNav: closeNav,
      navKey: (ev) => { if (ev && ev.key === 'Escape') closeNav(); },
      periods: periods, periodLabel: 'Last ' + weeksN + ' weeks',
      periodOpen: !!st.periodOpen, periodAria: st.periodOpen ? 'true' : 'false', togglePeriod: () => this.setState({ periodOpen: !st.periodOpen }),
      showing: 'Showing: Credit Risk, ' + fromLabel + ' – 17 Nov 2026',
      tiles: [
        { label: 'Pending now', value: '38', sub: 'waiting for a decision', critical: false },
        { label: 'Overdue', value: '7', sub: '', critical: true, link: true },
        { label: 'Decided', value: '112', sub: periodShort, critical: false },
        { label: 'Created', value: '116', sub: periodShort + ' · 4 more than decided', critical: false }
      ].map((k) => Object.assign({}, k, { hasLink: !!k.link, noLink: !k.link })),
      t: { age: tables.age ? 'true' : 'false', people: tables.people ? 'true' : 'false', cycle: tables.cycle ? 'true' : 'false', weeks: tables.weeks ? 'true' : 'false' },
      chart: { age: !tables.age, people: !tables.people, cycle: !tables.cycle, weeks: !tables.weeks },
      tl: { age: tl('age'), people: tl('people'), cycle: tl('cycle'), weeks: tl('weeks') },
      toggleAge: tbl('age'), togglePeople: tbl('people'), toggleCycle: tbl('cycle'), toggleWeeks: tbl('weeks'),
      age: age, people: people, cycle: cycle, weeks: weeks,
      createdPts: pts(created), completedPts: pts(completed)
    };
  }'''


def dashboard_phone(t, b):
    t = resub(t, r'<h1 style="margin: 0; font-size: 18px; line-height: 26px; font-weight: 600">Approvals dashboard</h1>\n.*?  </main>\n  <!-- Navigation drawer -->',
              DASH_PHONE_MAIN.replace('\\', '\\\\'), b, 'id="dp-period"')
    t = resub(t, r"    const age = \[\['0–2 d', 14\].*?createdPts: pts\(created\), completedPts: pts\(completed\)\n    \};\n  \}",
              DASH_PHONE_VALS.replace('\\', '\\\\'), b, 'const tapper = (id)')
    return t


# ---------------------------------------------------------------- Sign in (E06-D13, D14, D15)
CODES = ['7KQ4M-9TXB2', 'ZP4HW-NR8DC', 'JV3EQ-5LN7Y', 'FAT3G-WK6PM', 'H9XE2-RUCV4', 'MJ8ND-SC6YT', '5BQLP-2HF9W', 'KAE7N-R3ZGV', 'D4QW8-LM2XT', 'Y6CRB-9PJ3H']
ALERT = '''        <sc-if value="{{showError}}" hint-placeholder-val="{{false}}">
          <div role="alert" style="display: flex; gap: 8px; padding: 10px 12px; border: 1px solid var(--danger-border); border-radius: 8px; background: var(--danger-bg); color: var(--danger-fg); font-size: 13px; line-height: 18px">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0; margin-top: 1px"><circle cx="12" cy="12" r="10"></circle><line x1="12" x2="12" y1="8" y2="12"></line><line x1="12" x2="12.01" y1="16" y2="16"></line></svg>
            <span>{{errorText}}</span>
          </div>
        </sc-if>
'''
SIGNIN_VALS = '''      showError: (is.signin && !!st.tried) || !!alertText,
      errorText: alertText || 'The email or password is incorrect, or the account is temporarily locked. Try again or reset your password.',
      enrolReady: !this.props.loading, enrolLoading: !!this.props.loading,'''
SIGNIN_ALERTS = '''    // The app's alerts (E06-D13): the `alert` tweak shows each on the screens that can have it.
    const alertKind = this.props.alert || 'none';
    const alertTexts = {
      signin: { wrong: 'The email or password is incorrect, or the account is temporarily locked. Try again or reset your password.', tooMany: 'Too many attempts. Wait a few minutes and try again.', failed: 'Signing in did not work. Try again.' },
      code: { wrong: 'That code is not valid. Check the time on your phone and try again.', tooMany: 'Too many attempts. Wait a few minutes and try again.', failed: 'Signing in did not work. Try again.' },
      recovery: { wrong: 'That recovery code is not valid, or it was used already. Check it and try again.', tooMany: 'Too many attempts. Wait a few minutes and try again.', failed: 'Signing in did not work. Try again.' },
      enrol: { failed: 'Setup could not start. Sign in again and retry.' }
    };
    const alertText = (alertTexts[screen] || {})[alertKind] || '';
'''


def sign_in(t, b, phone):
    t = sub(t, 'placeholder="XXXX-XXXX"', 'placeholder="XXXXX-XXXXX"', b)
    t = sub(t, "codes: ['7KQ4-M9TX', 'B2ZP-4HWN', 'R8DC-JV3E', 'Q5LN-7YFA', 'T3GW-K6PM', 'H9XE-2RUC', 'V4MJ-8NDS', 'C6YT-5BQL', 'P2HF-9WKA', 'E7NR-3ZGV'],",
            'codes: ' + repr(CODES).replace('"', "'") + ',', b)
    t = sub(t, 'You were invited as Farhana Rahman (f.rahman@[domain]).', 'You were invited as Farhana Rahman (f***@[domain]).', b)
    # The recovery and enrol screens get the alert the sign-in and code screens have.
    rec_lead = '<p style="margin: 0; font-size: 14px; color: var(--muted-fg)">Enter one of the recovery codes you saved when you set up two-step sign-in. Each code works once.</p>\n        </div>\n'
    t = sub(t, rec_lead, rec_lead + ALERT, b)
    enrol_lead = 'then enter the code it shows.</p>\n        </div>\n'
    t = sub(t, enrol_lead, enrol_lead + ALERT + '''        <sc-if value="{{enrolLoading}}" hint-placeholder-val="{{false}}">
          <p role="status" style="margin: 0; padding: 24px 0; font-size: 14px; color: var(--muted-fg); text-align: center">Preparing your setup key…</p>
        </sc-if>
''', b)
    t = resub(t, r'(        <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 16px">\n          <svg role="img" aria-label="QR code.*?JBSW Y3DP EHPK 3PXP K4MX 2QTA</code>\n          </div>\n        </div>\n)',
              '        <sc-if value="{{enrolReady}}" hint-placeholder-val="{{true}}">\n\\1        </sc-if>\n', b, 'value="{{enrolReady}}"')
    t = sub(t, '"sso":{"editor":"boolean","default":false},', '"sso":{"editor":"boolean","default":false},"alert":{"editor":"enum","options":["none","wrong","tooMany","failed"],"default":"none"},"loading":{"editor":"boolean","default":false},', b)
    t = sub(t, "    const saved = !!st.savedCodes;\n", SIGNIN_ALERTS + "    const saved = !!st.savedCodes;\n", b)
    t = sub(t, "      showError: is.signin && !!st.tried,\n      errorText: 'The email or password is incorrect, or the account is temporarily locked. Try again or reset your password.',", SIGNIN_VALS, b)
    return t


# ---------------------------------------------------------------- Platform status (E06-D16)
def status(t, b):
    t = sub(t, "offText: 'Not in use for your organisation; notifications stay in memo.'", "offText: 'No email is sent; notifications show in memo only.'", b)
    t = sub(t, ": 'Not in use'),", ": 'Not set up on this server'),", b)
    # The impacts as the app words them (checked against the backend in E06 T9).
    t = sub(t, "impact: 'Documents cannot be opened in the browser. You can still download them.'", "impact: 'Documents cannot be opened or edited in the browser. You can still download them.'", b)
    t = sub(t, "impact: 'Uploads wait until it is back.'", "impact: 'Files cannot be uploaded until it is back. Files already uploaded still open.'", b)
    t = sub(t, "title: 'Some parts are not working'", "title: 'Some services are not working'", b)
    t = sub(t, "title: 'The platform is not working'", "title: 'The service is not working'", b)
    return t


# ---------------------------------------------------------------- Organisation and Position (E06-D18 to D22)
HIST_BOX = r'<div style="border: 1px solid var\(--border\); border-radius: 10px; overflow: hidden; background: var\(--card\)">\s*<button type="button" class="ghost" aria-expanded="\{\{histAria\}\}"'


def gate_history(t, b, var):
    """E06-D19: the change history only for those who may read it (`audit.read`, or `org.manage` there)."""
    if re.search(r'<sc-if value="\{\{' + var + r'\}\}" hint-placeholder-val="\{\{true\}\}">\s*' + HIST_BOX, t):
        return t
    new, n = re.subn(r'(\n)([ \t]*)(' + HIST_BOX + r'.*?</sc-if>\n[ \t]*</div>\n)',
                     r'\1\2<sc-if value="{{' + var + r'}}" hint-placeholder-val="{{true}}">' + '\n' + r'\2\3\2</sc-if>' + '\n', t, count=1, flags=re.S)
    assert n == 1, b
    return new


def org(t, b, phone):
    t = sub(t, "summary: positions.length + (positions.length === 1 ? ' position' : ' positions') + (vacant ? ', ' + vacant + ' vacant' : '')",
            "summary: 'Positions: ' + positions.length + ' · Vacant: ' + vacant", b)
    t = sub(t, "meta: k.code + (n ? ' · ' + n + (n === 1 ? ' sub-unit' : ' sub-units') : '')", "meta: k.code + (n ? ' · Sub-units: ' + n : '')", b)
    t = sub(t, "refused: { field: 'New parent unit', text: 'You cannot change this part of the organisation.', values: { 'New parent unit': 'fin' } }, fields: [F('select', 'New parent unit', { required: true, options: parents })]",
            "refused: { alert: 'You cannot change this part of the organisation.' }, fields: [F('picker', 'New parent unit', { required: true, placeholder: 'Search units', hint: 'Only units of the same legal entity are listed.' })]", b)
    t = sub(t, "alertTitle: 'Not saved',", "alertTitle: 'Not done',", b)
    t = sub(t, "{ when: '12 Oct 2026, 15:40', change: 'Changed (name: Credit Risk Management → Credit Risk)', by: 'Rafiq Chowdhury' }",
            "{ when: '12 Oct 2026, 15:40', change: 'Renamed from Credit Risk Management to Credit Risk', by: 'Rafiq Chowdhury' }", b)
    t = sub(t, "{ when: '3 Mar 2025, 10:02', change: 'Moved', by: 'Rafiq Chowdhury' }",
            "{ when: '3 Mar 2025, 10:02', change: 'Moved from Corporate Banking to Head Office', by: 'Rafiq Chowdhury' }", b)
    return gate_history(t, b, 'canEdit')


def position(t, b, phone):
    page = 'PositionPhone.dc.html' if phone else 'Position.dc.html'
    t = sub(t, '<a href="#" style="font-weight: 500; color: var(--fg)">{{reports.title}}</a>', f'<a href="{page}" style="font-weight: 500; color: var(--fg)">{{{{reports.title}}}}</a>', b)
    t = sub(t, ", forbidden: 'You cannot change this part of the organisation.' };", " };", b)
    t = sub(t, " || err === 'failed' || err === 'forbidden') {", " || err === 'failed') {", b)
    t = sub(t, "canEnd: manage && live && !a.until, canCancel: manage && live,", "canEnd: manage && live && a.status !== 'past', canCancel: manage && live,", b)
    t = sub(t, "rowCanEnd: !who.until && who.status !== 'cancelled',", "rowCanEnd: who.status !== 'past' && who.status !== 'cancelled',", b)
    t = sub(t, "alertTitle: 'Not saved',", "alertTitle: 'Not done',", b)
    t = sub(t, "{ when: '15 Aug 2024, 11:20', change: 'Changed (holder: Rezaul Karim → Nusrat Jahan)', by: 'Rafiq Chowdhury' }",
            "{ when: '15 Aug 2024, 11:20', change: 'Nusrat Jahan assigned from 15 Aug 2024', by: 'Rafiq Chowdhury' }", b)
    t = sub(t, "{ when: '1 Aug 2024, 16:05', change: 'Changed (assignment for Kamal Uddin cancelled)', by: 'Rafiq Chowdhury' }",
            "{ when: '1 Aug 2024, 16:05', change: 'Kamal Uddin’s record cancelled', by: 'Rafiq Chowdhury' }", b)
    t = sub(t, '      manage: manage,\n', '      manage: manage, canSeeHistory: canEdit,\n', b)
    return gate_history(t, b, 'canSeeHistory')


if __name__ == '__main__':
    edit('Search', search)
    edit('SearchPhone', search_phone)
    edit('Saved', saved)
    edit('SavedPhone', saved_phone)
    edit('Notifications', notifications)
    edit('NotificationsPhone', notifications_phone)
    edit('Prefs', prefs)
    edit('PrefsPhone', prefs_phone)
    edit('Dashboard', dashboard)
    edit('DashboardPhone', dashboard_phone)
    edit('SignIn', lambda t, b: sign_in(t, b, False))
    edit('SignInPhone', lambda t, b: sign_in(t, b, True))
    edit('Status', status)
    edit('StatusPhone', status)
    edit('Org', lambda t, b: org(t, b, False))
    edit('OrgPhone', lambda t, b: org(t, b, True))
    edit('Position', lambda t, b: position(t, b, False))
    edit('PositionPhone', lambda t, b: position(t, b, True))
