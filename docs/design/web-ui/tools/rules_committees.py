"""Adds the committee pages' patterns to the design rules page (section 11, after the operator console). Idempotent:
does nothing when section 11 is already there. Run after rules_operator.py and rules_select.py."""
import json
from pathlib import Path
proj = Path('canvas/project'); p = proj / 'Rules.dc.html'; s = p.read_text()
if 'id="r-committees"' not in s:
    assert 'id="r-operator"' in s, 'run rules_operator.py first'
    card = lambda title, items: ('      <div style="padding: 16px; border: 1px solid var(--border); border-radius: 10px; background: var(--card); display: flex; flex-direction: column; gap: 8px">'
                                 f'<h3 style="margin: 0; font-size: 14px; font-weight: 600">{title}</h3><ul style="margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--text-1)">'
                                 + ''.join(f'<li>{i}</li>' for i in items) + '</ul></div>\n')
    cards = [
        ('Who is looking', ['A committee page shows each person what their role allows, and nothing else: a member, the secretary, the chair, a guest, someone who only reads. Officers’ tools (Submissions, Attendance, Decisions, row menus) never appear dimmed for others; they are not there.',
                            'Restricted items keep their place and number and say why: “Restricted item”, “— papers restricted”, “You declared an interest in this item”. A number is never hidden.',
                            'On the canvas, a board’s viewer tweak switches the role; the sidebar stays the persona’s (Farhana Rahman’s, or Arif Rahman’s for administration).']),
        ('Colour is never alone', ['Action status is a pill with an icon and a word: ▲ Overdue / Off track (red), ● Due soon / At risk / No recent update (amber), ✓ On track (green), ◐ Done, to be verified (blue), Closed and Cancelled (grey), Draft (dashed). A key sits under every list of them.',
                                   'Quorum is a sentence with ✓ or ✗: “Quorate — meeting: 5 of 5 present, 3 needed.” The banner turns red only when it is not met, and says what is missing.',
                                   'The registers (decisions, declarations) use words only: In force, Void, Leaving the room.']),
        ('The meeting page reads like paper', ['One column in larger type (17px on desktop): the date and times in the meeting’s zone, how and where, a large Join the meeting, then the agenda as the reader may see it.',
                                               'Buttons on the meeting, minutes and attendance pages are 44px tall: they are used in the room, on a phone or a tablet.',
                                               'Papers open in the full-screen document viewer with “Back to the agenda” always in view; there is no download.']),
        ('Numbers as sentences', ['Analytics: a sentence first (“86% attendance at 12 meetings · 1 action overdue”), then the table, then one-series horizontal bars that repeat it, in the chart hue on a light track, with the value written past the bar’s end. No tiles, trends or rank numbers.',
                                  'A typical time needs at least 5 decisions; below that the page says “Too few decisions to show a typical time”.']),
        ('Records keep their history', ['Nothing is deleted: a term ends with a reason, an attendance entry is struck through and corrected with a reason, a decision is corrected with its history, approved minutes gain corrections in a new version.',
                                        'Changes to policy go through a draft, a second administrator and the authenticator; the Changes tab lists before and after.']),
        ('Dialogs and sheets', ['Short forms are centred dialogs; long ones are side sheets on desktop and tall bottom sheets on phones. Refusals show inside the dialog, above its buttons, never as a toast.',
                                'Destructive buttons are red and say what they do (“Discard the draft”, “Withdraw”); Cancel can say what is kept (“Keep the meeting”, “Keep it”).',
                                'People are chosen with the directory picker, long lists with a Combobox, short fixed lists with a Select.']),
    ]
    section = ('\n  <!-- Committee pages patterns -->\n  <section aria-labelledby="r-committees" style="display: flex; flex-direction: column; gap: 16px">\n'
               '    <h2 id="r-committees" style="margin: 0; font-size: 20px; line-height: 28px; font-weight: 600">11. Committees, meetings and minutes</h2>\n'
               '    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 12px">\n' + ''.join(card(*c) for c in cards) + '    </div>\n  </section>\n')
    end = '\n</div>\n</div>\n</x-dc>'
    assert s.count(end) == 1
    s = s.replace(end, section.rstrip('\n') + end)
    p.write_text(s)
    c = proj / 'canvas.json'; d = json.loads(c.read_text())
    if d['boards']['Rules.dc.html'].get('h', 0) < 8700: d['boards']['Rules.dc.html']['h'] = 8700
    c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    print('section 11 added')
else:
    print('already there')
