"""The agenda builder of a meeting (Committees canvas page). Desktop and phone.

Copy, rules and vocabularies from web/src/features/meetings/agenda (AgendaBuilderPage, AgendaList, ItemSheet, Chair, Preview,
PublishDialog, Tray, PlaceOnAgenda, messages) (master, 2026-11-29). The meeting is MCC 12/2026 (tools/mt_data.py): revision 2
is published; since then the secretary gave item 5 thirty minutes at the chair's request and replaced the large exposures
report, so the next publication is revision 3.

Tweaks: `viewer` (secretary: Nasrin Akter, who edits; chair: Abdul Kader, who reads, comments and agrees), `stage` (new: not
started; waitingChair: never published, waiting for the chair's agreement; published; inProgress: only items and papers can
be added, tabled at the meeting; held: nothing changes), `late` (a late paper waits for the chair), `dialog`, `error`.
The boards keep Farhana's sidebar whichever viewer is chosen, like the committee page. Safe to rerun.
"""
import json
from cm_kit import *
from mt_data import *

def h2(t, extra=''): return f'<h2 style="margin: 0; font-size: 16px; font-weight: 600{extra}">{t}</h2>'
def icon_line(t, icon, tone):
    return f'<span style="display: flex; align-items: flex-start; gap: 8px">{svg(I[icon], 16, f" style=\"flex-shrink: 0; margin-top: 2px; color: var(--{tone})\"")}<span>{t}</span></span>'
def bullets(items, size=14): return f'<ul style="margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: {size}px">' + ''.join(f'<li>{x}</li>' for x in items) + '</ul>'
def chips(names, phone):
    return '<div style="display: flex; flex-wrap: wrap; gap: 6px">' + ''.join(f'<span style="display: inline-flex; align-items: center; gap: 4px; height: {"36px" if phone else "28px"}; padding: 0 4px 0 10px; border: 1px solid var(--border); border-radius: 14px; font-size: 13px">{n}<button type="button" class="ghost" aria-label="Remove {n}" style="display: inline-flex; width: 24px; height: 24px; align-items: center; justify-content: center; border: 0; border-radius: 12px; background: transparent; color: var(--muted-fg)">{svg(I["x"], 12)}</button></span>' for n in names) + '</div>'
def sheet_tabs(cur):
    return ('<div role="tablist" aria-label="Parts of the item" style="display: flex; gap: 18px; border-bottom: 1px solid var(--border)">' + ''.join(
        f'<button type="button" role="tab" aria-selected="{"true" if l == cur else "false"}" onClick="{{{{op.{k}}}}}" style="height: 36px; padding: 0 2px; margin-bottom: -1px; border: 0; border-bottom: 2px solid {"var(--fg)" if l == cur else "transparent"}; background: transparent; font-size: 14px; font-weight: 500; color: {"var(--fg)" if l == cur else "var(--muted-fg)"}; cursor: pointer">{l}</button>'
        for l, k in (('Details', 'itemDetails'), ('Papers', 'itemPapers'), ('Who can see this', 'itemAccess'))) + '</div>')
DUR = lambda m: f'{m // 60} hr {m % 60} min' if m >= 60 and m % 60 else (f'{m // 60} hr' if m >= 60 else f'{m} min')
LATE_PAPER = ('Watch list addendum: Padma Textiles', 3)

# ================================================================ dialogs
def d_publish(phone):
    return '\n'.join(['<h3 style="margin: 0; font-size: 14px; font-weight: 600">What changed since revision 2 (members see only what they are allowed to see)</h3>',
                      bullets(['Time changed: Item 5 Credit line renewal for Meghna Agro', 'Time changed: Item 9 Any other business', 'Paper replaced: Item 8 Large exposures report, October']),
                      F('Note to members', area('Meghna Agro now has 30 minutes; the large exposures report is corrected.', phone, rows=2), phone, req=True, hint='One line on what changed, for example “Updated credit paper”.', err=('publish_note', 'Say in a few words what changed; the members read it.')),
                      check('Tell the members', True, phone, 'Turn it off for a minor correction.'),
                      sec('lateOn', muted('A late paper is waiting for the chair and will not be published yet: Watch list addendum: Padma Textiles.', 13))])
