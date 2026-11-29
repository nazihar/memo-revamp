"""The minutes of a meeting and the minutes editor (Committees canvas page). Desktop and phone.

Copy, rules and vocabularies from web/src/features/minutes (MinutesPage, SecretaryPanel, ReviewCard and ConfirmCard,
ReaderCard, CommentsPanel, ApprovedPanel, CopyViewer, MinutesEditorPage, dialogs, messages) (master, 2026-11-29).

The minutes are those of MCC 11/2026 (Thursday 5 November 2026), approved by circulation: the chair agreed the draft, the
secretary circulated it on 13 November, and comments are due by Friday 20 November. Farhana's copy leaves out item 2
(restricted). She suggested a correction to item 4.

Tweaks: `viewer` (member: Farhana Rahman; secretary: Nasrin Akter; chair: Abdul Kader, who reviews and approves),
`stage` (draft, chairReview, circulated, awaitingChair, approved), `dialog`, `error`. The editor board: `viewer`
(secretary edits; chair suggests) and `state` (ready, saving, refused). Safe to rerun.
"""
import json
from cm_kit import *

MNAME = 'Management Credit Committee — MCC 11/2026'
ITEMS11 = [('1', 'Welcome and apologies'), ('2', 'Restricted item'), ('3', 'Limit renewal: Surma Tea Estates'), ('4', 'Security cover of Meghna Agro'), ('5', 'Funding plan for the cold-chain portfolio')]
def h2(t, extra=''): return f'<h2 style="margin: 0; font-size: 16px; font-weight: 600{extra}">{t}</h2>'
def card(html, phone, tone=None):
    b = 'var(--warn-border)' if tone == 'warn' else 'var(--border)'
    return f'<section style="border: 1px solid {b}; border-radius: 10px; background: var(--card); padding: {"14px" if phone else "16px 18px"}; display: flex; flex-direction: column; gap: 10px">{html}</section>'
def btns(*b, phone=False, end=False): return f'<div style="display: flex; flex-wrap: wrap; gap: 8px; {"justify-content: flex-end" if end else ""}">' + ''.join(b) + '</div>'
def status(t, tone='ok'): return f'<span role="status" style="font-size: 14px; color: var(--{tone}-fg)">{t}</span>'
B44 = lambda label, click, phone, kind='outline', href=None: btn(label, click, True, kind, href=href).replace('font-size: 15px', 'font-size: 14px') if not phone else btn(label, click, True, kind, href=href)

STAGES = [('draft', 'Draft', 'neutral'), ('chairReview', 'With the chair for review', 'warn'), ('circulated', 'Circulated for comments', 'warn'), ('awaitingChair', 'Waiting for the chair’s approval', 'warn'), ('approved', 'Approved on 23 Nov 2026', 'ok')]
STEPS = ['Draft', 'Chair’s review', 'Circulated for comments', 'Comment period ended', 'Approved by the chair']
CUR = {'draft': 0, 'chairReview': 1, 'circulated': 2, 'awaitingChair': 4, 'approved': 5}
def steps(phone):
    out = ''
    for k, n in CUR.items():
        lis = ''
        for i, l in enumerate(STEPS):
            done, now = (i < n) or (k == 'awaitingChair' and i < 4), i == n
            circ = (f'<span aria-hidden="true" style="display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; flex-shrink: 0; border-radius: 50%; font-size: 12px; font-weight: 600; '
                    + ('background: var(--primary); color: var(--primary-fg)">' + str(i + 1) if now else ('border: 1px solid var(--ok-border); background: var(--ok-bg); color: var(--ok-fg)">' + svg(I['check'], 12) if done else 'border: 1px solid var(--border); color: var(--muted-fg)">' + str(i + 1))) + '</span>')
            lis += (f'<li style="display: flex; align-items: center; gap: 8px; font-size: 13px; {"font-weight: 600; color: var(--fg)" if now else ("color: var(--fg)" if done else "color: var(--muted-fg)")}">{circ}{l}'
                    + f'<span style="{SR}">{" (now)" if now else (" (done)" if done else "")}</span></li>')
        out += sec('s.' + k, f'<nav aria-label="Steps"><ol style="list-style: none; margin: 0; padding: 0; display: flex; {"flex-direction: column; gap: 8px" if phone else "flex-wrap: wrap; gap: 8px 22px"}">{lis}</ol></nav>')
    return out

