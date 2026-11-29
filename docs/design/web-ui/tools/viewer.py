"""The full-screen document viewer of the committee pages (Committees canvas page). Desktop and phone.

One viewer, four uses, as in the app (meetings/page/PaperViewer, minutes/CopyViewer, the minutes template preview of
forum-types/MinutesTab): a paper of the agenda ("Back to the agenda"), a reader's copy of the draft minutes ("← Back to the
minutes", DRAFT on every page), the approved record, and the minutes template filled with a sample meeting. The app renders the
PDF in its own viewer; there is no download for papers.

Tweaks: `doc` (paper, minutes, record, template) and `state` (ready, opening, making, notAvailable, error), with each use's
own words for the states. Safe to rerun.
"""
import json
from cm_kit import *

DOCS = {  # title, back label, pages, page heading, page lines, watermark
    'paper': ('Credit memo CR/2026/0142', 'Back to the agenda', 14, 'CREDIT MEMO — CR/2026/0142', ['Credit line renewal for Meghna Agro Industries Ltd', 'Working capital line of BDT 250,000,000 for 12 months', 'Security cover: 104% on the values of March 2026'], ''),
    'minutes': ('Draft minutes of MCC 11/2026', '← Back to the minutes', 6, 'Minutes of the meeting of the Management Credit Committee (MCC 11/2026)', ['Thursday 5 November 2026, 09:00–11:00, Board room, 7th floor, Head Office', 'Present: Abdul Kader (Chair), Shirin Akter (Vice-chair), Farhana Rahman, Rafiq Chowdhury, Mahmud Karim', 'Your copy leaves out item 2 (restricted).'], 'DRAFT'),
    'record': ('Minutes — Management Credit Committee — MCC 11/2026', '← Back to the minutes', 6, 'Minutes of the meeting of the Management Credit Committee (MCC 11/2026)', ['Approved by Abdul Kader, Chair, on 23 November 2026', 'Record version 1 · PDF/A', 'Your copy leaves out item 2 (restricted).'], ''),
    'template': ('The minutes template with a sample meeting', 'Close', 4, 'Minutes of the meeting of the Sample Committee (SC 1/2026)', ['Monday 2 March 2026, 10:00–11:30, Conference room', 'Present: Sample Chair (Chair), Sample Member, Sample Member', 'Item 1 — Sample item: the committee approved the sample decision.'], 'DRAFT'),
}
WORDS = {  # opening, making, not available, error
    'paper': ('Loading the paper…', 'This paper is still being prepared. Try again in a few minutes.', 'That paper is not on this agenda, or it is not shown to you.', 'The paper could not be shown. Try again, or ask the secretary.'),
    'minutes': ('Opening the minutes…', 'The copy is being made. It opens by itself when it is ready.', 'This copy is not available to you.', 'The copy could not be shown. Try again later.'),
    'record': ('Opening the minutes…', 'The approved minutes are being made into the record. They open by themselves when ready.', 'This copy is not available to you.', 'The record could not be made; the secretary has been told.'),
    'template': ('Opening the minutes…', 'The copy is being made. It opens by itself when it is ready.', 'This copy is not available to you.', 'Fix the template’s problems first: the preview needs a template memo can fill.'),
}
def page_mock(k, phone):
    title, back, pages, heading, lines, wm = DOCS[k]
    bar = lambda w: f'<span style="display: block; height: 7px; width: {w}%; border-radius: 3px; background: #e5e7eb"></span>'
    body = ''.join(f'<p style="margin: 0 0 8px; font-size: {"10px" if phone else "12px"}">{l}</p>' for l in lines) + ''.join(bar(w) for w in (96, 88, 92, 70, 95, 84, 90, 60))
    mark = (f'<span aria-hidden="true" style="position: absolute; top: 40%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg); font-size: {"48px" if phone else "88px"}; font-weight: 700; letter-spacing: 0.1em; color: rgba(220, 38, 38, 0.12)">{wm}</span>' if wm else '')
    return (f'<div style="position: relative; width: {"100%" if phone else "640px"}; aspect-ratio: 1 / 1.414; margin: 0 auto; padding: {"20px 16px" if phone else "48px 56px"}; box-sizing: border-box; background: #fff; color: #111827; box-shadow: 0 1px 4px rgba(0,0,0,0.2); font-family: Georgia, serif; display: flex; flex-direction: column; gap: 6px; overflow: hidden">'
            f'{mark}<p style="margin: 0 0 10px; font-size: {"12px" if phone else "15px"}; font-weight: 700">{heading}</p>{body}</div>')