def d_preview(phone):
    line = lambda n, t, meta, extra='': f'<li style="display: flex; flex-direction: column; gap: 2px; padding: 6px 0; border-top: 1px solid var(--hover)"><span style="display: flex; justify-content: space-between; gap: 8px; font-size: 14px"><span style="font-weight: 500">{n} {t}</span>{muted(meta, 12)}</span>{extra}</li>'
    return ('\n'.join([note('This is what Farhana Rahman would see if you published now.'),
        '<h3 style="margin: 0; font-size: 13px; font-weight: 600">Credit proposals</h3><ul style="list-style: none; margin: 0; padding: 0">'
        + line('5', 'Credit line renewal for Meghna Agro', '09:25 · 30 min · For decision', muted('Late paper · Credit memo CR/2026/0142 · 14 pages · Valuation report: Meghna Agro warehouse · 4 pages', 12))
        + line('6', 'Restructuring: Jamuna Steel Mills — papers restricted', '09:55 · 15 min · For decision') + '</ul>',
        '<h3 style="margin: 0; font-size: 13px; font-weight: 600">For noting — taken together without discussion</h3><ul style="list-style: none; margin: 0; padding: 0">'
        + line('7', 'Watch list movements, October', '10:10 · 5 min · For noting') + line('8', 'Large exposures report, October', '10:15 · 5 min · For noting') + '</ul>']))
def d_add_item(phone):
    return '\n'.join([radios('What to add', 'ai-kind', ['An item', 'A break', 'A standing item'], 0, phone),
                      F('Title on the agenda', inp('', phone), phone, req=True, err=('addItem_title', 'Fill this in.')),
                      F('Section', sel(['Credit proposals', 'Opening', 'For noting', 'Close'], phone, 0), phone, req=True),
                      F('Purpose', sel(['For noting', 'For discussion', 'For decision'], phone, 0), phone, req=True),
                      F('Time in minutes', inp('', phone, typ='number'), phone, opt=True)])
def d_section(phone):
    return '\n'.join([F('Section title', inp('For noting', phone), phone, req=True, err=('section_title', 'Fill this in.')),
                      check('Consent section', True, phone, 'Taken together without discussion. Any member can ask for an item to be discussed.'),
                      check('Members only', False, phone, 'For the chair, members and secretaries only. Guests do not see it.'),
                      check('New items land here', False, phone, 'Papers added from Ready for an agenda go to the end of this section. One section at most.')])
def d_move_section(phone):
    return '\n'.join([F('Section', sel(['Opening', 'For noting', 'Close'], phone, 1), phone, req=True), radios('Where in the section', 'ms-where', ['At the end', 'At the start'], 0, phone)])
def d_move_position(phone): return F('Position', inp('2', phone, typ='number'), phone, req=True, err=('movePosition_pos', 'Give a number from 1 to 2.'))
def d_details(phone):
    return '\n'.join([sheet_tabs('Details'),
        F('Title on the agenda', inp('Credit line renewal for Meghna Agro', phone), phone, req=True, err=('itemDetails_title', 'Fill this in.')),
        radios('Purpose', 'it-purpose', ['For decision', 'For discussion', 'For noting'], 0, phone),
        F('Resolution sought', area(ITEMS[4][7], phone, rows=3), phone, opt=True),
        F('Note for the members', area('', phone, rows=2), phone, opt=True),
        F('Time in minutes', inp('30', phone, typ='number'), phone, opt=True),
        '<div style="display: flex; flex-direction: column; gap: 8px"><span style="font-size: 14px; font-weight: 500">Presenters</span>' + chips(['Imran Hossain'], phone)
        + F('Add a person', picker('', phone), phone)
        + f'<div style="display: flex; align-items: flex-end; gap: 8px"><div style="flex: 1">{F("Or type a name", inp("", phone), phone)}</div>{btn("Add the name", "noop", phone)}</div></div>',
        '<div style="display: flex; flex-direction: column; gap: 8px"><span style="font-size: 14px; font-weight: 500">In attendance</span>' + muted('For this item only; they see this item’s papers. Presenters are in attendance too.', 12)
        + muted('Nobody yet.', 13) + picker('', phone, 'Add a person in attendance') + '</div>'])