# ---------------------------------------------------------------- cards
def reader_card(phone):
    mine = (f'<div style="display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-top: 1px solid var(--hover)"><h3 style="margin: 0; font-size: 14px; font-weight: 600">Your comments</h3>'
            + muted('Item 4 · sent on 16 Nov 2026', 12) + '<span style="font-size: 14px">The revaluation of the Meghna Agro warehouse was asked for by the end of November, not the end of December.</span>'
            + sec('s.circulated', muted('No reply yet.', 13)) + sec('s.awaitingChair', '<span style="font-size: 13px">Adopted — Nasrin Akter: Corrected in version 6.</span>') + '</div>')
    acts = sec('s.circulated', btns(B44('Read the minutes', None, phone, 'primary', href='DocViewer' + PH_SUFFIX(phone) + '.dc.html'), sec('notAnswered', B44('No comments', 'op.noComments', phone)), B44('Suggest a correction', 'op.suggest', phone)))
    acts += sec('s.awaitingChair', btns(B44('Read the minutes', None, phone, 'primary', href='DocViewer' + PH_SUFFIX(phone) + '.dc.html')))
    return card(h2(f'Draft minutes of MCC 11/2026') + sec('s.circulated', '<span style="font-size: 14px">Please send any comments by Friday 20 November.</span>')
                + acts + sec('saidNone', status('You told the secretary you have no comments. You can still suggest a correction.')) + mine, phone)
def review_card(phone):
    return card(h2('Draft minutes of MCC 11/2026 — ready for your review')
                + btns(B44('Read the draft', None, phone, 'outline', href='DocViewer' + PH_SUFFIX(phone) + '.dc.html'), B44('Suggest changes in the document', None, phone, href='MinutesEdit' + PH_SUFFIX(phone) + '.dc.html'))
                + muted('Your changes show as suggestions the secretary accepts or rejects.', 13)
                + F('Comments to the secretary', area('', phone, rows=4), phone, opt=True, err=('review_comment', 'Say what should change.'))
                + sec('al.review.hasAlert', f'<div role="alert" style="padding: 10px 12px; border-radius: 8px; border: 1px solid var(--danger-border, var(--border)); background: var(--danger-bg, var(--subtle)); color: var(--danger-fg); font-size: 14px">The draft is not with you for review.</div>')
                + btns(B44('Send back with comments', 'sendBack', phone), B44('Ready to circulate', 'agreed', phone, 'primary'), end=True), phone)
def confirm_card(phone):
    return card(h2('Approve the minutes of MCC 11/2026 (5 November 2026)') + '<span style="font-size: 14px">The comment period has ended.</span>'
                + f'<div>{B44("Read the final minutes", "noop", phone)}</div>' + '<span style="font-size: 14px">When you approve, the minutes are locked and kept as the permanent record.</span>'
                + btns(B44('Not yet', None, phone, href='Meeting' + PH_SUFFIX(phone) + '.dc.html'), B44('Approve the minutes', 'op.stepUp', phone, 'primary'), end=True)
                + f'<span style="align-self: flex-end">{muted("You will confirm with your authenticator.", 12)}</span>', phone)