def viewer(phone):
    out = ''
    for k, (title, back, pages, *_rest) in DOCS.items():
        opening, making, na, err = WORDS[k]
        backbtn = btn(back.replace('← ', ''), 'noop', phone, 'outline', 'back') if k != 'template' else ''
        top = (f'<div style="display: flex; align-items: center; gap: 10px; padding: {"8px 12px" if phone else "10px 16px"}; border-bottom: 1px solid var(--border); background: var(--card)">'
               + backbtn + f'<h1 id="dv-{k}" style="flex: 1; min-width: 0; margin: 0; font-size: {"15px" if phone else "16px"}; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</h1>'
               + sec('d.ready', f'<span style="font-size: 13px; color: var(--muted-fg); font-variant-numeric: tabular-nums">1 / {pages}</span>' + ('' if phone else f'<span style="display: inline-flex; gap: 2px">{btn("−", "noop", phone, "ghost", aria="Zoom out")}{btn("+", "noop", phone, "ghost", aria="Zoom in")}</span>'))
               + f'<button type="button" class="ghost" aria-label="Close" style="display: inline-flex; align-items: center; justify-content: center; width: {"44px" if phone else "32px"}; height: {"44px" if phone else "32px"}; border: 0; border-radius: 6px; background: transparent; color: var(--fg)">{svg(I["x"], 16)}</button></div>')
        status = lambda t, tone='muted': f'<div role="status" style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; flex: 1; padding: 24px; text-align: center; font-size: 15px; color: var(--{tone}-fg)">{t}</div>'
        body = (sec('d.ready', f'<div style="flex: 1; min-height: 0; overflow: auto; padding: {"12px" if phone else "24px"}; background: var(--muted); display: flex; flex-direction: column; gap: 16px">{page_mock(k, phone)}</div>')
                + sec('d.opening', status(opening)) + sec('d.making', status(making)) + sec('d.notAvailable', status(na)) + sec('d.error', status(err, 'danger')))
        out += sec('k.' + k, f'<div role="dialog" aria-modal="true" aria-labelledby="dv-{k}" style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 30; display: flex; flex-direction: column; background: var(--bg)">{top}{body}</div>')
    return out
JS = r"""
    const dk = this.props.doc || 'paper'; const k = {}; ['paper', 'minutes', 'record', 'template'].forEach((x) => { k[x] = x === dk; });
    const sk = this.props.state || 'ready'; const d = {}; ['ready', 'opening', 'making', 'notAvailable', 'error'].forEach((x) => { d[x] = x === sk; });
    const vals = Object.assign(base, { k: k, d: d, noop: () => {}, ro: false });
"""
PROPS = '"doc":{"editor":"enum","options":["paper","minutes","record","template"],"default":"paper"},"state":{"editor":"enum","options":["ready","opening","making","notAvailable","error"],"default":"ready"},'
for phone in (False, True):
    sfx = PH_SUFFIX(phone)
    page(f'DocViewer{sfx}.dc.html', 'Document viewer', 'Committees', f'Committees{sfx}.dc.html', phone, viewer(phone), '', PROPS, JS, 900)

c = proj / 'canvas.json'; d = json.loads(c.read_text())
y = canvas_rows(d, 'committees', [('DocViewer', 'The document viewer: papers, minutes, the record', 900, 'dvTitle')], 34060)
c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('ok', y)