def d_papers(phone):
    prow = lambda t, src, extra='': f'<li style="display: flex; align-items: flex-start; gap: 8px; padding: 8px 0; border-top: 1px solid var(--hover)">{svg(I["file"], 16, " style=\"flex-shrink: 0; margin-top: 2px\"")}<span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 14px; font-weight: 500">{t}</span>{muted(src, 12)}</span>{extra}</li>'
    return '\n'.join([sheet_tabs('Papers'), muted('Papers in the order members see them.', 14),
        '<ul aria-label="Papers" style="list-style: none; margin: 0; padding: 0">' + prow('Credit memo CR/2026/0142', 'memo document · 14 pages · Late paper (chair agreed)') + prow('Valuation report: Meghna Agro warehouse', 'attachment · 4 pages · Late paper (chair agreed)') + '</ul>',
        '<h3 style="margin: 0; font-size: 14px; font-weight: 600">Memo files left out of the pack</h3>'
        + f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; font-size: 14px"><span>Site visit photos (attachment)</span>{btn("Put back in the pack", "noop", phone)}</div>',
        F('Upload a paper', f'<input type="file" style="font-size: 14px">', phone, hint='PDF, Word, Excel, PowerPoint or an image, up to 50 MB. Members read it as a PDF.')])
def d_access(phone):
    people = ['Abdul Kader', 'Shirin Akter', 'Farhana Rahman', 'Imran Hossain', 'Karim Reza', 'Mahmud Karim', 'Nasrin Akter', 'Rashed Khan', 'Sadia Islam', 'Tasnim Ahmed']  # 7 of them may see item 6
    lst = '<div style="display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow-y: auto; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px">' + ''.join(check(n, n not in ('Farhana Rahman', 'Shirin Akter', 'Tasnim Ahmed'), phone) for n in people) + '</div>'
    return '\n'.join([sheet_tabs('Who can see this').replace('Details', 'Details'), radios('Who can see this', 'ac-who', ['Everyone attending the meeting', 'Only these people'], 1, phone),
                      muted('People attending the meeting. The restriction stays when a paper is replaced.', 12), lst,
                      check('Hide the title from people who cannot see the item', False, phone, 'They see “Restricted item” instead of the title.'),
                      F('Classification', sel(['Confidential', 'Strictly confidential'], phone, 0), phone),
                      muted('A member who declares a conflict will not see the papers (from the next release: conflicts of interest).', 12)])
def d_record_agreement(phone):
    return F('When and how it was given', area('', phone, rows=2), phone, req=True, hint='For example “By email on 4 Dec”.', err=('recordAgreement_how', 'Say when and how the chair gave it.'))
def d_chair_answer(phone):
    return '\n'.join([radios('The chair’s answer', 'ca-ans', ['Agree to include it', 'Not this meeting'], 0, phone), d_record_agreement(phone).replace('recordAgreement_how', 'chairAnswer_how')])