def secretary_panel(phone):
    ln = lambda t: f'<span style="font-size: 14px">{t}</span>'
    lines = (sec('s.draft', f'<span style="font-size: 14px; font-weight: 500">Draft ready (version 4, 12 Nov 2026, 15:20)</span>'
                 + f'<div style="padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; font-size: 14px; display: flex; flex-direction: column; gap: 4px"><span>Abdul Kader sent the draft back on 12 Nov 2026.</span><span>“Give the conditions of MCC/2026/030 in full.”</span></div>')
             + sec('s.chairReview', ln('The draft is with Abdul Kader for review.') + f'<span style="font-size: 14px; font-weight: 500">Draft ready (version 5, 12 Nov 2026, 17:02)</span>')
             + sec('s.circulated', row_(ln('Circulated on 13 Nov 2026. Comments by Friday 20 November.'), btn('Change the deadline', 'op.deadline', phone))
                   + f'<span style="font-size: 14px; font-weight: 500">Draft ready (version 6, 16 Nov 2026, 11:40)</span>' + muted('Edits you make now update everyone’s copy a few minutes after you save.', 13))
             + sec('s.awaitingChair', ln('The comment period has ended: 5 said no comments, 1 suggestion, 2 did not answer.') + ln('Waiting for Abdul Kader to approve.')))
    bt = lambda *b: btns(*b)
    buttons_ = (sec('s.draft', bt(B44('Open in the editor', None, phone, 'primary', href='MinutesEdit' + PH_SUFFIX(phone) + '.dc.html'), B44('See the copy for…', 'op.seeCopy', phone), B44('Read my copy', None, phone, 'outline', href='DocViewer' + PH_SUFFIX(phone) + '.dc.html'), B44('Send to the chair', 'op.sendChair', phone, 'primary'), B44('Circulate for comments', 'op.circulate', phone, 'primary')))
                + sec('s.chairReview', bt(B44('Open in the editor', None, phone, href='MinutesEdit' + PH_SUFFIX(phone) + '.dc.html'), B44('Read my copy', None, phone, 'outline', href='DocViewer' + PH_SUFFIX(phone) + '.dc.html'), B44('Record the chair’s agreement…', 'op.recordAgreement', phone), B44('Take back to draft…', 'op.takeBack', phone)))
                + sec('s.circulated', bt(B44('Open in the editor', None, phone, href='MinutesEdit' + PH_SUFFIX(phone) + '.dc.html'), B44('See the copy for…', 'op.seeCopy', phone), B44('Read my copy', None, phone, 'outline', href='DocViewer' + PH_SUFFIX(phone) + '.dc.html'), B44('Ask someone else for comments…', 'op.askOthers', phone), B44('End the comment period now…', 'op.endPeriod', phone), B44('Take back to draft…', 'op.takeBack', phone))))
    fill = sec('s.draft', '<section style="display: flex; flex-direction: column; gap: 8px; padding-top: 12px; border-top: 1px solid var(--hover)">' + h2('Fill an item again') + muted('An item’s block is filled again from its decision and your notes. Your edits elsewhere stay.', 13)
               + '<ul style="list-style: none; margin: 0; padding: 0">' + ''.join(f'<li style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 0; border-top: 1px solid var(--hover); font-size: 14px"><span>Item {n} — {t if n != "2" else "Approval of a staff loan"}</span>{btn("Fill it again", "op.fillItem", phone, aria=f"Fill item {n} again")}</li>' for n, t in ITEMS11) + '</ul>'
               + f'<div>{btn("Make the whole draft again…", "op.makeAgain", phone)}</div></section>')
    return card(f'<span role="status" style="{SR}"></span>' + lines + buttons_ + fill, phone) + sec('c.comments', comments_panel(phone))
def row_(a, b): return f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px">{a}{b}</div>'
def comments_panel(phone):
    sug = (f'<li style="border: 1px solid var(--border); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 6px">' + muted('Farhana Rahman · Item 4 · 16 Nov 2026', 12)
           + '<span style="font-size: 14px">The revaluation of the Meghna Agro warehouse was asked for by the end of November, not the end of December.</span>'
           + sec('s.circulated', F('Note to the member', inp('', phone), phone, opt=True) + btns(btn('Adopt', 'adopted', phone, aria='Adopt: Farhana Rahman, Item 4'), btn('Do not adopt', 'noop', phone, aria='Do not adopt: Farhana Rahman, Item 4')))
           + sec('s.awaitingChair', '<span style="font-size: 13px">Adopted — Nasrin Akter: Corrected in version 6.</span>') + '</li>')
    return card(h2('Comments') + '<span style="font-size: 14px">8 readers: 3 said no comments · 1 suggestion · 4 have not answered yet</span>' + muted('No comments: Shirin Akter, Mahmud Karim, Rashed Khan', 13)
                + f'<ul style="list-style: none; margin: 0; padding: 0">{sug}</ul>', phone)

def approved_panel(phone):
    stamp = f'<span style="display: flex; align-items: flex-start; gap: 8px; font-size: 14px">{svg(I["shield"], 16, " style=\"flex-shrink: 0; margin-top: 2px; color: var(--ok-fg)\"")}Approved by Abdul Kader, Chair — authenticated with password and authenticator</span>'
    rec = ('<section style="display: flex; flex-direction: column; gap: 8px">' + h2('The record')
           + f'<span style="{MONO}; font-size: 13px">Record version 1: PDF/A, fingerprint a3f9c1…c21e</span>' + sec('v.member', '<span style="font-size: 14px">Your copy leaves out item 2 (restricted).</span>') + stamp
           + f'<div>{btn("Check", "checkRec", phone)}</div>' + sec('checked', status('The record matches its approval: nothing has changed since it was approved.')) + '</section>')
    corr = ('<section style="display: flex; flex-direction: column; gap: 8px; padding-top: 12px; border-top: 1px solid var(--hover)">' + h2('Corrections') + muted('Corrections: none', 14)
            + sec('v.secretary', f'<div>{btn("Propose a correction", "op.propose", phone)}</div>') + '</section>')
    return card(f'<div>{B44("Read the minutes", "noop", phone, "primary")}</div>' + rec + corr, phone)

def minutes_page(phone):
    badges = ''.join(sec('s.' + k, badge(l, t)) for k, l, t in STAGES)
    head = title_block(f'Minutes — {MNAME}', lead('5 November 2026 · approved by circulation', phone), phone, '', badges, back=('Back to the meeting', 'Meeting' + PH_SUFFIX(phone) + '.dc.html'))
    na = f'<div style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 48px 16px; border: 1px dashed var(--border); border-radius: 10px; text-align: center"><strong style="font-size: 15px; font-weight: 600">This copy is not available to you.</strong></div>'
    body = (sec('c.notAvailable', na) + sec('c.readable', steps(phone) + sec('c.confirm', confirm_card(phone)) + sec('c.review', review_card(phone)) + sec('c.reader', reader_card(phone))
            + sec('c.secretary', secretary_panel(phone)) + sec('s.approved', approved_panel(phone))))
    return f'<div style="display: flex; flex-direction: column; gap: 16px; max-width: 860px">{head}{body}</div>'

# ---------------------------------------------------------------- dialogs
REASON = lambda key: lambda phone: F('Reason', area('', phone, rows=3), phone, req=True, err=(f'{key}_reason', 'Say why.'))
def d_circulate(phone): return F('Comments by', inp('', phone, typ='date'), phone, opt=True, hint='Leave it empty for the committee’s usual number of working days.', err=('circulate_by', 'Choose a day from tomorrow to a year ahead.'))
def d_agreement(phone): return '\n'.join([radios('How did they agree?', 'ag-how', ['By email', 'By phone', 'In person', 'Another way'], 0, phone), F('Note', inp('', phone), phone, opt=True, hint='For example “Email of 13 December”.')])
def d_deadline(phone): return F('Comments by', inp('2026-11-20', phone, typ='date'), phone, req=True, err=('deadline_by', 'Choose a day from tomorrow to a year ahead.'))
def d_ask(phone):
    chip = f'<span style="display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 4px 0 10px; border: 1px solid var(--border); border-radius: 14px; font-size: 13px">Tanvir Ahmed<button type="button" class="ghost" aria-label="Remove Tanvir Ahmed" style="display: inline-flex; width: 24px; height: 24px; align-items: center; justify-content: center; border: 0; background: transparent; color: var(--muted-fg)">{svg(I["x"], 12)}</button></span>'
    items = '<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px"><legend style="margin-bottom: 8px; font-size: 14px; font-weight: 500">On which items?</legend>' + ''.join(check(f'Item {n} — {t}', n == '3', phone) for n, t in ITEMS11 if n != '2') + '</fieldset>'
    return '\n'.join([f'<div style="display: flex; align-items: flex-end; gap: 8px"><div style="flex: 1">{F("Person", picker("", phone), phone, err=("askOthers_person", "Add at least one person."))}</div>{btn("Add", "noop", phone)}</div>',
                      f'<div role="list" aria-label="People to ask" style="display: flex; flex-wrap: wrap; gap: 6px">{chip}</div>', items])