AGENDA_DIALOGS = {
    'publish': dict(title='Publish revision 3 of the agenda', lead='Members see only what they are allowed to see. Until then they read the last revision.', body=d_publish, ok='Publish', req=['note'],
                    refuse='The chair agrees the agenda before it is first published. Ask the chair, or record their agreement.', toast='Revision 3 of the agenda is published.'),
    'preview': dict(title='Preview as Farhana Rahman', lead='', body=d_preview, ok='Close', solo=True, wide=True),
    'addItem': dict(title='Add item', lead='', body=d_add_item, ok='Add', req=['title'], refuse='This standing item is already on the agenda.', toast='Revaluation timetable added at position 3 in Credit proposals.'),
    'section': dict(title='Section: For noting', lead='', body=d_section, ok='Save', req=['title'], toast='Saved.'),
    'moveSection': dict(title='Move Large exposures report, October to another section', lead='', body=d_move_section, ok='Move', refuse='Someone changed the agenda after you opened it. The latest agenda is shown now; check it and try again.', toast='Large exposures report, October moved to position 2 in Close.'),
    'movePosition': dict(title='Move Large exposures report, October to a position', lead='A position from 1 to 2 in For noting', body=d_move_position, ok='Move', req=['pos'], toast='Item 7, Large exposures report, October, moved to position 1 in For noting.'),
    'removeItem': dict(title='Remove Credit line renewal for Meghna Agro from the agenda?', lead='The item is taken off the draft. Its paper goes back to Ready for an agenda, still accepted.', body=lambda phone: '', ok='Remove', cancel='Keep it', danger=True, toast='Credit line renewal for Meghna Agro removed.'),
    'removeSection': dict(title='Remove the section Close?', lead='The section is empty. It is taken off the draft.', body=lambda phone: '', ok='Remove', cancel='Keep it', danger=True, refuse='Only an empty section can be removed. Move or remove its items first.'),
    'itemDetails': dict(title='Item 5 · Credit line renewal for Meghna Agro', lead='From the queue: CR/2026/0142', body=d_details, ok='Save', cancel='Close', wide=True, req=['title'], refuse='Someone chosen is not cleared for this classification.', toast='Credit line renewal for Meghna Agro saved.'),
    'itemPapers': dict(title='Item 5 · Credit line renewal for Meghna Agro', lead='From the queue: CR/2026/0142', body=d_papers, ok='Save', cancel='Close', wide=True, refuse='An item has at most 20 papers.', toast='Paper added.'),
    'itemAccess': dict(title='Item 6 · Restructuring: Jamuna Steel Mills', lead='From the queue: CR/2026/0147', body=d_access, ok='Save', cancel='Close', wide=True, refuse='Only people attending the meeting can be chosen.', toast='Restructuring: Jamuna Steel Mills saved.'),
    'recordAgreement': dict(title='Record the chair’s agreement', lead='For an agreement the chair gave by email or in person. It is recorded in your name, for the chair.', body=d_record_agreement, ok='Record the agreement', req=['how'], toast='The chair’s agreement is recorded.'),
    'agree': dict(title='Agree the agenda?', lead='You agree the agenda as it stands now. The secretary can then publish it to the members.', body=lambda phone: '', ok='Agree the agenda', cancel='Not yet', refuse='The chair has already agreed the agenda.', toast='You agreed the agenda.'),
    'chairAnswer': dict(title='The chair’s answer: Watch list addendum: Padma Textiles', lead='For an answer the chair gave by email or in person. It is recorded in your name, for the chair.', body=d_chair_answer, ok='Record the answer', req=['how'], toast='Watch list addendum: Padma Textiles is agreed and will be published as a late paper.'),
    'notThis': dict(title='Not this meeting: Watch list addendum: Padma Textiles?', lead='The paper is taken off the item and not published.', body=lambda phone: '', ok='Not this meeting', danger=True, toast='Watch list addendum: Padma Textiles is not for this meeting.'),
    'trayAdd': dict(title='Add Concentration limits for the agro sector to the agenda', lead='Late: papers were due on 11 Nov 2026. This goes to the chair for agreement first; it is not published or timed until the chair agrees.', body=lambda phone: '', ok='Add to agenda',
                    refuse='This paper is no longer ready for an agenda: it was returned, declined, withdrawn or decided. The list shows the latest.', toast='Concentration limits for the agro sector added at position 3 in Credit proposals.'),
}

# ================================================================ the page
ITEM_MENU = [('Edit…', 'op.itemDetails', False), ('Papers…', 'op.itemPapers', False), ('Who can see this…', 'op.itemAccess', False), ('Move up', 'noop', False), ('Move down', 'noop', False),
             ('Move to section…', 'op.moveSection', False), ('Make a sub-item of the item above', 'noop', False), ('Move to position…', 'op.movePosition', False), ('Add a sub-item…', 'op.addItem', False), ('Remove from agenda', 'op.removeItem', True)]
SUB_MENU = [('Edit…', 'op.itemDetails', False), ('Papers…', 'op.itemPapers', False), ('Who can see this…', 'op.itemAccess', False), ('Move up', 'noop', False), ('Move down', 'noop', False),
            ('Make an item again', 'noop', False), ('Move to position…', 'op.movePosition', False), ('Remove from agenda', 'op.removeItem', True)]