def d_see_copy(phone): return radios('Whose copy?', 'sc-who', ['Farhana Rahman, Rashed Khan — item 2 left out', 'Shirin Akter — item 4 left out', 'Everyone else — the full minutes'], 0, phone)
def d_suggest(phone):
    return '\n'.join([F('Which part?', sel(['The minutes in general', 'Item 1 — Welcome and apologies', 'Item 3 — Limit renewal: Surma Tea Estates', 'Item 4 — Security cover of Meghna Agro', 'Item 5 — Funding plan for the cold-chain portfolio'], phone, 3), phone),
                      F('Your suggestion', area('', phone, rows=5), phone, req=True, err=('suggest_text', 'Write your suggestion.'))])
def d_propose(phone):
    return '\n'.join([F('Which part?', sel(['The minutes in general', 'Item 3 — Limit renewal: Surma Tea Estates', 'Item 4 — Security cover of Meghna Agro'], phone, 0), phone),
                      F('The correction', area('', phone, rows=5), phone, req=True, err=('propose_text', 'Write the correction.')), F('Why it is needed', area('', phone, rows=2), phone, req=True, err=('propose_why', 'Say why.'))])
def d_step_up(phone): return F('Code', inp('', phone, mono=True, ph='123456'), phone, req=True)
MIN_DIALOGS = {
    'makeAgain': dict(title='Make the whole draft again?', lead='All your edits will be replaced.', body=lambda phone: '', ok='Make it again', danger=True, refuse='Someone has the draft open in the editor. Ask them to close it first, so their changes are kept.', toast='Making the draft… This takes a few seconds.'),
    'fillItem': dict(title='Fill item 4 again from the decision and notes?', lead='Your edits to this item will be replaced.', body=lambda phone: '<span style="font-size: 14px">Item 4 — Security cover of Meghna Agro</span>', ok='Fill item 4 again', toast='Filling item 4 again…'),
    'sendChair': dict(title='Send the draft to the chair?', lead='The chair will be asked to review the draft. If the chair declared an interest, the vice-chair reviews it.', body=lambda phone: '', ok='Send', refuse='Accept or reject the chair’s suggested changes and resolve the comments in the editor first.', toast='The draft is with the chair for review.'),
    'circulate': dict(title='Circulate the minutes for comments?', lead='Each member gets their own copy and is asked for comments by the deadline. Silence counts as no comments.', body=d_circulate, ok='Circulate for comments', req=['by'], refuse='The chair has not agreed the draft yet. Send it to the chair first.', toast='The minutes are circulated for comments.'),
    'recordAgreement': dict(title='Record the chair’s agreement', lead='The draft is with Abdul Kader for review.', body=d_agreement, ok='Record the agreement', toast='The chair’s agreement is recorded.'),
    'takeBack': dict(title='Take the minutes back to the draft?', lead='Members can no longer read or comment on them. Their comments so far are kept. You circulate them again when ready.', body=REASON('takeBack'), ok='Take back to draft', danger=True, req=['reason'], toast='The minutes are back in the draft.'),
    'endPeriod': dict(title='End the comment period now?', lead='The minutes go to the chair for approval. Members who have not answered can no longer comment.', body=REASON('endPeriod'), ok='End the comment period', req=['reason'], toast='The comment period has ended. The minutes are with the chair.'),
    'deadline': dict(title='Change the comment deadline', lead='', body=d_deadline, ok='Save', req=['by'], toast='The deadline is changed.'),
    'askOthers': dict(title='Ask someone else for comments', lead='For example the head of a department on the items they know. Their copy shows the items you name and nothing else.', body=d_ask, ok='Ask for comments', wide=True, req=['person'], refuse='Someone you named could not read any of these items. Choose other items or other people.', toast='They are asked for comments and get their own copy.'),
    'seeCopy': dict(title='See the copy for…', lead='', body=d_see_copy, ok='Show the copy'),
    'noComments': dict(title='Tell the secretary you have no comments on these minutes?', lead='', body=lambda phone: '', ok='No comments', toast='You told the secretary you have no comments. You can still suggest a correction.'),
    'suggest': dict(title='Suggest a correction', lead='The secretary and the chair will see this; other members will not.', body=d_suggest, ok='Send', req=['text'], refuse='Choose an item you can read, or the minutes in general.', toast='Your suggestion is sent. The secretary will reply here.'),
    'propose': dict(title='Propose a correction', lead='Approved minutes are never changed. The chair approves the correction with their authenticator, and the record gains a Corrections page in a new version.', body=d_propose, ok='Send to the chair', wide=True, req=['text', 'why'], toast='The correction is sent to the chair for approval.'),
    'stepUp': dict(title='Confirm it is you', lead='Enter the 6-digit code from your authenticator app to continue.', body=d_step_up, ok='Confirm', refuse='That did not match. Try again.', toast='The minutes are approved and kept as the record.'),
}
MIN_JS = r"""
    const viewer = st.viewer || this.props.viewer || 'member';
    const v = { member: viewer === 'member', secretary: viewer === 'secretary', chair: viewer === 'chair' };
    const sk = this.props.stage || 'circulated'; const s = {}; ['draft', 'chairReview', 'circulated', 'awaitingChair', 'approved'].forEach((k) => { s[k] = k === sk; });
    const readerSees = s.circulated || s.awaitingChair || s.approved;
    const c = { notAvailable: (v.member && !readerSees) || (v.chair && s.draft), secretary: v.secretary && !s.approved, comments: s.circulated || s.awaitingChair,
      review: v.chair && s.chairReview, confirm: v.chair && s.awaitingChair, reader: (v.member && (s.circulated || s.awaitingChair)) || (v.chair && s.circulated) };
    c.readable = !c.notAvailable;
""" + dialogs_js(MIN_DIALOGS) + r"""    al.review = { hasAlert: err === 'refused' && !dlg };
    fe.review_comment = err === 'required' && !dlg;
    const vals = Object.assign(base, { v: v, s: s, c: c, saidNone: !!st.none, notAnswered: !st.none, checked: !!st.checked, checkRec: () => this.setState({ checked: true }),
      adopted: () => this.setState({ toast: 'Adopted.' }), sendBack: () => this.setState({ toast: 'The draft is back with the secretary with your comments.' }),
      agreed: () => this.setState({ toast: 'You agreed the draft. It is now circulated for comments.' }), noop: () => {},
      dg: dg, op: op, sb: sb, al: al, fe: fe, ro: false });
"""
MIN_PROPS = ('"viewer":{"editor":"enum","options":["member","secretary","chair"],"default":"member"},"stage":{"editor":"enum","options":["draft","chairReview","circulated","awaitingChair","approved"],"default":"circulated"},' + dlg_props(MIN_DIALOGS))