def mid(n): return 'it' + n.replace('.', '_')
def sec_mid(i): return f'sc{i}'
def item_row(it, phone):
    num, title, start, mins, purpose, pres, late, res, papers, ref, sub, restricted = it
    pages = sum(p for _, p in papers)
    facts = [x for x in (ref, f'Presenter: {pres}' if pres else '', (f'{len(papers)} paper{"s" if len(papers) != 1 else ""} ({pages} page{"s" if pages != 1 else ""})' if papers else '')) if x]
    late_txt = 'Late paper (chair agreed)' if num == '5' else ''
    fl = muted(' · '.join(facts), 13) + (f'<span style="font-size: 13px"> · {late_txt}</span>' if late_txt else '')
    if num == '7': fl += sec('lateOn', '<span style="font-size: 13px"> · A late paper is waiting for the chair</span>')
    lock = f'<span style="display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-2)">{svg(I["lock"], 13)}Only {restricted} people can see this</span>' if restricted else ''
    handle = sec('c.editable', f'<button type="button" class="ghost" aria-label="Drag to move: {title}" style="display: inline-flex; align-items: center; justify-content: center; width: {"32px" if phone else "24px"}; height: {"44px" if phone else "28px"}; border: 0; background: transparent; color: var(--muted-fg); cursor: grab">{svg(I["grip"], 16)}</button>')
    menu = (sec('c.editable', row_menu(mid(num), f'Actions for {title}', SUB_MENU if sub else ITEM_MENU, phone))
            + sec('c.addOnly', row_menu(mid(num) + 'P', f'Actions for {title}', [('Papers…', 'op.itemPapers', False)], phone)))
    timing = muted(' · '.join(x for x in (start, f'{mins} min' if mins else '') if x), 13)
    main = (f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px"><span style="font-size: 14px"><strong style="font-weight: 600">{title}</strong> <span style="color: var(--muted-fg)">{purpose}</span></span>'
            + f'<span>{fl}</span>' + lock + (timing if phone else '') + '</span>')
    numc = f'<span style="width: {"30px" if not sub else "36px"}; flex-shrink: 0; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums">{num}</span>'
    right = '' if phone else f'<span style="flex-shrink: 0; text-align: right">{timing}</span>'
    row_ = (f'<li style="display: flex; align-items: flex-start; gap: 8px; padding: 10px {"0" if phone else "12px"} 10px {"24px" if sub else ("0" if phone else "12px")}; border-top: 1px solid var(--hover)">'
            + handle + numc + main + right + menu + '</li>')
    if num != '6': return row_
    # an officer who declared an interest: no handle (its space kept), no menu, the item's own words
    recused = (f'<li style="display: flex; align-items: flex-start; gap: 8px; padding: 10px {"0" if phone else "12px"}; border-top: 1px solid var(--hover)"><span aria-hidden="true" style="width: {"32px" if phone else "24px"}; flex-shrink: 0"></span>{numc}'
               + f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px"><span style="font-size: 14px"><strong style="font-weight: 600">{title}</strong> <span style="color: var(--muted-fg)">{purpose}</span></span>'
               + muted('You declared an interest. Another secretary or an administrator handles this item.', 13) + '</span>' + ('' if phone else f'<span style="flex-shrink: 0">{timing}</span>') + '</li>')
    return sec('c.notRecused', row_) + sec('c.recused', recused)