# ================================================================ the editor
def doc_mock(phone):
    blk = lambda n, t, body, sug='': (f'<div style="position: relative; margin: 14px 0; padding: 10px 12px; border: 1px dashed #9ca3af; border-radius: 4px"><span style="position: absolute; top: -9px; left: 10px; padding: 0 6px; background: #fff; font-size: 10px; color: #6b7280; font-family: Arial, sans-serif">Item {n} · locked block</span>'
                                       f'<p style="margin: 0 0 6px; font-weight: 700">{n}. {t}</p><p style="margin: 0">{body}{sug}</p></div>')
    ins = '<span style="color: #15803d; text-decoration: underline">, by the end of November</span>'
    return (f'<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; background: #f3f4f6">'
            f'<div aria-hidden="true" style="display: flex; align-items: center; gap: 14px; height: 40px; padding: 0 12px; border-bottom: 1px solid #d1d5db; background: #fff; color: #374151; font-family: Arial, sans-serif; font-size: 12px"><b>File</b><span>Home</span><span>Insert</span><span>Layout</span><span>Review</span><span style="margin-left: auto; color: #6b7280">Document editor</span></div>'
            f'<div style="flex: 1; overflow: auto; padding: {"12px" if phone else "24px"}"><div style="max-width: 680px; margin: 0 auto; padding: {"20px 16px" if phone else "48px 56px"}; background: #fff; color: #111827; box-shadow: 0 1px 4px rgba(0,0,0,0.15); font-family: Georgia, serif; font-size: 13px; line-height: 1.55">'
            '<p style="margin: 0; text-align: center; font-weight: 700; letter-spacing: 0.05em">DRAFT</p><p style="margin: 6px 0 0; text-align: center; font-weight: 700">Minutes of the meeting of the Management Credit Committee (MCC 11/2026)</p>'
            '<p style="margin: 4px 0 14px; text-align: center">Thursday 5 November 2026, 09:00–11:00, Board room, 7th floor, Head Office</p>'
            '<p style="margin: 0"><b>Present:</b> Abdul Kader (Chair), Shirin Akter (Vice-chair), Farhana Rahman, Rafiq Chowdhury, Mahmud Karim. <b>In attendance:</b> Nasrin Akter (Secretary), Tasnim Ahmed, Rashed Khan.</p>'
            + blk('3', 'Limit renewal: Surma Tea Estates', 'The committee sanctioned the renewal (resolution MCC/2026/030) on the conditions in the annex.')
            + blk('4', 'Security cover of Meghna Agro', 'The Head of Credit reported that the cover had fallen to 104%. The committee asked for a revaluation of the warehouse', ins + '.')
            + '</div></div></div>')
def editor_page(phone):
    back = f'<span>{btn("← Back to the minutes", None, phone, href="Minutes" + PH_SUFFIX(phone) + ".dc.html")}</span>'
    h1 = lambda t: f'<h1 style="margin: 0; font-size: {"17px" if phone else "18px"}; font-weight: 600">{t}</h1>'
    head = (f'<div style="display: flex; {"flex-direction: column; gap: 8px" if phone else "align-items: center; gap: 16px"}">{back}<div style="display: flex; flex-direction: column; gap: 2px">'
            + sec('v.secretary', h1('Editing the draft minutes of MCC 11/2026')) + sec('v.chair', h1('Suggesting changes to the draft minutes of MCC 11/2026') + muted('Your changes show as suggestions the secretary accepts or rejects.', 13)) + '</div></div>')
    saving = sec('e.saving', status('Saving your changes as a new version…', 'muted'))
    refused = sec('e.refused', f'<div role="alert" style="padding: 10px 12px; border-radius: 8px; border: 1px solid var(--danger-border, var(--border)); background: var(--danger-bg, var(--subtle)); color: var(--danger-fg); font-size: 14px">Your changes could not be saved: the minutes can no longer be changed at this stage.</div>')
    return f'<div style="display: flex; flex-direction: column; gap: 12px; height: {"calc(844px - 100px)" if phone else "calc(1000px - 110px)"}">{head}{saving}{refused}{doc_mock(phone)}</div>'
ED_JS = r"""
    const viewer = st.viewer || this.props.viewer || 'secretary';
    const v = { secretary: viewer === 'secretary', chair: viewer === 'chair' };
    const ek = this.props.state || 'ready'; const e = { ready: ek === 'ready', saving: ek === 'saving', refused: ek === 'refused' };
    const vals = Object.assign(base, { v: v, e: e, ro: false });
"""
ED_PROPS = '"viewer":{"editor":"enum","options":["secretary","chair"],"default":"secretary"},"state":{"editor":"enum","options":["ready","saving","refused"],"default":"ready"},'

for phone in (False, True):
    sfx = PH_SUFFIX(phone)
    page(f'Minutes{sfx}.dc.html', f'Minutes — {MNAME}', 'Committees', f'Committees{sfx}.dc.html', phone, minutes_page(phone), all_dialogs(MIN_DIALOGS, phone), MIN_PROPS, MIN_JS, 1200)
    page(f'MinutesEdit{sfx}.dc.html', 'Editing the draft minutes of MCC 11/2026', 'Committees', f'Committees{sfx}.dc.html', phone, editor_page(phone), '', ED_PROPS, ED_JS, 1000)

c = proj / 'canvas.json'; d = json.loads(c.read_text())
y = canvas_rows(d, 'committees', [('Minutes', 'Minutes: MCC 11/2026', 1200, 'mtMinutesTitle'), ('MinutesEdit', 'The minutes editor', 1000, 'mtEditorTitle')], 12280)
c.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('ok', y)