def agenda_list(phone):
    out = ''
    for i, (title, consent, members, lands, items) in enumerate(AGENDA):
        tot = sum(it[3] for it in items)
        bd = (badge('Consent items', 'neutral') if consent else '') + (badge('Members only', 'neutral') if members else '') + (muted('New items land here', 12) if lands else '')
        smenu = [('Rename and settings…', 'op.section', False), ('Make it an ordinary section' if consent else 'Make it a consent section', 'noop', False), ('Members only: off', 'noop', False)] + ([] if lands else [('New items land here', 'noop', False)]) + [('Move section up', 'noop', False), ('Move section down', 'noop', False), ('Remove section', 'op.removeSection', True)]
        head = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px {"0" if phone else "12px"} 8px; border-bottom: 1px solid var(--border)"><h3 style="margin: 0; font-size: 15px; font-weight: 600">{title}</h3>{bd}'
                f'<span style="margin-left: auto; display: inline-flex; align-items: center; gap: 6px">{muted(items[0][2] + " · " + DUR(tot), 13)}' + sec('c.editable', row_menu(sec_mid(i), f'Actions for the section {title}', smenu, phone)) + '</span></div>')
        out += f'<section aria-label="{title}">{head}<ol style="list-style: none; margin: 0; padding: 0">' + ''.join(item_row(it, phone) for it in items) + '</ol></section>'
    adds = sec('c.canAdd', f'<div style="display: flex; flex-wrap: wrap; gap: 8px; padding: 12px {"0" if phone else "12px"} 0">{btn("+ Add item", "op.addItem", phone)}' + sec('c.editable', btn('+ Add section', 'op.section', phone)) + '</div>')
    total = (f'<div style="display: flex; align-items: center; gap: 8px; padding: 12px {"0" if phone else "12px"}; font-size: 14px">Total 1 hr 30 min · ends 10:30 · planned end 10:30{svg(I["check"], 16, " style=\"color: var(--ok-fg)\"")}</div>')
    hint = f'<p style="{SR}">To move with the keyboard, press Space, then the arrow keys, then Space to drop or Escape to cancel. Every move is also in the item’s menu.</p>'
    return f'<div style="{CARD}; {"padding: 0 14px" if phone else ""}">{hint}{out}{adds}{total}</div>'
def tray(phone):
    card_ = (f'<li style="display: flex; gap: 8px; padding: 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg)">' + sec('c.editable', f'<span aria-hidden="true" style="color: var(--muted-fg)">{svg(I["grip"], 16)}</span>')
             + '<span style="flex: 1; display: flex; flex-direction: column; gap: 3px">' + f'<span style="{MONO}; font-size: 12px; color: var(--muted-fg)">RSK/2026/0046</span><strong style="font-size: 14px; font-weight: 600">Concentration limits for the agro sector</strong>'
             + muted('For discussion · Shirin Akter', 13) + muted('Accepted 16 Nov 2026', 12) + f'<span style="margin-top: 4px">{btn("Add to agenda", "op.trayAdd", phone, aria="Add to agenda: Concentration limits for the agro sector")}</span></span></li>')
    return (f'<aside aria-labelledby="tray-h" style="{CARD}; padding: 14px; display: flex; flex-direction: column; gap: 10px; {"" if phone else "width: 320px; flex-shrink: 0; position: sticky; top: 16px"}">'
            + '<h2 id="tray-h" style="margin: 0; font-size: 15px; font-weight: 600">Ready for an agenda (1)</h2>' + f'<ul style="list-style: none; margin: 0; padding: 0">{card_}</ul></aside>')

def status_box(phone):
    deadline = ('<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px"><strong style="font-weight: 600">Papers due 11 Nov 2026</strong>'
                + sec('s.firstOnTime', f'<span style="display: inline-flex; align-items: center; gap: 4px">{svg(I["check"], 14, " style=\"color: var(--ok-fg)\"")}published on time</span>')
                + sec('s.waitingChair', f'<span style="display: inline-flex; align-items: center; gap: 4px; color: var(--warn-fg)">{svg(I["tri"], 14)}The deadline has passed: late papers go to the chair first.</span>') + '</span>')
    chair = (sec('s.agreed', icon_line('Chair’s agreement: Abdul Kader, 10 Nov 2026, 17:40', 'check', 'ok-fg'))
             + sec('s.waitingChair', f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{icon_line("Waiting for the chair’s agreement", "clock", "muted-fg")}' + sec('v.secretary', btn('Record the chair’s agreement…', 'op.recordAgreement', phone)) + '</span>'))
    pub = sec('s.published', '<span>There are changes the members do not see yet. Publish a revision to show them.</span>')
    notes = (sec('v.chair', muted('You read the draft agenda. Only the secretaries change it.', 14)) + sec('s.held', muted('The meeting has been held or cancelled: the agenda can no longer change.', 14))
             + sec('s.inProgress', muted('The meeting is in progress: you can add items and papers, marked “Tabled at the meeting”.', 14)))
    return f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--subtle); font-size: 14px">{deadline}{chair}{pub}{notes}</div>'

def chair_panel(phone):
    comment = '<li style="display: flex; flex-direction: column; gap: 2px; font-size: 14px">' + muted('Abdul Kader, 16 Nov 2026, 18:02', 12) + '<span>Please give Meghna Agro 30 minutes, and take the watch list with the consent items.</span></li>'
    ctrls = sec('v.chair', '\n'.join([F('Comment to the secretary', area('', phone, rows=2), phone, opt=True),
                                      f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Send comments", "sent", phone)}' + sec('s.waitingChair', btn('Agree the agenda', 'op.agree', phone, 'primary')) + '</div>'
                                      + sec('sentOk', '<span role="status" style="font-size: 13px; color: var(--ok-fg)">Your comment was sent to the secretaries.</span>')]))
    title = sec('c.chairWaiting', h2('The draft agenda is waiting for your agreement')) + sec('c.chairNotWaiting', h2('Comments from the chair'))
    return sec('c.chairPanel', f'<section style="{CARD}; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px">{title}' + sec('s.published', f'<ul style="list-style: none; margin: 0; padding: 0">{comment}</ul>') + ctrls + '</section>')
def late_panel(phone):
    act = (sec('v.chair', f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Not this meeting", "op.notThis", phone)}{btn("Agree to include it", "agreeLate", phone, "primary")}</div>')
           + sec('v.secretary', f'<div>{btn("Record the chair’s answer…", "op.chairAnswer", phone)}</div>'))
    title = sec('v.chair', h2('Late papers: your agreement is needed')) + sec('v.secretary', h2('Late papers waiting for the chair'))
    return sec('lateOn', f'<section style="border: 1px solid var(--warn-border); border-radius: 10px; background: var(--card); padding: 14px 16px; display: flex; flex-direction: column; gap: 6px">{title}'
                         + f'<strong style="font-size: 14px; font-weight: 600">{LATE_PAPER[0]} (item: Watch list movements, October)</strong>' + muted(f'RSK/2026/0044 · For noting · {LATE_PAPER[1]} pages', 13)
                         + '<span style="font-size: 14px">Papers were due on 11 Nov 2026.</span>' + act + '</section>')
def preview_as(phone):
    return (f'<div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px"><div style="display: flex; flex-direction: column; gap: 6px; {"flex: 1" if phone else "width: 280px"}"><label style="font-size: 13px; font-weight: 500">Preview as</label>'
            + sel(['Farhana Rahman', 'Abdul Kader', 'Imran Hossain', 'Karim Reza', 'Mahmud Karim', 'Rashed Khan', 'Shirin Akter', 'Tasnim Ahmed'], phone) + '</div>' + btn('Preview', 'op.preview', phone, 'outline', 'eye') + '</div>')
def start_chooser(phone):
    form = (f'<form style="{CARD}; padding: 16px; display: flex; flex-direction: column; gap: 12px; max-width: 640px">'
            + '<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 10px"><legend style="margin-bottom: 8px; font-size: 15px; font-weight: 600">How would you like to start?</legend>'
            + f'<label style="display: flex; gap: 10px; font-size: 14px; cursor: pointer"><input type="radio" name="st" checked style="margin: 3px 0 0; accent-color: var(--primary)"><span style="display: flex; flex-direction: column; gap: 2px"><span>The committee’s standard agenda</span>{muted("Opening · Welcome and apologies · Declarations of interest · Minutes of the last meeting · Matters arising and actions · Credit proposals · For noting · Close · Any other business", 12)}</span></label>'
            + f'<label style="display: flex; gap: 10px; font-size: 14px; cursor: pointer"><input type="radio" name="st" style="margin: 3px 0 0; accent-color: var(--primary)"><span style="display: flex; flex-direction: column; gap: 2px"><span>Copy an earlier meeting</span>{muted("Copies sections, items, times and presenters. Never papers or queue items.", 12)}</span></label></fieldset>'
            + f'<div>{btn("Start", "noop", phone, "primary")}</div></form>')
    return sec('v.secretary', form) + sec('v.chair', muted('The secretary has not started the agenda yet.', 14))

def agenda_page(phone):
    badges = sec('s.waitingChair', badge('Draft · not published yet', 'neutral')) + sec('s.everPublished', badge('Draft · last published: revision 2', 'ok'))
    act = sec('c.canPublish', btn('Publish revision 3', 'op.publish', phone, 'primary', 'send')) + sec('c.canPublishFirst', btn('Publish revision 1', 'op.publish', phone, 'primary', 'send'))
    lead_ = f'<a href="Meeting{PH_SUFFIX(phone)}.dc.html" style="font-size: 14px; color: var(--fg)">Back to the meeting</a>'
    head = title_block(f'Agenda: {NAME}', lead_, phone, act, badges)
    when = f'<span style="font-size: {"15px" if phone else "16px"}">{WHEN_LONG} · {TIMES}</span>'
    main = (status_box(phone) + chair_panel(phone) + late_panel(phone) + preview_as(phone)
            + (f'<div style="display: flex; flex-direction: column; gap: 16px">{agenda_list(phone)}' + sec('c.canAdd', tray(phone)) + '</div>' if phone
               else f'<div style="display: flex; align-items: flex-start; gap: 16px"><div style="flex: 1; min-width: 0">{agenda_list(phone)}</div>' + sec('c.canAdd', tray(phone)) + '</div>'))
    return head + when + sec('s.new', start_chooser(phone)) + sec('s.started', main)

MENU_IDS = [mid(it[0]) for it in ITEMS] + [mid(it[0]) + 'P' for it in ITEMS] + [sec_mid(i) for i in range(len(AGENDA))]
AGENDA_JS = r"""
    const viewer = st.viewer || this.props.viewer || 'secretary';
    const v = { secretary: viewer === 'secretary', chair: viewer === 'chair' };
    const sk = this.props.stage || 'published'; const s = {}; ['new', 'waitingChair', 'published', 'inProgress', 'held'].forEach((k) => { s[k] = k === sk; });
    s.started = !s.new; s.everPublished = s.published || s.inProgress || s.held; s.agreed = s.everPublished; s.firstOnTime = s.everPublished;
    const editable = v.secretary && (s.waitingChair || s.published); const canAdd = v.secretary && (editable || s.inProgress);
    const late = !!this.props.late;
    const c = { editable: editable, canAdd: canAdd, addOnly: canAdd && !editable, canPublish: v.secretary && (s.published || s.inProgress), canPublishFirst: v.secretary && s.waitingChair,
      chairPanel: v.chair || s.published, chairWaiting: v.chair && s.waitingChair, chairNotWaiting: !(v.chair && s.waitingChair), recused: v.secretary && !!this.props.recused };
    c.notRecused = !c.recused;
""" + menus_js(MENU_IDS) + dialogs_js(AGENDA_DIALOGS) + r"""    const noop = () => this.setState({ menu: '' });
    const vals = Object.assign(base, { v: v, s: s, c: c, lateOn: late && !st.lateDone, sentOk: !!st.sent, sent: () => this.setState({ sent: true }),
      agreeLate: () => this.setState({ lateDone: true, toast: 'Watch list addendum: Padma Textiles is agreed and will be published as a late paper.' }),
      mo: mo, mt: mt, dg: dg, op: op, sb: sb, al: al, fe: fe, noop: noop, ro: false });
"""
AGENDA_PROPS = ('"viewer":{"editor":"enum","options":["secretary","chair"],"default":"secretary"},"stage":{"editor":"enum","options":["new","waitingChair","published","inProgress","held"],"default":"published"},'
                '"late":{"editor":"boolean","default":false},"recused":{"editor":"boolean","default":false},' + dlg_props(AGENDA_DIALOGS))

for phone in (False, True):
    sfx = PH_SUFFIX(phone)
    page(f'Agenda{sfx}.dc.html', f'Agenda: {NAME}', 'Committees', f'Committees{sfx}.dc.html', phone, agenda_page(phone), all_dialogs(AGENDA_DIALOGS, phone), AGENDA_PROPS, AGENDA_JS, 1500)

c = proj / 'canvas.json'; d = json.loads(c.read_text())
y = canvas_rows(d, 'committees', [('Agenda', 'The agenda builder: MCC 12/2026', 1500, 'mtAgendaTitle')], 10420)
c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('ok', y)
