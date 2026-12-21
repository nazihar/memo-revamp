"""Voting (Phase 5 E05): the boards B1–B7 of docs/plan/phase-5-board-governance/epic-05-voting-approvals/design.md §9.

On the Committees canvas page, in a Voting group under the document viewer; desktop and phone, light and dark (the `theme`
tweak every board has). They show only what the API built in E05 T1–T7 offers (design.md's "as built" sections and
log/T03.md–T07.md): the states, the refusal codes and the fields of VoteResponse, MyVoteLine and VotingPolicy.

  VotingPolicy   B1      the committee type's Voting tab (administrator's shell; Management committee, draft v5)
  VotePanel      B2      the secretary's vote panel on item 5 of MCC 12/2026 (the meeting's Decisions tab)
  VoteMember     B3      a member voting in the meeting (item 5's card on the meeting page)
  VotesWaiting   B4      "Votes waiting for you" (Meetings; the same card on Home)
  Circulation    B4, B5  a circulation, MCC C3/2026, for a member and for the secretary
  VoteDecision   B6      the result in the decision (the locked block, the correction, the register and the minutes)
  StayNoVote     B7      "stays but does not vote": the declare sheet, my declaration, the chair's ruling, the secretary's sheets

The sample is the boards' own: MCC 12/2026 (tools/mt_data.py). On item 5 four may vote (Abdul Kader, Shirin Akter,
Farhana Rahman, and Karim Reza for Rafiq Chowdhury); the chair ruled that Mahmud Karim stays for the discussion without a
vote (board B7). Copy reuses web/src/i18n/messages/en.json where it has the words (declarations.*, decisions.*, stepUp.*,
forumTypes.changes.voting*, notificationKinds.vote*); the rest is new and each board says so. Run from docs/design/web-ui;
rewrites only its own boards and its canvas entries; safe to rerun.
"""
import json
from cm_kit import *
from mt_data import *

P = PH_SUFFIX
I.update({
    'vote': '<path d="m9 12 2 2 4-4"></path><path d="M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5V7Z"></path><path d="M22 19H2"></path>',
    'gavel': '<path d="m14.5 12.5-8 8a2.119 2.119 0 1 1-3-3l8-8"></path><path d="m16 16 6-6"></path><path d="m8 8 6-6"></path><path d="m9 7 8 8"></path><path d="m21 11-8-8"></path>',
    'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>',
    'bell': '<path d="M10.268 21a2 2 0 0 0 3.464 0"></path><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"></path>',
})

# ================================================================ small pieces in the kit's sizes (14px text, 32px buttons, 44px on phones)
def h1_(t, phone): return f'<h1 style="margin: 0; font-size: {"18px" if phone else "20px"}; line-height: 28px; font-weight: 600; letter-spacing: -0.01em">{t}</h1>'
def h2(t, extra=''): return f'<h2 style="margin: 0; font-size: 16px; line-height: 24px; font-weight: 600{extra}">{t}</h2>'
def h3(t, extra=''): return f'<h3 style="margin: 0; font-size: 14px; line-height: 20px; font-weight: 600{extra}">{t}</h3>'
TONES2 = dict(TONES, info='border: 1px solid var(--info-border); background: var(--info-bg); color: var(--info-fg)')
def pill(text, tone='neutral', icon=None):
    return f'<span style="{CHIP}gap: 4px; flex-shrink: 0; {TONES2[tone]}">' + (svg(I[icon], 12) if icon else '') + f'{text}</span>'
LOOK = {'muted': ('border: 1px solid var(--border); background: var(--subtle)', 'var(--text-2)'),
        'info': ('border: 1px solid var(--info-border); background: var(--info-bg)', 'var(--info-fg)'),
        'ok': ('border: 1px solid var(--ok-border); background: var(--ok-bg)', 'var(--ok-fg)'),
        'warn': ('border: 1px solid var(--warn-border); background: var(--warn-bg)', 'var(--warn-fg)'),
        'danger': ('border: 1px solid var(--danger-border); background: var(--danger-bg)', 'var(--danger-fg)')}
def callout(html, tone='muted', icon='info', role='note'):
    bx, ic = LOOK[tone]
    return (f'<div role="{role}" style="display: flex; gap: 10px; padding: 10px 12px; border-radius: 8px; {bx}; font-size: 14px; line-height: 20px; color: var(--fg)">'
            f'<span aria-hidden="true" style="display: flex; flex-shrink: 0; margin-top: 2px; color: {ic}">{svg(I[icon], 16)}</span>'
            f'<div style="display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1">{html}</div></div>')
def tone_box(tone_hole, icon_html, html):
    """A result box whose tone comes from the script ({{x.box}} holds the border and background)."""
    return f'<div role="status" style="display: flex; gap: 10px; padding: 12px 14px; border-radius: 8px; {h(tone_hole)}; font-size: 14px; line-height: 20px; color: var(--fg)">{icon_html}<div style="display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1">{html}</div></div>'
def t(text, size=14, color='var(--fg)', weight=400): return f'<span style="font-size: {size}px; line-height: {size + 6}px; color: {color}; font-weight: {weight}">{text}</span>'
def strong(text, size=14): return f'<strong style="font-size: {size}px; line-height: {size + 6}px; font-weight: 600">{text}</strong>'
def frow(*parts, gap=8, between=False, wrap=True, align='center'):
    return f'<div style="display: flex; {"flex-wrap: wrap; " if wrap else ""}align-items: {align}; {"justify-content: space-between; " if between else ""}gap: {gap}px">' + ''.join(parts) + '</div>'
def fcol(*parts, gap=8, extra=''): return f'<div style="display: flex; flex-direction: column; gap: {gap}px; min-width: 0{extra}">' + ''.join(parts) + '</div>'
def scard(title, body, phone, right='', label='', pad=True):
    """A card with a header strip, as the agenda's sections and the declarations' items."""
    return (f'<section aria-label="{label or title}" style="{CARD}; min-width: 0"><div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; padding: 10px 16px; border-bottom: 1px solid var(--border); background: var(--subtle); border-radius: 10px 10px 0 0">'
            f'{h3(title)}{right}</div>' + (f'<div style="padding: {"14px" if phone else "16px"}; display: flex; flex-direction: column; gap: 12px">{body}</div>' if pad else body) + '</section>')
def panel(body, phone, gap=12, extra=''):
    return f'<section style="{CARD}; padding: {"14px" if phone else "16px 18px"}; display: flex; flex-direction: column; gap: {gap}px; min-width: 0{extra}">{body}</section>'
def asked(label, inner):
    return (f'<div style="display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; border-inline-start: 3px solid var(--info-border); background: var(--subtle); border-radius: 0 6px 6px 0">'
            f'<span style="font-size: 12px; font-weight: 500; color: var(--muted-fg)">{label}</span>{inner}</div>')
def bar(n, of, label, hole=None):
    w = h(hole) if hole else f'{100 * n / of:.1f}%'
    now = h(hole + 'N') if hole else n
    return (f'<div role="progressbar" aria-label="{label}" aria-valuemin="0" aria-valuemax="{of}" aria-valuenow="{now}" style="height: 6px; border-radius: 3px; background: var(--muted); overflow: hidden">'
            f'<div style="width: {w}; height: 100%; background: var(--ok-fg); border-radius: 3px"></div></div>')
def quiet_danger(label, click, phone, aria=''):
    a = f' aria-label="{aria}"' if aria else ''
    return (f'<button type="button" class="ghost" onClick="{h(click)}"{a} style="display: inline-flex; align-items: center; justify-content: center; height: {"44px" if phone else "28px"}; padding: 0 8px; border: 0; border-radius: 6px; '
            f'background: transparent; color: var(--danger-fg); font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; flex-shrink: 0">{label}</button>')
def details(summary, body, open_=False):
    return (f'<details{" open" if open_ else ""} style="border-top: 1px solid var(--hover); padding-top: 10px"><summary style="font-size: 14px; font-weight: 500; cursor: pointer">{summary}</summary>'
            f'<div style="display: flex; flex-direction: column; gap: 10px; margin-top: 10px">{body}</div></details>')
def new_line(board, epic='E05'): return muted(f'New, not in the app yet (Phase 5 {epic}, board {board}). Words the app already has are kept.', 12)
def ok_line(text, icon='check', tone='ok'):
    return f'<span style="display: flex; align-items: flex-start; gap: 8px">{svg(I[icon], 16, f" style=\"flex-shrink: 0; margin-top: 2px; color: var(--{tone}-fg)\"")}<span>{text}</span></span>'
def static_tabs(labels, current, phone, label='Parts of the meeting page'):
    if phone:
        items = ''.join(f'<button type="button" role="tab" aria-selected="{"true" if l == current else "false"}" style="flex-shrink: 0; display: inline-flex; align-items: center; height: 36px; padding: 0 14px; border-radius: 18px; font-size: 13px; font-weight: 500; white-space: nowrap; '
                        + ('border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)' if l == current else 'border: 1px solid var(--border); background: var(--bg); color: var(--text-2)') + f'">{l}</button>' for l in labels)
        return f'<div role="tablist" aria-label="{label}" style="display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 0 -16px; padding: 0 16px">{items}</div>'
    items = ''.join(f'<button type="button" role="tab" aria-selected="{"true" if l == current else "false"}" style="display: inline-flex; align-items: center; height: 40px; padding: 0 2px; margin-bottom: -1px; border: 0; border-bottom: 2px solid {"var(--fg)" if l == current else "transparent"}; '
                    f'background: transparent; font-size: 14px; font-weight: 500; white-space: nowrap; cursor: pointer; color: {"var(--fg)" if l == current else "var(--muted-fg)"}">{l}</button>' for l in labels)
    return f'<div role="tablist" aria-label="{label}" style="display: flex; gap: 20px; border-bottom: 1px solid var(--border)">{items}</div>'
def otp(phone, key):
    s = f'width: {"44px" if phone else "40px"}; height: {"48px" if phone else "44px"}; box-sizing: border-box; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: 18px; text-align: center'
    grp = lambda a: '<span style="display: inline-flex; gap: 6px">' + ''.join(f'<input type="text" inputmode="numeric" maxlength="1" aria-label="Digit {i}" style="{s}">' for i in a) + '</span>'
    ctl = f'<div role="group" aria-label="Code" style="display: flex; align-items: center; gap: 10px">{grp((1, 2, 3))}<span aria-hidden="true" style="color: var(--muted-fg)">–</span>{grp((4, 5, 6))}</div>'
    return F('Code', ctl, phone, err=(f'{key}_code', 'That did not match. Try again.'))
STEP_UP = dict(title='Confirm it is you', lead='Enter the 6-digit code from your authenticator app to continue.', body=lambda phone: otp(phone, 'stepUp'), ok='Confirm',
               req=['code'], refuse='Too many attempts. Wait a minute and try again.', toast='Done.')
def meeting_header(phone, badge_html, extra_actions=''):
    sub = (f'<p style="margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: {"13px" if phone else "15px"}; color: var(--text-2)"><span>Management Credit Committee</span><span aria-hidden="true">·</span>'
           f'<span>Wed, 18 Nov 2026, 09:00–10:30 Dhaka time</span><span aria-hidden="true">·</span><span>{PLACE}</span></p>')
    return title_block('MCC 12/2026', sub, phone, extra_actions, badge_html, back=('Back to Management Credit Committee', 'Committee' + P(phone) + '.dc.html'))
REASON_F = lambda key, hint: lambda phone: F('Reason', area('', phone, rows=2), phone, req=True, hint=hint, err=(f'{key}_reason', 'Give a reason.'))

# ================================================================ the sample vote (item 5 of MCC 12/2026)
IT5 = ITEMS[4]
MOTION = 'The working capital line of BDT 250,000,000 is renewed for 12 months, on these conditions:'
CONDS = ['The security cover is restored to 120% before the first drawdown.', 'Quarterly stock reports to the Credit Risk unit.']
RULE_MEETING = 'Carried when more than half of the votes cast are For; abstentions are not counted. On a tie, the chair gives a casting vote.'
OUTCOMES = ['Sanctioned', 'Sanctioned with conditions', 'Declined', 'Deferred', 'Sent back', 'Noted']
def motion_inner(if_not_hole='mo.ifNot'):
    conds = '<ol style="margin: 0; padding-inline-start: 20px; font-size: 14px; line-height: 21px">' + ''.join(f'<li>{c}</li>' for c in CONDS) + '</ol>'
    return (t(MOTION) + conds + t('Valid until 17 November 2027.', 13, 'var(--text-2)')
            + f'<span style="display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; color: var(--text-2)"><span>If carried: <strong style="font-weight: 600; color: var(--fg)">Sanctioned with conditions</strong></span><span>If not carried: <strong style="font-weight: 600; color: var(--fg)">{h(if_not_hole)}</strong></span></span>')
# who may vote now (progress.voters / progress.excluded); the reasons in words
WHY = {'RECUSED': 'declared an interest', 'NOT_VOTING': 'stays for the discussion, does not vote', 'STEPPED_OUT': 'stepped out', 'NOT_PRESENT': 'not present',
       'NON_VOTING_SEAT': 'their seat does not vote', 'NO_SEAT': 'no seat on the committee', 'SEAT_TAKEN': 'their member is present'}
RESULT_JS = r"""
    // results of the sample vote: 4 may vote; 'casting' is a 2–2 tie the chair decided
    const RES = {
      carried: { box: 'border: 1px solid var(--ok-border); background: var(--ok-bg)', head: 'Carried: 2 for, 1 against, 1 abstained.', basis: '2 of the 3 votes cast were needed; abstentions are not counted.', decision: 'Sanctioned with conditions', decided: true,
        names: ['For: Abdul Kader, Karim Reza (for Rafiq Chowdhury)', 'Against: Shirin Akter', 'Abstained: Farhana Rahman'] },
      declined: { box: 'border: 1px solid var(--danger-border); background: var(--danger-bg)', head: 'Not carried: 1 for, 2 against, 1 abstained.', basis: '2 of the 3 votes cast were needed.', decision: 'Declined', decided: true,
        names: ['For: Karim Reza (for Rafiq Chowdhury)', 'Against: Abdul Kader, Shirin Akter', 'Abstained: Farhana Rahman'] },
      noDecision: { box: 'border: 1px solid var(--warn-border); background: var(--warn-bg)', head: 'Not carried: 1 for, 2 against, 1 abstained.', basis: '2 of the 3 votes cast were needed.', decision: '', decided: false,
        names: ['For: Karim Reza (for Rafiq Chowdhury)', 'Against: Abdul Kader, Shirin Akter', 'Abstained: Farhana Rahman'] },
      casting: { box: 'border: 1px solid var(--ok-border); background: var(--ok-bg)', head: 'Carried on the chair’s casting vote: 2 for, 2 against.', basis: 'The votes being equal, the chair gave a casting vote for the motion.', decision: 'Sanctioned with conditions', decided: true,
        names: ['For: Abdul Kader, Karim Reza (for Rafiq Chowdhury)', 'Against: Shirin Akter, Farhana Rahman'] }
    };
"""

# ================================================================ B2: the secretary's vote panel (Decisions tab, meeting in progress)
VOTED = [('Karim Reza', 'for Rafiq Chowdhury', '09:49'), ('Shirin Akter', '', '09:49'), ('Abdul Kader', '', '09:50')]
def people_list(title, rows, empty=''):
    li = ''.join(f'<li style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 6px 0; border-top: 1px solid var(--hover); font-size: 14px">'
                 f'<span>{n}' + (f' <span style="color: var(--muted-fg)">{s}</span>' if s else '') + '</span>' + (f'<span style="font-size: 12px; color: var(--muted-fg); font-variant-numeric: tabular-nums">{w}</span>' if w else '') + '</li>' for n, s, w in rows)
    return fcol(f'<span style="font-size: 13px; font-weight: 600; color: var(--text-2)">{title}</span>', f'<ul style="list-style: none; margin: 0; padding: 0">{li}</ul>' if rows else muted(empty, 13), gap=4)
def vote_who(phone):
    return fcol(t(f'<strong style="font-weight: 600">{h("who.count")}</strong> {h("who.names")}'), t(f'Not voting: {h("who.out")}', 13, 'var(--text-2)'), gap=2)
def b2_panel(phone):
    head = lambda st_pill: frow(h3('Vote on item 5'), st_pill, sec('secret', pill('Secret ballot', 'neutral', 'lock')), gap=8)
    btns = lambda *b: f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">' + ''.join(b) + '</div>'
    rule = muted(RULE_MEETING, 13)
    none = (head('') + t('No vote on this item yet. Prepare the motion; members vote in memo when you open it, in the room or on their phones.')
            + btns(btn('Prepare a vote', 'op.prepare', phone, 'primary', 'vote')))
    few = sec('c.fewWarn', callout(t('Only 2 people may vote. On a secret ballot the result can show how each of them voted.') + t('Open it anyway, or make it an open ballot.', 13, 'var(--text-2)'), 'warn', 'tri'))
    notq = sec('q.lost', callout(t('Item 5 is not quorate: 2 of 5 voting members present, 3 needed.') + t('The committee’s rules allow a vote without a quorum: closing it asks for the reason, and the decision is to be ratified at a later quorate meeting.', 13, 'var(--text-2)'), 'warn', 'tri'))
    prepared = (head(pill('Prepared', 'neutral')) + asked('The motion', motion_inner()) + rule + vote_who(phone) + few + notq
                + btns(btn('Open the vote', 'openVote', phone, 'primary'), btn('Edit the motion', 'op.prepare', phone), quiet_danger('Cancel the vote', 'op.cancel', phone)))
    voted_rows = (f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "1fr 1fr"}; gap: 12px 24px">'
                  + people_list('Voted (3)', VOTED) + people_list('Waiting (1)', [('Farhana Rahman', '', '')]) + '</div>')
    out = people_list('Not voting (1)', [('Mahmud Karim', '— ' + WHY['NOT_VOTING'], '')])
    progress = fcol(frow(strong('3 of 4 have voted'), muted('Open since 09:48', 13), between=True), bar(3, 4, 'Voted'), gap=6)
    opened_warn = (sec('c.fewWarn', callout(t('Opened with only 2 people able to vote. On a secret ballot the result can show how each of them voted.'), 'warn', 'tri'))
                   + sec('q.lost', callout(t('Opened without a quorum (2 of 5 present, 3 needed). Closing it asks for the reason; the decision is to be ratified at a later quorate meeting.'), 'warn', 'tri')))
    open_ = (head(pill('Open', 'warn', 'clock')) + details('The motion', asked('The motion', motion_inner()) + rule) + progress + voted_rows + out
             + muted('You see who has voted, never how. The panel updates by itself.', 13) + opened_warn
             + sec('secret', muted('Secret ballot: only the counts are kept, and nobody can record a vote for someone else.', 13))
             + btns(btn('Close the vote', 'op.close', phone, 'primary'), sec('c.onBehalf', btn('Record a vote for someone', 'op.onBehalf', phone, 'outline', 'userplus')), quiet_danger('Cancel the vote', 'op.cancel', phone)))
    tied = (head(pill('Waiting for the chair', 'warn', 'clock'))
            + callout(strong('The votes are equal: 2 for, 2 against, 0 abstained.') + t('Abdul Kader, the chair, gives a casting vote, For or Against. The result is recorded when they have.', 13, 'var(--text-2)'), 'warn', 'users')
            + btns(quiet_danger('Cancel the vote', 'op.cancel', phone)))
    res_icon = f'<span aria-hidden="true" style="display: flex; flex-shrink: 0; margin-top: 2px">{svg(I["gavel"], 16)}</span>'
    names = sec('openBallot', f'<ul style="margin: 0; padding-inline-start: 18px; font-size: 14px; line-height: 21px"><sc-for list="{h("res.names")}" as="nm" hint-placeholder-count="3"><li>{h("nm")}</li></sc-for></ul>') + sec('secret', t('Secret ballot: counts only. Nobody is named.', 13, 'var(--text-2)'))
    result = tone_box('res.box', res_icon, strong(h('res.head')) + t(h('res.basis'), 13, 'var(--text-2)') + names)
    decided = sec('res.decided', callout(t(f'Recorded as the decision: <strong style="font-weight: 600">{h("res.decision")}</strong>. Its resolution number is given when the meeting ends.')
                                         + f'<a href="VoteDecision{P(phone)}.dc.html" style="font-size: 13px; color: var(--fg)">See the decision</a>', 'muted', 'gavel'))
    undecided = sec('res.undecided', callout(t('No decision is recorded. The item stays open: prepare another motion, or record the decision by hand.'), 'warn', 'info')
                    + btns(btn('Prepare another vote', 'op.prepare', phone)))
    closed = head(pill('Closed', 'neutral')) + result + decided + undecided
    cancelled = (head(pill('Cancelled', 'danger', 'x'))
                 + sec('cx.officer', callout(t('Cancelled at 09:51: “The conditions in the motion were wrong.”') + t('Any votes cast count for nothing.', 13, 'var(--text-2)'), 'muted', 'x'))
                 + sec('cx.declared', callout(t('Cancelled at 09:51: Karim Reza declared an interest after voting.') + t('Any votes cast count for nothing. Open the vote again: the people who may vote now are counted afresh.', 13, 'var(--text-2)'), 'warn', 'tri'))
                 + btns(btn('Prepare another vote', 'op.prepare', phone, 'primary')))
    inner = sec('S.none', none) + sec('S.prepared', prepared) + sec('S.open', open_) + sec('S.tied', tied) + sec('S.closed', closed) + sec('S.cancelled', cancelled)
    return f'<section aria-label="Vote on item 5" style="display: flex; flex-direction: column; gap: 12px; padding: {"12px" if phone else "14px 16px"}; border: 1px solid var(--border); border-radius: 10px; background: var(--bg)">{inner}</section>'
DEC_NAV = [('1', 'Welcome and apologies', 'Noted'), ('2', 'Declarations of interest', 'Noted'), ('3', 'Minutes of the last meeting', 'Noted'), ('4', 'Matters arising and actions', 'Noted'),
           ('5', 'Credit line renewal for Meghna Agro', None), ('6', 'Restructuring: Jamuna Steel Mills', 'Not decided yet'), ('9', 'Any other business', 'Not decided yet')]
def item_nav(phone, line_hole='navLine'):
    if phone:
        return F('Item', sel([f'{n} {ti}' for n, ti, _ in DEC_NAV], phone, 4), phone)
    li = ''
    for n, ti, out in DEC_NAV:
        cur = n == '5'
        icon = svg(I['check'], 16, ' style="flex-shrink: 0; margin-top: 2px; color: var(--ok-fg)"') if out == 'Noted' else svg(I['dot'], 16, ' style="flex-shrink: 0; margin-top: 2px; color: var(--muted-fg)"')
        li += (f'<li><button type="button" aria-current="{"true" if cur else "false"}" style="display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 8px 10px; border: 1px solid {"var(--primary)" if cur else "var(--border)"}; border-radius: 8px; background: var(--bg); color: var(--fg); text-align: left; cursor: pointer">{icon}'
               f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 14px; font-weight: 500">Item {n} — {ti}</span><span style="font-size: 12px; color: var(--muted-fg)">{h(line_hole) if cur else out}</span></span></button></li>')
    return f'<nav aria-label="Agenda" style="width: 250px; flex-shrink: 0"><ul style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px">{li}</ul></nav>'
def b2_page(phone):
    head = meeting_header(phone, pill('In progress', 'warn'))
    quorum = sec('q.met', callout(strong('Quorate — meeting: 5 of 5 present, 3 needed.'), 'ok', 'check')) + sec('q.lost', callout(strong('The meeting is not quorate since 09:40: 2 of 5 present, 3 needed.') + t('No decision can be recorded until quorum is restored.', 13), 'danger', 'x'))
    tabs = static_tabs(['Agenda', 'Attendance', 'Decisions', 'Invitations and replies', 'Declarations'], 'Decisions', phone)
    qline = (sec('q.met', t(ok_line('Quorate for item 5: 4 of 5 voting members present, 3 needed (Mahmud Karim declared an interest).'), 14))
             + sec('q.lost', t(ok_line('Item 5 is not quorate: 2 of 5 voting members present, 3 needed.', 'x', 'danger'), 14)))
    byhand = sec('S.none', details('Record the decision without a vote', muted('The decision form, as today: the outcome, the resolution as minuted, conditions, an optional count of hands, dissent and abstentions. While a vote is prepared or open the form is refused (“This item has a vote open”), so it is offered only when there is none.', 13)))
    notes = fcol(f'<label style="font-size: 14px; font-weight: 500">Notes for the minutes (only secretaries see these)</label>', area('Imran Hossain presented the renewal. The chair asked for the revaluation dates.', phone, rows=2), muted('Saved as you type. They fill “key points discussed” when the draft minutes are made.', 12), gap=6)
    item = panel(frow(h2('Item 5 — Credit line renewal for Meghna Agro'), pill('For decision', 'info'), between=True) + asked('The committee is asked', t(IT5[7])) + qline + b2_panel(phone) + byhand
                 + f'<div style="padding-top: 10px; border-top: 1px solid var(--hover)">{notes}</div>', phone)
    body = f'<div style="display: flex; {"flex-direction: column" if phone else "align-items: flex-start"}; gap: 16px">{item_nav(phone)}<div style="flex: 1; min-width: 0">{item}</div></div>'
    return fcol(head, new_line('B2'), quorum, tabs, frow(h2('Decisions', '; font-size: 18px'), muted('Now: Item 5 — Credit line renewal for Meghna Agro', 14), between=True), body, gap=16)
def d_prepare(phone):
    cond = lambda n, v: f'<div style="display: flex; align-items: center; gap: 8px"><span style="width: 18px; font-size: 14px; color: var(--muted-fg)">{n}.</span>{inp(v, phone)}<button type="button" class="ghost" aria-label="Remove condition {n}" style="flex-shrink: 0; width: 32px; height: 32px; border: 0; border-radius: 6px; background: transparent; color: var(--muted-fg)">{svg(I["x"], 14)}</button></div>'
    conds = fcol('<span style="font-size: 14px; font-weight: 500">Conditions <span style="font-weight: 400; color: var(--muted-fg)">(optional)</span></span>', cond(1, CONDS[0]), cond(2, CONDS[1]), f'<div>{btn("Add a condition", "noop", phone, "ghost", "plus")}</div>')
    who = callout(strong('4 may vote now: Abdul Kader, Shirin Akter, Farhana Rahman, Karim Reza (for Rafiq Chowdhury).') + t('Not voting: Mahmud Karim (stays for the discussion, does not vote).', 13, 'var(--text-2)')
                  + t('This is counted again when you open the vote, and again at each vote cast.', 12, 'var(--muted-fg)'), 'muted', 'users')
    return '\n'.join([muted('Members see the motion when you open the vote. Until then you can change it.', 13),
                      F('The motion (as it will be minuted)', area(MOTION, phone, rows=3), phone, req=True, hint='At most 4,000 characters.', err=('prepare_motion', 'Write the motion.')),
                      conds, F('Valid until', inp('2027-11-17', phone, typ='date'), phone, opt=True),
                      F('If carried', sel(OUTCOMES, phone, 1), phone, req=True, hint='The outcomes of the committee’s type.'),
                      radios('If not carried', 'pv-not', ['Declined', 'No decision: the item stays open for another motion'], 0, phone),
                      check('Secret ballot', False, phone, 'Only the counts are shown, during and after the vote, and nobody can record a vote for someone else. The committee’s type allows it.'),
                      muted(RULE_MEETING + ' (From the committee’s type.)', 12), who])
def d_close(phone):
    q_ok = t(ok_line('Quorate for item 5: 4 of 5 voting members present, 3 needed (Mahmud Karim declared an interest).'))
    q_lost = (t(ok_line('Item 5 is not quorate: 2 of 5 voting members present, 3 needed.', 'x', 'danger'))
              + muted('The committee’s rules allow a decision without a quorum only with a reason, and it must be ratified at a later quorate meeting.', 13)
              + F('Reason', area('', phone, rows=3), phone, req=True, hint='For example “Urgent: the facility expires on 15 December”. At most 500 characters.', err=('close_reason', 'Give the reason for recording this decision without a quorum.')))
    return sec('q.met', q_ok) + sec('q.lost', fcol(q_lost, gap=10)) + sec('secret', muted('The sealed ballots are opened and counted now, then destroyed. Only the counts are kept.', 13))
def d_on_behalf(phone):
    return '\n'.join([F('Member', sel(['Farhana Rahman'], phone), phone, req=True, hint='Only people who may vote now and have not voted. Never yourself.'),
                      radios('Their vote', 'ob-ch', ['For', 'Against', 'Abstain'], 0, phone),
                      radios('How they gave it', 'ob-how', ['By show of hands', 'On paper', 'By phone', 'By email'], 0, phone),
                      F('Note', area('', phone, rows=2), phone, opt=True, hint='For example “raised her hand; seen by the chair”. At most 500 characters.'),
                      muted('You will be asked for the code from your authenticator app. Their vote is final once recorded.', 13)])
B2_DIALOGS = {
    'prepare': dict(title='Prepare a vote — item 5', lead='', body=d_prepare, ok='Prepare the vote', wide=True, req=['motion'], refuse='This item already has a vote. Cancel it before preparing another.', toast='The vote is prepared. Open it when the committee is ready.'),
    'close': dict(title='Close the vote on item 5?', lead='1 has not voted: Farhana Rahman. Once closed, nobody else can vote.', body=d_close, ok='Close the vote', req=['reason'], refuse='This cannot be done now: the vote has moved on. The panel shows its latest state.', toast='The vote is closed. The result is recorded.'),
    'onBehalf': dict(title='Record a vote for someone — item 5', lead='For a vote given by show of hands, on paper, by phone or by email. They are told at once that you recorded it.', body=d_on_behalf, ok='Record the vote', wide=True, refuse='Farhana Rahman has already voted.', toast=''),
    'cancel': dict(title='Cancel the vote on item 5?', lead='Any votes cast count for nothing. You can prepare another vote on the item.', body=REASON_F('cancel', 'For example “The conditions in the motion were wrong”. At most 500 characters.'), ok='Cancel the vote', cancel='Keep the vote', danger=True, req=['reason'], toast='The vote is cancelled.'),
    'stepUp': STEP_UP,
}
B2_JS = RESULT_JS + r"""
    const sk = st.state || this.props.state || 'open'; const S = {}; ['none', 'prepared', 'open', 'tied', 'closed', 'cancelled'].forEach((k) => { S[k] = k === sk; });
    const secret = !!this.props.secret, few = !!this.props.fewVoters;
    const qk = this.props.quorum || 'met'; const q = { met: qk === 'met', lost: qk === 'lost' };
    const ok_ = this.props.outcome || 'carried'; const r = RES[ok_] || RES.carried;
    const ck = this.props.cancelKind || 'officer'; const cx = { officer: ck === 'officer', declared: ck === 'declared' };
    const c = { onBehalf: !secret, fewWarn: secret && few };
    const who = few && secret ? { count: '2 may vote now:', names: 'Abdul Kader, Farhana Rahman.', out: 'Mahmud Karim (stays for the discussion, does not vote), Shirin Akter (stepped out), Rafiq Chowdhury (not present).' }
      : { count: '4 may vote now:', names: 'Abdul Kader, Shirin Akter, Farhana Rahman, Karim Reza (for Rafiq Chowdhury).', out: 'Mahmud Karim (stays for the discussion, does not vote).' };
    const NAV = { none: 'Not decided yet', prepared: 'Vote prepared', open: 'Vote open: 3 of 4 have voted', tied: 'Tied: waiting for the chair', closed: r.decided ? r.decision + ' (by vote)' : 'Not carried: no decision', cancelled: 'Vote cancelled' };
""" + dialogs_js(B2_DIALOGS) + r"""    // the close refusal says why, by the case: a seal that does not open, no override allowed, or the vote moved on
    if (secret) al.close.alert = 'The secret ballots could not be counted: a sealed ballot did not open. Nothing was counted, the vote is still open, and the security team has been alerted. Cancel this vote and take it again.';
    else if (q.lost) al.close.alert = 'Item 5 is not quorate, and the committee’s rules do not allow a decision without a quorum. Wait for quorum, or cancel the vote.';
    al.prepare.alert = 'This item already has a vote. Cancel it before preparing another.';
    sb.prepare = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', state: 'prepared', toast: 'The vote is prepared. Open it when the committee is ready.' }); };
    sb.close = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', state: 'closed', toast: 'The vote is closed. The result is recorded.' }); };
    sb.cancel = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', state: 'cancelled', toast: 'The vote is cancelled.' }); };
    sb.onBehalf = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: 'stepUp', err: 'none', after: 'Recorded. Farhana Rahman has been told.' }); };
    sb.stepUp = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', toast: st.after || 'Done.' }); };
    const vals = Object.assign(base, { S: S, q: q, cx: cx, c: c, who: who, secret: secret, openBallot: !secret, navLine: NAV[sk],
      res: { box: r.box, head: r.head, basis: r.basis, names: r.names, decision: r.decision, decided: r.decided, undecided: !r.decided },
      mo: { ifNot: ok_ === 'noDecision' ? 'No decision' : 'Declined' },
      openVote: () => this.setState({ state: 'open', toast: 'The vote is open. Members can vote now.' }),
      dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => this.setState({ menu: '' }), ro: false });
"""
B2_PROPS = ('"state":{"editor":"enum","options":["none","prepared","open","tied","closed","cancelled"],"default":"open"},"secret":{"editor":"boolean","default":false},'
            '"outcome":{"editor":"enum","options":["carried","declined","noDecision","casting"],"default":"carried"},"cancelKind":{"editor":"enum","options":["officer","declared"],"default":"officer"},'
            '"quorum":{"editor":"enum","options":["met","lost"],"default":"met"},"fewVoters":{"editor":"boolean","default":false},' + dlg_props(B2_DIALOGS))

# ================================================================ B3: a member voting in the meeting (item 5's card)
VIEWERS = ['member', 'alternate', 'chair', 'notVoting', 'steppedOut', 'notPresent', 'observer', 'guest', 'seatTaken', 'recused']
def choice_buttons(phone, hole='picks'):
    st_ = (f'display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: {"48px" if phone else "40px"}; min-width: {"0" if phone else "128px"}; padding: 0 18px; box-sizing: border-box; '
           f'border: 1px solid var(--border-strong, var(--border)); border-radius: 8px; background: var(--bg); color: var(--fg); font-size: {"16px" if phone else "15px"}; font-weight: 600; cursor: pointer')
    return (f'<div role="group" aria-label="Your vote" style="display: flex; {"flex-direction: column" if phone else "flex-wrap: wrap"}; gap: 8px">'
            f'<sc-for list="{h(hole)}" as="ch" hint-placeholder-count="3"><button type="button" class="ghost" onClick="{h("ch.pick")}" aria-label="{h("ch.aria")}" style="{st_}">{h("ch.label")}</button></sc-for></div>')
def b3_vote_card(phone):
    count = muted(h('v.count'), 13)
    ask = (frow(strong('How do you vote?'), sec('secret', pill('Secret ballot', 'neutral', 'lock')), gap=8) + choice_buttons(phone)
           + sec('secret', muted('Secret ballot: your choice is sealed until the vote closes and is never kept with your name.', 13)) + count)
    done = (t(ok_line(h('v.doneLine'))) + sec('secretDone', t('Your vote is recorded. It is secret, so we cannot show it again.', 13, 'var(--text-2)')) + count
            + muted('The result shows here when the secretary closes the vote.', 13))
    notyou = callout(strong('You are not voting on this item.') + t(h('v.why'), 13, 'var(--text-2)'), 'muted', 'info') + count
    casting = (callout(strong('The votes are equal: 2 for, 2 against.') + t('As chair, you give a casting vote. It decides the motion and is minuted; it is not added to the counts.', 13, 'var(--text-2)'), 'warn', 'users')
               + f'<div role="group" aria-label="Your casting vote" style="display: flex; {"flex-direction: column" if phone else "flex-wrap: wrap"}; gap: 8px">'
               + btn('For the motion', 'castFor', phone, 'outline').replace('height: 32px', 'height: 40px') + btn('Against the motion', 'castAgainst', phone, 'outline').replace('height: 32px', 'height: 40px') + '</div>')
    tied_wait = callout(strong('The votes are equal: 2 for, 2 against.') + t('Abdul Kader, the chair, gives a casting vote. The result shows here when they have.', 13, 'var(--text-2)'), 'warn', 'users')
    res_icon = f'<span aria-hidden="true" style="display: flex; flex-shrink: 0; margin-top: 2px">{svg(I["gavel"], 16)}</span>'
    names = sec('openBallot', f'<ul style="margin: 0; padding-inline-start: 18px; font-size: 14px; line-height: 21px"><sc-for list="{h("res.names")}" as="nm" hint-placeholder-count="3"><li>{h("nm")}</li></sc-for></ul>') + sec('secret', t('Secret ballot: counts only. Nobody is named.', 13, 'var(--text-2)'))
    closed = tone_box('res.box', res_icon, strong(h('res.head')) + names + sec('res.decided', t(f'Decision: <strong style="font-weight: 600">{h("res.decision")}</strong>. Its resolution number is given when the meeting ends.', 13))
                                                                          + sec('res.undecided', t('No decision was recorded. The committee may vote on another motion.', 13)))
    cancelled = callout(strong('The vote was cancelled; the secretary may open it again.'), 'muted', 'x')
    head = frow(svg(I['vote'], 16, ' style="color: var(--info-fg)"'), h3('Vote on this item'), sec('pl.open', pill('Open', 'warn', 'clock')) + sec('pl.tied', pill('Waiting for the chair', 'warn', 'clock')) + sec('pl.closed', pill('Closed', 'neutral')) + sec('pl.cancelled', pill('Cancelled', 'danger', 'x')), gap=8)
    body = (head + asked('The motion', motion_inner()) + muted(RULE_MEETING, 12)
            + sec('k.ask', ask) + sec('k.done', done) + sec('k.notYou', notyou) + sec('k.casting', casting) + sec('k.tiedWait', tied_wait) + sec('k.closed', closed) + sec('k.cancelled', cancelled))
    return f'<section aria-label="Vote on item 5" style="display: flex; flex-direction: column; gap: 12px; padding: {"12px" if phone else "14px 16px"}; border: 1px solid var(--info-border); border-radius: 10px; background: var(--bg)">{body}</section>'
def b3_item(phone):
    papers = ''.join(f'<li style="display: flex; align-items: center; gap: 10px; padding: 8px 12px{"; border-top: 1px solid var(--hover)" if i else ""}">{svg(I["file"], 16, " style=\"color: var(--text-2); flex-shrink: 0\"")}'
                     f'<a href="DocViewer{P(phone)}.dc.html" style="flex: 1; font-size: 14px; color: var(--fg); text-decoration: underline; text-underline-offset: 4px">{ti}</a><span style="font-size: 12px; color: var(--muted-fg)">{p} pages</span></li>' for i, (ti, p) in enumerate(IT5[8]))
    plist_ = f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: 8px; background: var(--bg)">{papers}</ul>'
    title = f'<h4 style="margin: 0; font-size: 15px; line-height: 22px; font-weight: 600"><span style="display: inline-block; min-width: 20px; color: var(--muted-fg); font-weight: 500">5</span>Credit line renewal for Meghna Agro</h4>'
    facts = frow(pill('For decision', 'info'), pill('Late paper', 'warn'), t('Presenter: Imran Hossain', 13, 'var(--text-2)'), gap=6)
    full = (asked('The committee is asked', t(IT5[7])) + plist_ + sec('k.prepared', muted('A vote will be taken on this item.', 14)) + sec('k.card', b3_vote_card(phone)))
    recused = callout(t('You declared an interest in this item. Its papers are not shown to you, and you take no part in its vote.'), 'muted', 'info')
    inner = fcol(title, facts, sec('notRecused', full) + sec('isRecused', recused), gap=8)
    when = '<div style="display: flex; flex-direction: column; gap: 1px; font-variant-numeric: tabular-nums"><span style="font-size: 14px; font-weight: 500">09:25</span><span style="font-size: 12px; color: var(--muted-fg)">30 min</span></div>'
    li = (f'<li style="display: grid; grid-template-columns: {"1fr" if phone else "56px 1fr"}; gap: {"8px" if phone else "16px"}; padding: 16px">' + ('' if phone else when) + inner + '</li>')
    it6 = (f'<li style="display: grid; grid-template-columns: {"1fr" if phone else "56px 1fr"}; gap: 16px; padding: 16px; border-top: 1px solid var(--border)">' + ('' if phone else '<span style="font-size: 14px; font-weight: 500">09:55</span>')
           + f'<h4 style="margin: 0; font-size: 15px; font-weight: 600"><span style="display: inline-block; min-width: 20px; color: var(--muted-fg); font-weight: 500">6</span>Restructuring: Jamuna Steel Mills</h4></li>')
    return scard('Credit proposals', f'<ol style="list-style: none; margin: 0; padding: 0">{li}{it6}</ol>', phone, muted('09:25–10:10', 13), pad=False)
def b3_page(phone):
    head = meeting_header(phone, pill('In progress', 'warn'))
    at = callout(strong(h('v.atLine')) + t('Now: item 5 Credit line renewal for Meghna Agro.', 13, 'var(--text-2)'), 'muted', 'users')
    return fcol(head, new_line('B3'), at, frow(h2('Agenda'), muted('Revision 2 · 9 items · 09:00–10:30', 13), between=True), b3_item(phone), gap=16)
def d_confirm(phone): return muted('Item 5 — Credit line renewal for Meghna Agro.', 14)
B3_DIALOGS = {
    'confirm': dict(title='You are voting {{cf.word}}', lead='You cannot change your vote.', body=d_confirm, ok='{{cf.ok}}', cancel='Go back', refuse='The vote has closed. Your vote was not recorded.'),
    'casting': dict(title='Your casting vote: {{cf.castWord}} the motion', lead='The votes are equal, 2 for and 2 against. Your casting vote decides the motion and is minuted. You cannot change it.', body=lambda phone: '', ok='Give the casting vote', cancel='Go back', refuse='The vote is no longer waiting for a casting vote. The page shows its latest state.'),
    'stepUp': STEP_UP,
}
B3_JS = RESULT_JS + r"""
    const vk = this.props.viewer || 'member';
    const sk = st.state || this.props.state || 'open'; const S = {}; ['none', 'prepared', 'open', 'tied', 'closed', 'cancelled'].forEach((k) => { S[k] = k === sk; });
    const secret = !!this.props.secret;
    const recused = vk === 'recused';
    const eligible = vk === 'member' || vk === 'alternate' || vk === 'chair';
    const WHY = { notVoting: 'You declared an interest. You stay for the discussion of this item, but you do not vote on it.',
      steppedOut: 'You are recorded as out of the room for this item. Tell the secretary when you are back.',
      notPresent: 'You are not recorded as present. Tell the secretary if you are here.',
      observer: 'Your seat on the committee does not vote.', guest: 'You attend this meeting without a seat on the committee.',
      seatTaken: 'Rafiq Chowdhury is here, so they vote for their own seat.' };
    const AT = { member: 'You are recorded as present (in person).', alternate: 'You attend in place of Rafiq Chowdhury.', chair: 'You chair this meeting.', notVoting: 'You are recorded as present (in person).',
      steppedOut: 'You are recorded as out of the room for item 5.', notPresent: 'You are not recorded as present.', observer: 'You attend as an observer.', guest: 'You attend for item 5 (in attendance).',
      seatTaken: 'Rafiq Chowdhury attends; you are his alternate.', recused: 'You are recorded as present (in person). You leave the room for item 5.' };
    const bk = this.props.ballot || 'notYet';
    const voted = eligible && (st.choice !== undefined || bk !== 'notYet');
    const WORD = { FOR: 'For', AGAINST: 'Against', ABSTAIN: 'Abstain' };
    const choice = st.choice || 'FOR';
    const forWhom = vk === 'alternate' ? ', for Rafiq Chowdhury' : '';
    const doneLine = secret ? 'You voted at 09:49' + forWhom + '.' : (bk === 'onBehalf' && st.choice === undefined ? 'Nasrin Akter recorded your vote at 09:50, by show of hands: For.' : 'You voted ' + WORD[choice] + forWhom + ' at 09:49. You cannot change your vote.');
    const casting = vk === 'chair' && S.tied && st.cast === undefined;
    const sk2 = st.cast !== undefined ? 'closed' : sk;
    const k = { prepared: sk2 === 'prepared' && !recused, card: (sk2 === 'open' || sk2 === 'tied' || sk2 === 'closed' || sk2 === 'cancelled') && !recused,
      ask: sk2 === 'open' && eligible && !voted, done: sk2 === 'open' && voted, notYou: sk2 === 'open' && !eligible,
      casting: casting, tiedWait: sk2 === 'tied' && !casting, closed: sk2 === 'closed', cancelled: sk2 === 'cancelled' };
    const ok_ = st.cast !== undefined ? (st.cast === 'FOR' ? 'casting' : 'declined') : (this.props.outcome || 'carried'); const r = RES[ok_] || RES.carried;
    const pl = { open: sk2 === 'open', tied: sk2 === 'tied', closed: sk2 === 'closed', cancelled: sk2 === 'cancelled' };
    const LABELS = [['FOR', 'For'], ['AGAINST', 'Against'], ['ABSTAIN', 'Abstain']];
    const fresh = !!this.props.fresh;
""" + dialogs_js(B3_DIALOGS) + r"""    const pickFor = (ch) => () => this.setState({ dlg: 'confirm', err: 'none', pending: ch });
    const pending = st.pending || 'FOR';
    sb.confirm = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'refused') { this.setState({ err: err }); return; }
      if (fresh) this.setState({ dlg: '', err: 'none', choice: pending, toast: secret ? 'Your vote is recorded.' : 'Your vote is recorded: ' + WORD[pending] + '.' });
      else this.setState({ dlg: 'stepUp', err: 'none', then: 'ballot' }); };
    sb.casting = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: 'stepUp', err: 'none', then: 'casting' }); };
    sb.stepUp = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; }
      if (st.then === 'casting') this.setState({ dlg: '', err: 'none', cast: st.castPending || 'FOR', toast: 'Your casting vote is recorded. The result is recorded as the decision.' });
      else this.setState({ dlg: '', err: 'none', choice: pending, toast: secret ? 'Your vote is recorded.' : 'Your vote is recorded: ' + WORD[pending] + '.' }); };
    const castWord = (st.castPending || 'FOR') === 'FOR' ? 'for' : 'against';
    const vals = Object.assign(base, { k: k, pl: pl, secret: secret, openBallot: !secret, secretDone: secret, notRecused: !recused, isRecused: recused,
      picks: LABELS.map(([id, l]) => ({ label: l, aria: 'Vote ' + l + ' on item 5', pick: pickFor(id) })),
      v: { count: S.open && !voted ? '2 of 4 have voted.' : '3 of 4 have voted.', why: WHY[vk] || '', atLine: AT[vk] || AT.member, doneLine: doneLine },
      cf: { word: WORD[pending], ok: 'Vote ' + WORD[pending], castWord: castWord },
      castFor: () => this.setState({ dlg: 'casting', err: 'none', castPending: 'FOR' }), castAgainst: () => this.setState({ dlg: 'casting', err: 'none', castPending: 'AGAINST' }),
      res: { box: r.box, head: r.head, names: r.names, decision: r.decision, decided: r.decided, undecided: !r.decided },
      mo: { ifNot: ok_ === 'noDecision' ? 'No decision' : 'Declined' },
      dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => {}, ro: false });
"""
B3_PROPS = ('"viewer":{"editor":"enum","options":' + json.dumps(VIEWERS) + ',"default":"member"},"state":{"editor":"enum","options":["none","prepared","open","tied","closed","cancelled"],"default":"open"},'
            '"ballot":{"editor":"enum","options":["notYet","inApp","onBehalf"],"default":"notYet"},"secret":{"editor":"boolean","default":false},"fresh":{"editor":"boolean","default":false},'
            '"outcome":{"editor":"enum","options":["carried","declined","noDecision","casting"],"default":"carried"},' + dlg_props(B3_DIALOGS))

# ================================================================ B4: votes waiting for you (Meetings; the same card on Home)
WAITING = [  # form, number, committee, title, line, href
    ('Vote in the meeting', 'ALCO 11/2026', 'Asset Liability Committee', 'Item 3 — Deposit rates for the new year', 'Open now · the meeting is in progress', 'VoteMember'),
    ('Circular resolution', 'MCC C3/2026', 'Management Credit Committee', 'Temporary limit increases before the year end', '2 motions · closes Thu 26 Nov, 17:00 (in 2 days)', 'Circulation'),
    ('Approval', 'ALCO C2/2026', 'Asset Liability Committee', 'Revised liquidity contingency plan', '1 motion · closes Mon 30 Nov, 12:00 (in 6 days)', 'Circulation'),
]
def waiting_card(phone):
    rows = ''
    for i, (form, num, cm, ti, ln, href) in enumerate(WAITING):
        tone = 'warn' if i == 0 else 'neutral'
        txt = (f'<span style="display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1">'
               f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px">{pill(form, tone, "clock" if i == 0 else None)}<span style="font-size: 13px; color: var(--text-2)"><span style="{MONO}">{num}</span> · {cm}</span></span>'
               f'<a href="{href}{P(phone)}.dc.html" style="font-size: 14px; font-weight: 500; color: var(--fg); text-decoration: none">{ti}</a>{muted(ln, 12)}</span>')
        b = btn('Vote', None, phone, 'primary' if i == 0 else 'outline', href=f'{href}{P(phone)}.dc.html', aria=f'Vote: {ti}')
        rows += f'<li style="display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center"}; gap: 10px; padding: 12px 16px{"; border-top: 1px solid var(--hover)" if i else ""}">{txt}{b}</li>'
    head = frow(svg(I['vote'], 16), h2('Votes waiting for you'), pill('3', 'neutral'), gap=8)
    return (f'<section aria-labelledby="vw-h" style="{CARD}; min-width: 0"><div id="vw-h" style="padding: 12px 16px; border-bottom: 1px solid var(--border)">{head}</div>'
            f'<ul style="list-style: none; margin: 0; padding: 0">{rows}</ul>'
            f'<div style="padding: 10px 16px; border-top: 1px solid var(--border)">{muted("Most pressing first: a vote open in a meeting, then by deadline. Times are Dhaka time.", 12)}</div></section>')
def b4_list_page(phone):
    head = title_block('Meetings', lead('The meetings you attend, and those of the committees you run.', phone), phone)
    rest = callout(t('The Meetings list follows here unchanged (Coming up and Past 30 days, as on the Meetings board).'), 'muted', 'list')
    home = callout(t('Home shows the same card, above My meetings, only when a vote is waiting.'), 'muted', 'info')
    return fcol(head, new_line('B4'), sec('hasRows', waiting_card(phone)), rest, home, gap=16, extra='; max-width: 900px')
B4_JS = r"""
    const none = !!this.props.empty;
    const vals = Object.assign(base, { hasRows: !none, noop: () => {}, ro: false });
"""
B4_PROPS = '"empty":{"editor":"boolean","default":false},'

# ================================================================ B4 and B5: a circulation (member and secretary)
CIRC_ITEMS = [  # number, title, paper, pages, motion, if carried
    ('1', 'Temporary overdraft for Padma Textiles', 'Credit memo CR/2026/0151', 6, 'A temporary overdraft of BDT 40,000,000 for Padma Textiles is sanctioned until 31 January 2027.', 'Sanctioned'),
    ('2', 'Letter of credit limit for Rupali Foods', 'Credit memo CR/2026/0153', 5, 'The letter of credit limit of Rupali Foods is raised from BDT 60,000,000 to BDT 90,000,000 for 6 months.', 'Sanctioned'),
]
def circ_header(phone):
    badge_html = ''.join(sec('g.' + k, pill(l, tone)) for k, l, tone in (('draft', 'Draft', 'neutral'), ('out', 'Out for votes', 'warn'), ('ended', 'Ended', 'ok'), ('withdrawn', 'Withdrawn', 'danger')))
    sub = (f'<p style="margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: {"13px" if phone else "15px"}; color: var(--text-2)"><span style="{MONO}">MCC C3/2026</span><span aria-hidden="true">·</span>'
           f'<span>{h("fm.label")}</span><span aria-hidden="true">·</span><span>Management Credit Committee</span><span aria-hidden="true">·</span><span>{h("g.deadlineLine")}</span></p>')
    acts = sec('v.secretary', sec('g.draft', btn('Circulate', 'op.circulate', phone, 'primary', 'send') + btn('Agenda builder', None, phone, 'outline', 'list', href='Agenda' + P(phone) + '.dc.html')
                                   + row_menu('cm_draft', 'Actions for MCC C3/2026', [('Edit settings', 'noop', False), ('Discard the draft', 'op.withdraw', True)], phone))
                              + sec('g.out', btn('Remind now', 'op.remind', phone, 'outline', 'bell') + row_menu('cm_out', 'Actions for MCC C3/2026', [('Withdraw', 'op.withdraw', True)], phone)))
    return title_block('Temporary limit increases before the year end', sub, phone, acts, badge_html, back=('Back to Meetings', 'MyMeetings' + P(phone) + '.dc.html'))
def circ_item(i, phone):
    num, ti, paper, pages, motion, carried = CIRC_ITEMS[i]
    k = f'it{num}'
    title = f'<h4 style="margin: 0; font-size: 15px; line-height: 22px; font-weight: 600"><span style="display: inline-block; min-width: 20px; color: var(--muted-fg); font-weight: 500">{num}</span>{ti}</h4>'
    paper_ = (f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: 8px; background: var(--bg)"><li style="display: flex; align-items: center; gap: 10px; padding: 8px 12px">{svg(I["file"], 16, " style=\"color: var(--text-2); flex-shrink: 0\"")}'
              f'<a href="DocViewer{P(phone)}.dc.html" style="flex: 1; font-size: 14px; color: var(--fg); text-decoration: underline; text-underline-offset: 4px">{paper}</a><span style="font-size: 12px; color: var(--muted-fg)">{pages} pages</span></li></ul>')
    mot = asked('The motion', t(motion) + f'<span style="font-size: 13px; color: var(--text-2)">If carried: <strong style="font-weight: 600; color: var(--fg)">{carried}</strong> · If not carried: <strong style="font-weight: 600; color: var(--fg)">No decision</strong></span>')
    # member
    ask = (frow(strong(h('fm.ask')), sec('secret', pill('Secret ballot', 'neutral', 'lock')), gap=8) + choice_buttons(phone, f'{k}.picks')
           + sec('secret', muted('Secret ballot: your choice is sealed until the vote closes and is never kept with your name.', 13)))
    done = t(ok_line(h(f'{k}.doneLine'))) + sec('secret', t('Your vote is recorded. It is secret, so we cannot show it again.', 13, 'var(--text-2)'))
    count = muted(h(f'{k}.count'), 13)
    res = sec(f'{k}.hasResult', tone_box(f'{k}.box', f'<span aria-hidden="true" style="display: flex; flex-shrink: 0; margin-top: 2px">{svg(I["gavel"], 16)}</span>', strong(h(f'{k}.resHead')) + t(h(f'{k}.resLine'), 13, 'var(--text-2)')))
    member = sec(f'{k}.ask', ask) + sec(f'{k}.done', done) + sec(f'{k}.showCount', count) + res
    # secretary
    voted = people_list(h(f'{k}.votedTitle'), []).replace(muted('', 13), f'<ul style="list-style: none; margin: 0; padding: 0"><sc-for list="{h(k + ".voted")}" as="p" hint-placeholder-count="3"><li style="display: flex; justify-content: space-between; gap: 8px; padding: 6px 0; border-top: 1px solid var(--hover); font-size: 14px"><span>{h("p.name")}</span><span style="font-size: 12px; color: var(--muted-fg)">{h("p.when")}</span></li></sc-for></ul>')
    waiting = people_list(h(f'{k}.waitingTitle'), []).replace(muted('', 13), f'<ul style="list-style: none; margin: 0; padding: 0"><sc-for list="{h(k + ".waiting")}" as="q" hint-placeholder-count="2"><li style="padding: 6px 0; border-top: 1px solid var(--hover); font-size: 14px">{h("q.name")}</li></sc-for></ul>')
    lists = f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "1fr 1fr"}; gap: 12px 24px">{voted}{waiting}</div>'
    track = (fcol(frow(strong(h(f'{k}.count')), sec('secret', pill('Secret ballot', 'neutral', 'lock')), between=True), bar(0, 5, 'Voted', f'{k}.pct'), gap=6) + lists
             + sec(f'{k}.hasOut', t(h(f'{k}.outLine'), 13, 'var(--text-2)')))
    motion_draft = (sec(f'{k}.hasMotion', mot + f'<div style="display: flex; align-items: center; gap: 8px">{btn("Edit the motion", "op.motion", phone)}{t(h(k + ".mayVote"), 13, "var(--text-2)")}</div>')
                    + sec(f'{k}.noMotion', callout(strong('No motion yet.') + t('Each item for decision needs a motion before the circulation goes out.', 13, 'var(--text-2)'), 'warn', 'tri') + f'<div>{btn("Prepare the motion", "op.motion", phone, "primary")}</div>'))
    secretary = sec('g.draft', motion_draft) + sec('g.out', track) + res
    recused = callout(strong('You are not voting on this item.') + t('You declared an interest in it.', 13, 'var(--text-2)'), 'muted', 'info')
    full = paper_ + sec('g.notDraft', mot) + sec('v.member', member) + sec('v.secretary', secretary)
    inner = fcol(frow(title, pill('For decision', 'info'), between=True, align='flex-start'), sec(f'{k}.full', full) + sec(f'{k}.recused', recused), gap=10)
    return f'<li style="padding: 16px{"; border-top: 1px solid var(--border)" if i else ""}">{inner}</li>'
def circ_page(phone):
    head = circ_header(phone)
    rule = sec('g.notDraft', muted(h('fm.rule'), 13))
    banners = (sec('g.withdrawn', callout(strong('Withdrawn on 24 Nov 2026, 16:40: “The borrower withdrew the request for item 2.”') + t('No vote on it is needed. Its votes were cancelled; the members it went to were told.', 13, 'var(--text-2)'), 'danger', 'x'))
               + sec('g.ended', callout(strong('Ended on 26 Nov 2026, 17:00, at the deadline.') + t('The decisions are numbered and sent to their memos, and are noted in the minutes of the next meeting, MCC 13/2026 on 16 Dec 2026.', 13, 'var(--text-2)'), 'ok', 'check'))
               + sec('mine.out', callout(strong(h('mine.line')) + t('Your vote is final once given. Vote on each item.', 13, 'var(--text-2)'), 'info', 'vote'))
               + sec('memberDraft', callout(t('A draft circulation is seen only by the secretaries. Members see it once it goes out.'), 'muted', 'info')))
    # the secretary's check before circulating (draft) and tracking (out)
    check_ = sec('v.secretary', sec('g.draft', panel(h3('Before it goes out') + fcol(
        t(ok_line('2 items, with their papers. Add or remove items in the agenda builder.')),
        t(ok_line('The chair agreed the items: Abdul Kader, 22 Nov 2026.')),
        sec('it2.noMotion', t(ok_line('Item 2 has no motion yet.', 'x', 'danger'))), sec('it2.hasMotion', t(ok_line('Each item for decision has a motion.'))),
        t(ok_line('Who may vote: item 1, 5 members; item 2, 4 (Farhana Rahman declared an interest).', 'users', 'info')),
        muted('Whether they would form a quorum is checked when you circulate (see the open question in NOTES).', 12), gap=6), phone)))
    track = sec('v.secretary', sec('g.out', panel(frow(h3('Reminders'), muted('A reminder goes by itself 24 hours before the deadline to those who have not voted.', 13), between=True)
                                                + sec('reminded', t(ok_line('3 people were reminded at 11:05.'), 13)) + sec('notReminded', muted('Nobody has been reminded by hand yet. “Remind now” works at most once an hour.', 13)), phone, 8)))
    items = scard('For resolution', f'<ol style="list-style: none; margin: 0; padding: 0">{circ_item(0, phone)}{circ_item(1, phone)}</ol>', phone, muted(h('g.itemsLine'), 13), pad=False)
    return fcol(head, new_line('B4 and B5'), rule, banners, check_, track, items, gap=16)
def d_create(phone):
    dl = f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "1.4fr 1fr"}; gap: 12px">' + F('Deadline', inp('2026-11-28', phone, typ='date'), phone, req=True) + F('At', inp('17:00', phone, typ='time'), phone, req=True) + '</div>'
    return '\n'.join([radios('Form', 'cr-form', ['Circular resolution', 'Approval', 'Written consent'], 0, phone)
                      + muted('Circular resolution and approval: members vote For, Against or Abstain, carried by the type’s rule between meetings. Written consent: carried only if every eligible member consents. Only the forms the committee’s type allows are offered.', 12),
                      F('Title', inp('', phone), phone, req=True, hint='For example “Temporary limit increases before the year end”.', err=('create_title', 'Give it a title.')),
                      dl + muted('Dhaka time. From 1 to 30 days from now; unless you change it, 5 days. You can change it again when you circulate.', 12),
                      F('Classification', sel(['Confidential', 'Strictly confidential'], phone, 0), phone, req=True, hint='Not lower than the committee’s level, and not higher than your own clearance.')])
def d_circulate(phone):
    dl = f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "1.4fr 1fr"}; gap: 12px">' + F('Deadline', inp('2026-11-26', phone, typ='date'), phone, req=True) + F('At', inp('17:00', phone, typ='time'), phone, req=True) + '</div>'
    return '\n'.join([dl, muted('Dhaka time, from 1 to 30 days from now.', 12),
                      f'<ul style="margin: 0; padding-inline-start: 18px; font-size: 14px; line-height: 21px; display: flex; flex-direction: column; gap: 4px"><li>The items and papers go to the committee as MCC C3/2026. Members are asked to declare any interest first.</li>'
                      '<li>The 5 members who may vote are asked once, by email and in memo, to vote by the deadline.</li><li>Once it is out, the items and motions cannot change. You can withdraw it.</li></ul>'])
def d_motion(phone):
    return '\n'.join([F('The motion (as it will be minuted)', area(CIRC_ITEMS[1][4], phone, rows=3), phone, req=True, hint='At most 4,000 characters.', err=('motion_motion', 'Write the motion.')),
                      F('If carried', sel(OUTCOMES, phone, 0), phone, req=True), radios('If not carried', 'cm-not', ['Declined', 'No decision: deferred to the next meeting'], 1, phone),
                      check('Secret ballot', False, phone, 'Only the counts are shown, during and after the vote. The committee’s type allows it.'),
                      muted('Carried when more than half of the eligible members in office vote For; at least 3 must respond, or there is no decision. (From the committee’s type.)', 12)])
CIRC_DIALOGS = {
    'create': dict(title='New circular resolution', lead='A decision taken between meetings: members read the papers and vote by a deadline.', body=d_create, ok='Create the draft', wide=True, req=['title'], refuse='This committee’s type does not allow written consent.', toast='Draft MCC C3/2026 created. Add its items, then a motion for each.'),
    'motion': dict(title='The motion — item 2', lead='', body=d_motion, ok='Save the motion', wide=True, req=['motion'], toast='Saved.'),
    'circulate': dict(title='Circulate MCC C3/2026?', lead='', body=d_circulate, ok='Circulate', wide=True, refuse='Item 2 has no motion. Prepare one, or take the item off.', toast='MCC C3/2026 is out. 5 members were asked to vote.'),
    'remind': dict(title='Remind those who have not voted?', lead='2 people have not voted on every item: Rafiq Chowdhury and Mahmud Karim. Each is sent one reminder, by email and in memo.', body=lambda phone: '', ok='Remind them', refuse='You reminded them less than an hour ago. You can remind them again after 12:05.', toast='2 people were reminded.'),
    'withdraw': dict(title='Withdraw MCC C3/2026?', lead='Its votes are cancelled and its papers go back to Ready for an agenda. The members it went to are told.', body=REASON_F('withdraw', 'For example “The borrower withdrew the request”. At most 500 characters.'), ok='Withdraw', cancel='Keep it', danger=True, req=['reason'], toast='MCC C3/2026 is withdrawn. The members were told.'),
    'confirm': dict(title='You are voting {{cf.word}}', lead='{{cf.lead}}', body=lambda phone: '', ok='{{cf.ok}}', cancel='Go back', refuse='The deadline has passed. Your vote was not recorded.'),
    'stepUp': STEP_UP,
}
CIRC_JS = r"""
    const vk = this.props.viewer || 'member'; const v = { member: vk === 'member', secretary: vk === 'secretary' };
    const gk0 = this.props.stage || 'out'; const gk = v.member && gk0 === 'draft' ? 'draft' : gk0;
    const fk = this.props.form || 'circular'; const secret = !!this.props.secret;
    const recused2 = v.member && !!this.props.recused;
    const FORMS = {
      circular: { label: 'Circular resolution', ask: 'How do you vote?', rule: 'Carried when more than half of the eligible members in office vote For.', picks: [['FOR', 'For'], ['AGAINST', 'Against'], ['ABSTAIN', 'Abstain']] },
      approval: { label: 'Approval', ask: 'Do you approve?', rule: 'Carried when more than half of the eligible members in office vote For.', picks: [['FOR', 'Approve'], ['AGAINST', 'Do not approve'], ['ABSTAIN', 'Abstain']] },
      consent: { label: 'Written consent', ask: 'Do you consent?', rule: 'Carried only if every eligible member in office consents. There is no abstaining.', picks: [['FOR', 'I consent'], ['AGAINST', 'I do not consent']] } };
    const fm = FORMS[fk] || FORMS.circular;
    const WORD = {}; fm.picks.forEach(([id, l]) => { WORD[id] = l; });
    const g = { draft: gk === 'draft', out: gk === 'out', ended: gk === 'ended', withdrawn: gk === 'withdrawn' };
    g.notDraft = !g.draft;
    g.deadlineLine = g.draft ? 'Closes 5 days after it goes out' : (g.out ? 'Closes Thu 26 Nov 2026, 17:00 Dhaka time (in 2 days)' : 'Closed Thu 26 Nov 2026, 17:00 Dhaka time');
    g.itemsLine = g.draft ? '2 items · draft' : '2 items';
    const memberDraft = v.member && g.draft;
    const bk = this.props.ballot || 'notYet';
    const mine = st.mine || (bk === 'done' ? { '1': 'FOR' } : {});
    const RES = fk === 'consent'
      ? { '1': ['border: 1px solid var(--ok-border); background: var(--ok-bg)', 'Carried: all 5 eligible members consented.', 'Decision: Sanctioned · Resolution MCC/2026/034'],
          '2': ['border: 1px solid var(--warn-border); background: var(--warn-bg)', 'Not carried: 3 consented, 1 did not consent.', 'No decision: deferred to the next meeting.'] }
      : { '1': ['border: 1px solid var(--ok-border); background: var(--ok-bg)', 'Carried: 4 for, 0 against, 1 abstained.', 'Needed 3 of the 5 eligible in office. Decision: Sanctioned · Resolution MCC/2026/034'],
          '2': ['border: 1px solid var(--warn-border); background: var(--warn-bg)', 'No decision: only 2 of the 4 eligible responded; 3 were needed.', 'Deferred to the next meeting.'] };
    const VOTED = { '1': [['Abdul Kader', '23 Nov, 14:20'], ['Shirin Akter', '24 Nov, 09:12'], ['Farhana Rahman', '24 Nov, 11:02']], '2': [['Abdul Kader', '23 Nov, 14:21'], ['Mahmud Karim', '24 Nov, 10:40']] };
    const WAIT = { '1': ['Rafiq Chowdhury', 'Mahmud Karim'], '2': ['Shirin Akter', 'Rafiq Chowdhury'] };
    const OF = { '1': 5, '2': 4 };
    const motions = st.motion2 !== undefined ? st.motion2 : !this.props.noMotion;
    const circItem = (n) => {
      const isRecused = n === '2' && recused2; const chosen = mine[n];
      const votedN = VOTED[n].length + (v.member && chosen && n === '2' ? 1 : 0);
      return { full: !isRecused, recused: isRecused,
        ask: v.member && g.out && !isRecused && !chosen, done: v.member && g.out && !isRecused && !!chosen,
        doneLine: secret ? 'You voted on 24 Nov, 11:02.' : 'You voted ' + (WORD[chosen] || '') + ' on 24 Nov, 11:02. You cannot change your vote.',
        showCount: v.member && g.out && !isRecused, count: votedN + ' of ' + OF[n] + ' have voted', pct: (100 * votedN / OF[n]).toFixed(1) + '%', pctN: votedN,
        picks: fm.picks.map(([id, l]) => ({ label: l, aria: l + ' on item ' + n, pick: () => this.setState({ dlg: 'confirm', err: 'none', pending: [n, id] }) })),
        hasResult: g.ended && !isRecused, box: RES[n][0], resHead: RES[n][1], resLine: RES[n][2],
        votedTitle: 'Voted (' + VOTED[n].length + ')', waitingTitle: 'Waiting (' + WAIT[n].length + ')',
        voted: VOTED[n].map(([a, b]) => ({ name: a, when: b })), waiting: WAIT[n].map((a) => ({ name: a })),
        hasOut: n === '2', outLine: 'Not voting: Farhana Rahman (declared an interest).',
        hasMotion: n === '1' || motions, noMotion: n === '2' && !motions, mayVote: n === '1' ? '5 may vote' : '4 may vote' };
    };
    const it1 = circItem('1'), it2 = circItem('2');
    const left = ['1', '2'].filter((n) => !(n === '2' && recused2) && !mine[n]).length;
    const pending = st.pending || ['1', fm.picks[0][0]];
""" + menus_js(['cm_draft', 'cm_out']) + dialogs_js(CIRC_DIALOGS) + r"""    al.circulate.alert = 'Item 2 has no motion. Prepare one, or take the item off.';
    sb.motion = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', motion2: true, toast: 'Saved.' }); };
    sb.remind = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', reminded: true, toast: '2 people were reminded.' }); };
    sb.confirm = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: 'stepUp', err: 'none' }); };
    sb.stepUp = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; }
      const m = Object.assign({}, mine); m[pending[0]] = pending[1]; this.setState({ dlg: '', err: 'none', mine: m, toast: 'Your vote on item ' + pending[0] + ' is recorded.' }); };
    const vals = Object.assign(base, { v: v, g: g, secret: secret, memberDraft: memberDraft, it1: it1, it2: it2,
      fm: { label: fm.label, ask: fm.ask, rule: fm.rule + ' A vote is final once given.' },
      mine: { out: v.member && g.out, line: left ? 'You have ' + left + (left === 1 ? ' item' : ' items') + ' to vote on, by Thu 26 Nov, 17:00.' : 'You have voted on every item you may vote on.' },
      cf: { word: WORD[pending[1]], ok: WORD[pending[1]], lead: 'Item ' + pending[0] + ': ' + (pending[0] === '1' ? 'Temporary overdraft for Padma Textiles' : 'Letter of credit limit for Rupali Foods') + '. You cannot change your vote.' },
      reminded: !!st.reminded, notReminded: !st.reminded,
      mo: mo, mt: mt, dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => this.setState({ menu: '' }), ro: false });
"""
CIRC_PROPS = ('"viewer":{"editor":"enum","options":["member","secretary"],"default":"member"},"stage":{"editor":"enum","options":["draft","out","ended","withdrawn"],"default":"out"},'
              '"form":{"editor":"enum","options":["circular","approval","consent"],"default":"circular"},"secret":{"editor":"boolean","default":false},'
              '"ballot":{"editor":"enum","options":["notYet","done"],"default":"notYet"},"recused":{"editor":"boolean","default":true},"noMotion":{"editor":"boolean","default":true},' + dlg_props(CIRC_DIALOGS))

# ================================================================ B6: the result in the decision
def lock_block(phone):
    lk = svg(I['lock'], 14, ' style="flex-shrink: 0; color: var(--text-2)"')
    return (f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--subtle)">'
            + frow(lk, strong(h('dv.method')), gap=8) + t(h('dv.counts'))
            + sec('dv.hasNames', f'<ul style="margin: 0; padding-inline-start: 18px; font-size: 14px; line-height: 21px"><sc-for list="{h("dv.names")}" as="nm" hint-placeholder-count="2"><li>{h("nm")}</li></sc-for></ul>')
            + sec('dv.hasExtra', t(h('dv.extra'), 13, 'var(--text-2)'))
            + muted('From the vote. It cannot be changed here.', 12) + '</div>')
def b6_page(phone):
    badge_html = pill('Held', 'ok')
    head = meeting_header(phone, badge_html)
    dec = (f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px solid var(--ok-border); border-radius: 8px; background: var(--ok-bg)">'
           f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; color: var(--ok-fg)">{svg(I["gavel"], 16)}Sanctioned with conditions<span style="font-weight: 400">·</span><span style="font-weight: 400">Resolution <span style="{MONO}">MCC/2026/031</span></span></span>'
           f'{t(MOTION)}<ol style="margin: 0; padding-inline-start: 20px; font-size: 14px; line-height: 21px">' + ''.join(f'<li>{c}</li>' for c in CONDS) + '</ol>'
           + t('Valid until 17 November 2027.', 13, 'var(--text-2)') + muted(h('dv.recorded'), 12) + '</div>')
    officer = panel(frow(h2('Item 5 — Credit line renewal for Meghna Agro'), pill('For decision', 'info'), between=True) + dec + lock_block(phone)
                    + frow(btn('Correct', 'op.correct', phone), btn('History', 'op.history', phone), f'<a href="Resolution{P(phone)}.dc.html" style="font-size: 13px; color: var(--fg)">Open the resolution</a>', gap=8), phone)
    member_line = (f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px solid var(--ok-border); border-radius: 8px; background: var(--ok-bg)">'
                   f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; color: var(--ok-fg)">{svg(I["gavel"], 16)}Sanctioned with conditions<span style="font-weight: 400">·</span><span style="font-weight: 400">Resolution <span style="{MONO}">MCC/2026/031</span></span></span>'
                   + t(MOTION) + t(h('dv.memberLine'), 13, 'var(--text-2)') + '</div>')
    member = panel(fcol(f'<h4 style="margin: 0; font-size: 15px; font-weight: 600"><span style="display: inline-block; min-width: 20px; color: var(--muted-fg); font-weight: 500">5</span>Credit line renewal for Meghna Agro</h4>', member_line, gap=8), phone)
    reg = (f'<div style="display: flex; {"flex-direction: column" if phone else "align-items: center"}; gap: 8px 16px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; font-size: 14px">'
           f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><a href="Resolution{P(phone)}.dc.html" style="font-weight: 500; color: var(--fg); text-decoration: none">Credit line renewal for Meghna Agro</a>{muted("CR/2026/0142 · Management Credit Committee", 12)}</span>'
           f'{pill("Sanctioned with conditions", "ok")}<span style="display: flex; flex-direction: column; gap: 2px"><span style="{MONO}; font-size: 13px">MCC/2026/031</span>{muted("In force", 12)}</span>'
           f'<span style="display: flex; flex-direction: column; gap: 2px">{t(h("dv.regHow"), 13)}{muted(h("dv.regWhere"), 12)}</span></div>')
    minutes = f'<blockquote style="margin: 0; padding: 8px 12px; border-inline-start: 3px solid var(--border-strong, var(--border)); background: var(--subtle); border-radius: 0 6px 6px 0; font-size: 14px; line-height: 21px; display: flex; flex-direction: column; gap: 4px">{h("dv.minutes1")}<span>{h("dv.minutes2")}</span></blockquote>'
    circ = sec('dv.circ', fcol(h3('At the next meeting (the minutes of MCC 13/2026)'), f'<blockquote style="margin: 0; padding: 8px 12px; border-inline-start: 3px solid var(--border-strong, var(--border)); background: var(--subtle); border-radius: 0 6px 6px 0; font-size: 14px; line-height: 21px">'
                                 '<strong style="font-weight: 600">Circular resolutions since the last meeting (1)</strong><br>MCC/2026/034 — MCC C3/2026 — Temporary overdraft for Padma Textiles — Sanctioned</blockquote>', gap=6))
    elsewhere = panel(h2('The same decision elsewhere') + fcol(h3('In the decisions register'), reg, gap=6) + fcol(h3('In the minutes'), minutes, gap=6) + circ, phone)
    tabs = static_tabs(['Agenda', 'Attendance', 'Decisions', 'Invitations and replies', 'Declarations'], 'Decisions', phone)
    return fcol(head, new_line('B6'), sec('w.secretary', tabs + officer), sec('w.member', frow(h2('Agenda'), muted('Revision 2 · 9 items', 13), between=True) + member), elsewhere, gap=16)
def d_correct(phone):
    lockrow = lambda label, value: f'<div style="display: flex; flex-direction: column; gap: 4px"><span style="font-size: 14px; font-weight: 500">{label}</span><span style="display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 10px; border: 1px dashed var(--border); border-radius: 8px; background: var(--subtle); font-size: 14px; color: var(--text-2)">{svg(I["lock"], 14)}{value}</span></div>'
    return '\n'.join([note('The decision comes from the vote: its outcome, the counts and the people it names cannot change. You can correct the wording, the conditions, the validity and the reasons for dissent.', 'muted'),
                      lockrow('Decision', 'Sanctioned with conditions'),
                      F('Resolution (as it will be minuted)', area(MOTION, phone, rows=3), phone, req=True),
                      F('Valid until', inp('2027-11-17', phone, typ='date'), phone, opt=True),
                      lockrow('The vote', h('dv.counts')),
                      sec('dv.hasDissent', F('Reason they asked to be recorded — Shirin Akter', area('', phone, rows=2), phone, opt=True)),
                      F('Why are you correcting it?', area('', phone, rows=2), phone, req=True, err=('correct_why', 'Give a reason.'))])
def d_history(phone):
    li = lambda a, b: f'<li style="display: flex; flex-direction: column; gap: 2px; padding: 8px 0; border-top: 1px solid var(--hover)"><span style="font-size: 14px">{a}</span>{muted(b, 12)}</li>'
    return '<ul style="list-style: none; margin: 0; padding: 0">' + li('Decision: Sanctioned with conditions', h('dv.recorded')) + '</ul>'
B6_DIALOGS = {
    'correct': dict(title='Correct the decision on item 5', lead='', body=d_correct, ok='Correct the decision', wide=True, req=['why'], refuse='This decision comes from a vote: its outcome, the counts, the people named and the time cannot change.', toast='The decision is corrected.'),
    'history': dict(title='History of the decision on item 5', lead='', body=d_history, ok='Close', solo=True),
}
B6_JS = r"""
    const wk = this.props.viewer || 'secretary'; const w = { secretary: wk === 'secretary', member: wk === 'member' };
    const kk = this.props.kind || 'open';
    const K = {
      open: { method: 'Decided by electronic vote (open ballot)', counts: 'Carried: for 2, against 1, abstaining 1.', names: ['Shirin Akter voted against (dissent).', 'Farhana Rahman abstained.'], extra: 'Present for the discussion, did not vote: Mahmud Karim.',
        recorded: 'Recorded 09:52 by the vote Nasrin Akter closed', memberLine: 'By electronic vote: for 2, against 1, abstaining 1.', regHow: 'By electronic vote', regWhere: 'MCC 12/2026, item 5 · 18 Nov 2026',
        minutes1: 'Decided by electronic vote.', minutes2: 'Vote: for 2, against 1, abstaining 1. Shirin Akter asked that their dissent be recorded. Farhana Rahman abstained. Mahmud Karim: present for the discussion; did not vote.', dissent: true },
      secret: { method: 'Decided by electronic vote, by secret ballot', counts: 'Carried: for 2, against 1, abstaining 1.', names: [], extra: 'A secret ballot names nobody: counts only.',
        recorded: 'Recorded 09:52 by the vote Nasrin Akter closed', memberLine: 'By electronic vote, by secret ballot: for 2, against 1, abstaining 1.', regHow: 'By electronic vote (secret ballot)', regWhere: 'MCC 12/2026, item 5 · 18 Nov 2026',
        minutes1: 'Decided by electronic vote, by secret ballot.', minutes2: 'Vote: for 2, against 1, abstaining 1.', dissent: false },
      casting: { method: 'Decided by electronic vote (open ballot)', counts: 'Carried: for 2, against 2, on the chair’s casting vote.', names: ['Shirin Akter voted against (dissent).', 'Farhana Rahman voted against (dissent).'], extra: 'The votes being equal, the chair gave a casting vote for the motion. The casting vote is not added to the counts.',
        recorded: 'Recorded 09:55 when Abdul Kader gave the casting vote', memberLine: 'By electronic vote: for 2, against 2; the chair gave a casting vote for the motion.', regHow: 'By electronic vote', regWhere: 'MCC 12/2026, item 5 · 18 Nov 2026',
        minutes1: 'Decided by electronic vote.', minutes2: 'Vote: for 2, against 2. The votes being equal, the chair gave a casting vote for the motion.', dissent: true },
      circulation: { method: 'Decided by circulation (MCC C3/2026)', counts: 'Carried: for 4, against 0, abstaining 1. 3 of the 5 eligible in office were needed.', names: ['Rafiq Chowdhury abstained.'], extra: 'Recorded at the close, for the secretary who circulated it. No quorum snapshot: nobody meets.',
        recorded: 'Recorded 26 Nov 2026, 17:00 when the circulation closed', memberLine: 'By circulation (MCC C3/2026): for 4, against 0, abstaining 1.', regHow: 'By circulation (MCC C3/2026)', regWhere: 'MCC C3/2026, item 1 · 26 Nov 2026',
        minutes1: 'Decided by circulation, MCC C3/2026.', minutes2: 'Vote: for 4, against 0, abstaining 1. Rafiq Chowdhury abstained.', dissent: false } };
    const k = K[kk] || K.open;
""" + dialogs_js(B6_DIALOGS) + r"""    const vals = Object.assign(base, { w: w,
      dv: Object.assign({}, k, { hasNames: k.names.length > 0, hasExtra: !!k.extra, hasDissent: k.dissent, circ: kk === 'circulation' }),
      dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => {}, ro: false });
"""
B6_PROPS = ('"viewer":{"editor":"enum","options":["secretary","member"],"default":"secretary"},"kind":{"editor":"enum","options":["open","secret","casting","circulation"],"default":"open"},' + dlg_props(B6_DIALOGS))

# ================================================================ B7: stays but does not vote (declarations)
STAY = 'I ask the chair to let me stay for the discussion without voting.'
def d_declare(phone):
    opts = ['I will leave the room for this item. <span style="color: var(--muted-fg)">(recommended)</span>', 'I ask the chair to decide whether I may take part.', STAY]
    hints = ['You will not receive its papers or take part in its decision.', 'Until the chair decides, the papers are withheld from you.', 'The chair decides. If they agree, you keep the papers and stay for the discussion, but you do not vote. Until then, the papers are withheld from you.']
    rows = ''.join(f'<label style="display: flex; align-items: flex-start; gap: 10px; font-size: 14px; {"min-height: 44px; " if phone else ""}cursor: pointer"><input type="radio" name="dc-do"{" checked" if i == 2 else ""} style="margin: 3px 0 0; width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--primary)">'
                   f'<span style="display: flex; flex-direction: column; gap: 2px"><span>{o}</span><span style="font-size: 12px; color: var(--muted-fg)">{hn}</span></span></label>' for i, (o, hn) in enumerate(zip(opts, hints)))
    return '\n'.join([muted('Tell the committee about any interest that could affect, or seem to affect, your judgement on this item. For example: you, a family member or a close associate works for, owns part of, or lends to a company in this item.', 14),
                      F('What is your interest?', area('My son works in the treasury team of Meghna Agro Industries.', phone, rows=3), phone, req=True, hint='Only the secretaries, the chair and auditors see this.', err=('declare_nature', 'Please say what your interest is.')),
                      f'<fieldset style="margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 10px"><legend style="margin-bottom: 8px; padding: 0; font-size: 14px; font-weight: 500">What would you like to do?</legend>{rows}</fieldset>'])
def d_mine(phone):
    a = ('<span style="font-size: 14px">Declared on 17 Nov 2026, by you in the app.</span><span style="font-size: 14px">“My son works in the treasury team of Meghna Agro Industries.”</span>')
    awaiting = (f'<strong style="font-size: 14px; font-weight: 600">You chose: {STAY}</strong>' + callout(t('Waiting for the chair’s decision. The papers are withheld until then.'), 'warn', 'clock')
                + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("I will leave the room instead", "noop", phone)}{quiet_danger("Withdraw this declaration", "noop", phone)}</div>')
    taking = ('<strong style="font-size: 14px; font-weight: 600">On 17 Nov 2026 the chair decided that you may take part.</strong>'
              + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("Stay without voting instead", "noop", phone)}{btn("I will leave the room instead", "noop", phone)}{quiet_danger("Withdraw this declaration", "noop", phone)}</div>'
              + muted('“Stay without voting instead” applies at once: it only narrows what you do, so the chair is not asked again. You keep the papers and do not vote on this item.', 12))
    nv = ('<strong style="font-size: 14px; font-weight: 600">On 17 Nov 2026 the chair decided that you may stay for the discussion but not vote.</strong>'
          + t('You declared an interest. You stay for the discussion of this item, but you do not vote on it.', 13, 'var(--text-2)')
          + f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{btn("I will leave the room instead", "noop", phone)}{quiet_danger("Withdraw this declaration", "noop", phone)}</div>')
    return a + sec('mine.awaiting', awaiting) + sec('mine.takingPart', taking) + sec('mine.notVoting', nv)
def d_ruling(phone):
    box = ('<div style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 8px; background: var(--subtle); font-size: 14px"><strong style="font-weight: 600">Mahmud Karim, item 5</strong>'
           '<span>“My son works in the treasury team of Meghna Agro Industries.”</span><span>Declared on 17 Nov 2026.</span>'
           '<span>Mahmud Karim asks to stay for the discussion without voting. Until you decide, the papers are withheld from them.</span></div>')
    return '\n'.join([box, radios('The decision', 'rl-dec', ['They may take part', 'They may stay for the discussion but not vote', 'They should leave the room'], 1, phone),
                      F('Note', area('', phone, rows=2), phone, opt=True)])
def d_record_ruling(phone):
    return '\n'.join(['<span style="font-size: 14px">The decision is Abdul Kader’s.</span>',
                      radios('The decision', 'rr-dec', ['They may take part', 'They may stay for the discussion but not vote', 'They should leave the room'], 1, phone),
                      radios('How it was given', 'rr-how', ['At the meeting', 'In person', 'By email', 'By phone'], 0, phone), F('Note', area('', phone, rows=2), phone, opt=True)])
def d_record_decl(phone):
    return '\n'.join([F('Member', sel(['Mahmud Karim', 'Abdul Kader', 'Farhana Rahman', 'Karim Reza', 'Rashed Khan', 'Shirin Akter', 'Tasnim Ahmed'], phone, 0), phone, req=True, err=('recordDecl_member', 'Please choose who made the declaration.')),
                      F('Item', sel(['5 Credit line renewal for Meghna Agro', '5.1 Security cover after the revaluation', '6 Restructuring: Jamuna Steel Mills'], phone, 0), phone, req=True, err=('recordDecl_item', 'Please choose the item.')),
                      F('Their interest', area('His son works in the treasury team of Meghna Agro Industries.', phone, rows=3), phone, req=True, err=('recordDecl_nature', 'Please say what their interest is.')),
                      radios('How it was made', 'rd-how', ['At the meeting', 'In person', 'By email', 'By phone'], 0, phone),
                      F('Note', inp('', phone), phone, opt=True, hint='For example: email of 8 December.'),
                      radios('What they will do', 'rd-do', ['Leave the room for this item', 'Ask the chair to decide', 'Ask to stay for the discussion without voting'], 2, phone)])
B7_DIALOGS = {
    'declare': dict(title='Declare an interest — 5 Credit line renewal for Meghna Agro', lead='', body=d_declare, ok='Declare', wide=True, req=['nature'], refuse='You have already declared an interest in this item. Use “My declaration” on the item to change or withdraw it.', toast='Thank you. The chair has been asked to decide. Until then, you will not see this item’s papers.'),
    'myDeclaration': dict(title='Your declaration — 5 Credit line renewal for Meghna Agro', lead='', body=d_mine, ok='Close', solo=True, wide=True),
    'ruling': dict(title='A declaration for 18 November — your decision is needed', lead='', body=d_ruling, ok='Decide', wide=True, refuse='Nobody decides on their own declaration. When the chair declared, the vice-chair decides.', toast='Mahmud Karim may stay for the discussion but not vote. They have been told.'),
    'recordRuling': dict(title='Record the chair’s decision — Mahmud Karim, item 5', lead='For a decision the chair gave by email, by phone or in person. It is recorded as theirs, with your name as the one who entered it.', body=d_record_ruling, ok='Record', wide=True, toast='Recorded. Mahmud Karim has been told.'),
    'recordDecl': dict(title='Record a declaration of interest', lead='For a declaration someone made to you: at the meeting, in person, by email or by phone. They will be told that it was recorded.', body=d_record_decl, ok='Record', wide=True, req=['member', 'item', 'nature'], refuse='This person already has a declaration on this item. Find it in the list to change or withdraw it.', toast='Recorded. Mahmud Karim has been told.'),
}
def b7_page(phone):
    head = meeting_header(phone, pill('Scheduled', 'ok'))
    # the member: item 5 with Declare an interest and the line for their declaration
    mine_line = (sec('mine.awaiting', t('You asked to stay for the discussion without voting. Waiting for the chair’s decision; the papers are withheld until then.', 13, 'var(--text-2)'))
                 + sec('mine.takingPart', t('The chair decided that you may take part.', 13, 'var(--text-2)'))
                 + sec('mine.notVoting', t('You declared an interest. You stay for the discussion of this item, but you do not vote on it.', 13, 'var(--text-2)')))
    member = scard('Credit proposals', fcol(frow(f'<h4 style="margin: 0; font-size: 15px; font-weight: 600"><span style="display: inline-block; min-width: 20px; color: var(--muted-fg); font-weight: 500">5</span>Credit line renewal for Meghna Agro</h4>',
                                                 frow(btn('My declaration', 'op.myDeclaration', phone, 'ghost'), btn('Declare an interest', 'op.declare', phone, 'ghost'), gap=4), between=True),
                                            frow(pill('For decision', 'info'), t('Presenter: Imran Hossain', 13, 'var(--text-2)'), gap=6), mine_line, gap=8), phone, muted('09:25–10:10', 13))
    # the officers: the Declarations tab's card for item 5
    state_pill = sec('r.waiting', pill('Waiting for a decision', 'danger')) + sec('r.decided', pill('Staying, not voting', 'neutral'))
    decl = (frow(frow(t('Mahmud Karim', 14, 'var(--fg)', 500), state_pill, gap=8), sec('v.secretary', quiet_danger('Withdraw', 'noop', phone, 'Withdraw the declaration')), between=True)
            + muted('Declared in the app, 17 Nov 2026 · asks to stay for the discussion without voting', 12)
            + '<blockquote style="margin: 0; padding: 8px 12px; border-inline-start: 3px solid var(--border-strong, var(--border)); border-radius: 0 6px 6px 0; background: var(--subtle); font-size: 14px">“My son works in the treasury team of Meghna Agro Industries.”</blockquote>'
            + sec('r.waiting', sec('v.chair', callout(frow(t('Waiting for your decision.'), btn('Decide', 'op.ruling', phone, 'primary'), between=True), 'warn', 'clock'))
                  + sec('v.secretary', callout(frow(t('Waiting for Abdul Kader to decide.'), btn('Record the chair’s decision', 'op.recordRuling', phone, 'primary'), between=True), 'warn', 'clock')))
            + sec('r.decided', t('Abdul Kader decided: may stay for the discussion but not vote, 17 Nov 2026.', 13, 'var(--text-2)')))
    officers = (frow(h2('Declarations of interest'), sec('v.secretary', btn('Record a declaration', 'op.recordDecl', phone, 'outline', 'plus')), between=True)
                + scard('5 Credit line renewal for Meghna Agro', decl, phone, muted('1 declaration', 12)))
    tabs = static_tabs(['Agenda', 'Invitations and replies', 'Declarations'], 'Declarations', phone)
    return fcol(head, new_line('B7'), sec('v.member', frow(h2('Agenda'), muted('Revision 2 · 9 items', 13), between=True) + member), sec('v.officer', tabs + officers), gap=16)
B7_JS = r"""
    const vk = this.props.viewer || 'member'; const v = { member: vk === 'member', chair: vk === 'chair', secretary: vk === 'secretary' }; v.officer = v.chair || v.secretary;
    const mk = this.props.mine || 'awaiting'; const mine = { awaiting: mk === 'awaiting', takingPart: mk === 'takingPart', notVoting: mk === 'notVoting' };
    const rk = st.ruled !== undefined ? 'decided' : (this.props.ruled ? 'decided' : 'waiting'); const r = { waiting: rk === 'waiting', decided: rk === 'decided' };
""" + dialogs_js(B7_DIALOGS) + r"""    sb.ruling = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (err === 'required' || err === 'refused') { this.setState({ err: err }); return; } this.setState({ dlg: '', err: 'none', ruled: true, toast: 'Mahmud Karim may stay for the discussion but not vote. They have been told.' }); };
    sb.recordRuling = sb.ruling;
    const vals = Object.assign(base, { v: v, mine: mine, r: r, dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => {}, ro: false });
"""
B7_PROPS = ('"viewer":{"editor":"enum","options":["member","chair","secretary"],"default":"member"},"mine":{"editor":"enum","options":["awaiting","takingPart","notVoting"],"default":"awaiting"},'
            '"ruled":{"editor":"boolean","default":false},' + dlg_props(B7_DIALOGS))

# ================================================================ B1: the committee type's Voting tab (administrator's shell)
def num(v, phone, aria='', w='88px'):
    return f'<input type="number" value="{v}"{f" aria-label=\"{aria}\"" if aria else ""} style="width: {w}; height: {"44px" if phone else "36px"}; padding: 0 10px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: {"16px" if phone else "14px"}; font-variant-numeric: tabular-nums">'
V5 = lambda new, old: sec('c.v5', new) + sec('c.old', old)
THRESH = ['More than half', 'Two thirds', 'All', 'A fraction', 'At least a number']
def rule_row(label, ctl, hint=''):
    return (f'<div style="display: grid; grid-template-columns: minmax(0, 170px) 1fr; gap: 8px 12px; padding: 12px 0; border-top: 1px solid var(--hover)"><span style="font-size: 14px; font-weight: 500">{label}</span>'
            f'<div style="display: flex; flex-direction: column; gap: 6px; min-width: 0">{ctl}' + (muted(hint, 12) if hint else '') + '</div></div>')
def rule_row_phone(label, ctl, hint=''):
    return f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 0; border-top: 1px solid var(--hover)"><span style="font-size: 14px; font-weight: 500">{label}</span>{ctl}' + (muted(hint, 12) if hint else '') + '</div>'
def pselect(options, phone, s=0, w='200px', aria=''):
    o = ''.join(f'<option{" selected" if i == s else ""}>{x}</option>' for i, x in enumerate(options))
    return (f'<span style="position: relative; display: inline-flex; align-items: center; width: {"100%" if phone else w}"><select{f" aria-label=\"{aria}\"" if aria else ""} style="width: 100%; height: {"44px" if phone else "36px"}; padding: 0 30px 0 10px; box-sizing: border-box; appearance: none; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); font-family: inherit; font-size: {"16px" if phone else "14px"}">{o}</select>'
            + svg(I['chev'], 14, ' style="position: absolute; right: 10px; color: var(--muted-fg); pointer-events: none"') + '</span>')
def rcheck(label, on, phone, hint=''):
    return (f'<label style="display: flex; align-items: flex-start; gap: 10px; font-size: 14px; {"min-height: 44px; " if phone else ""}cursor: pointer"><input type="checkbox"{" checked" if on else ""} style="margin: 2px 0 0; width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--primary)">'
            f'<span style="display: flex; flex-direction: column; gap: 2px"><span>{label}</span>' + (f'<span style="font-size: 12px; color: var(--muted-fg)">{hint}</span>' if hint else '') + '</span></label>')
def rradios(name, options, s, phone):
    return ''.join(f'<label style="display: flex; align-items: center; gap: 8px; font-size: 14px; {"min-height: 40px" if phone else ""}"><input type="radio" name="{name}"{" checked" if i == s else ""} style="margin: 0; accent-color: var(--primary)">{o}</label>' for i, o in enumerate(options))
def echo(words, example):
    return (f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 8px; background: var(--subtle)">'
            f'<span style="font-size: 12px; font-weight: 600; color: var(--text-2)">In words</span><p aria-live="polite" style="margin: 0; font-size: 14px; line-height: 21px">{words}</p>'
            f'<span style="font-size: 12px; font-weight: 600; color: var(--text-2)">Example</span><p style="margin: 0; font-size: 14px; line-height: 21px">{example}</p></div>')
def vsection(title, lead_, body, first=False):
    return (f'<section style="display: flex; flex-direction: column; gap: 8px; {"" if first else "padding-top: 18px; border-top: 1px solid var(--border)"}">{h2(title)}' + (muted(lead_, 13) if lead_ else '') + body + '</section>')
def t_voting(phone):
    rr = rule_row_phone if phone else rule_row
    of_meet = ['the votes cast', 'the eligible members present', 'the eligible members in office']
    threshold = lambda name, s=0, of=of_meet, os=0: (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{pselect(THRESH, phone, s, "190px", "Threshold")}<span style="font-size: 14px">of</span>{pselect(of, phone, os, "260px", "Counted out of")}</div>')
    errs = sec('problems', '<span style="font-size: 12px; color: var(--danger-fg)">Between 1/10 and 1/1.</span>')
    meet = vsection('In meetings', 'Votes taken during a meeting, on an item the secretary opens a vote on.',
        rr('Carried by', threshold('m'), 'A fraction is between 1/10 and 1/1; a number between 1 and 100.')
        + rr('Abstentions', rcheck('Count abstentions in the votes cast', False, phone, 'Off: an abstention is neither for nor against.'))
        + rr('On a tie', V5(rradios('m-tie5', ['Not carried', 'The chair has a casting vote'], 1, phone), rradios('m-tie4', ['Not carried', 'The chair has a casting vote'], 0, phone)),
             'The casting vote goes to the chair if they may vote on the item, otherwise to the vice-chair; with neither, a tie is not carried.')
        + rr('Confirming it is you', rcheck('Voting needs a fresh second factor', True, phone, 'Members enter their authenticator code if they have not in the last 30 minutes. A casting vote, and a vote recorded for someone else, always ask for it.'))
        + rr('For someone else', rcheck('Secretaries may record a member’s vote (open ballots)', True, phone, 'For a vote given by show of hands, on paper, by phone or by email. The member is told.'))
        + echo('Carried when more than half of the votes cast are For; abstentions are not counted. ' + V5('On a tie, the chair has a casting vote.', 'A tie is not carried.'),
               '7 present: 4 for, 2 against, 1 abstains → carried (4 of 6 votes cast needed). 3 for, 3 against → ' + V5('tied: the chair gives a casting vote.', 'tied: not carried.')))
    between = vsection('Between meetings', 'Circulations: members read the papers and vote by a deadline. Never a casting vote, and the base is never “present”.',
        rr('Forms allowed', rcheck('Circular resolutions allowed', True, phone) + rcheck('Approvals between meetings allowed', True, phone))
        + rr('Carried by', threshold('c', 0, ['the votes cast', 'the eligible members in office'], 1) + errs)
        + rr('Responses needed', f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{pselect(["More than half", "A fraction", "At least a number"], phone, 0, "190px", "Responses needed")}<span style="font-size: 14px">of the eligible members in office, never fewer than</span>{num(1, phone, "Never fewer than", "72px")}</div>',
             'Fewer responses than this and there is no decision. 1 to 100.')
        + rr('Deadline', f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{V5(num(5, phone, "Days unless changed", "72px"), num(7, phone, "Days unless changed", "72px"))}<span style="font-size: 14px">days unless changed, at most</span>{num(30, phone, "At most", "72px")}<span style="font-size: 14px">days</span></div>'
             + sec('problems', '<span style="font-size: 12px; color: var(--danger-fg)">Not more than the longest deadline.</span>'), '1 to 30 days; the usual deadline is not longer than the longest.')
        + rr('Reminder', f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">{num(24, phone, "Hours before the deadline", "72px")}<span style="font-size: 14px">hours before the deadline</span></div>', '0 to 168; 0 sends no reminder. The secretary can also remind by hand, at most once an hour.')
        + echo('Carried when more than half of the eligible members in office vote For. More than half of them must respond, and never fewer than 1, or there is no decision.',
               '5 eligible in office: 3 for, 1 against → carried (3 needed). 2 for, 0 against → no decision: 3 responses were needed.'))
    consent = vsection('Written consent', '',
        V5(rcheck('Written consent allowed', True, phone), rcheck('Written consent allowed', False, phone))
        + echo('Carried only when every eligible member in office consents, and they would form a quorum. Nobody abstains. This rule is fixed.', '5 eligible in office: 5 consent → carried. 4 consent, 1 does not → not carried.'))
    secret_ = vsection('Secret ballot', 'The secretary chooses it for each vote, when the type allows it.',
        V5(rradios('s5', ['Never', 'Allowed'], 1, phone), rradios('s4', ['Never', 'Allowed'], 0, phone))
        + muted('Only the counts are shown, during and after the vote, and the decision names nobody. Nobody can record a vote for someone else. With fewer than 3 voters the secretary is warned: the result can show how each voted.', 12))
    tryit = (f'<aside style="display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: 10px; background: var(--subtle); {"" if phone else "position: sticky; top: 16px"}">'
             + h3('Try it') + muted('Sample numbers only; nothing is saved. The result comes from the server, as the vote will.', 12)
             + F('Rule', pselect(['In meetings', 'Between meetings', 'Written consent'], phone, 0, '100%'), phone)
             + f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">{F("May vote", num(7, phone, w="100%"), phone)}{F("For", num(4, phone, w="100%"), phone)}{F("Against", num(2, phone, w="100%"), phone)}{F("Abstain", num(1, phone, w="100%"), phone)}</div>'
             + f'<div role="status" style="display: flex; gap: 8px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ok-border); background: var(--ok-bg); color: var(--ok-fg); font-size: 13px">{svg(I["check"], 15)}<span><strong style="font-weight: 600">Carried.</strong> 4 for; 4 of 6 votes cast needed.</span></div></aside>')
    form = fcol(meet, between, consent, secret_, gap=18)
    return f'<div style="display: grid; grid-template-columns: {"1fr" if phone else "minmax(0, 1fr) 320px"}; gap: 24px; align-items: start"><div style="{h("fsStyle")}">{form}</div>{tryit}</div>'
CHANGES = [('Votes in meetings: on a tie', 'Not carried', 'The chair has a casting vote'), ('Written consent allowed', 'No', 'Yes'), ('Secret ballot', 'Never', 'Allowed'),
           ('Between meetings: deadline', '7 days unless changed, at most 30 days', '5 days unless changed, at most 30 days')]
def t_changes(phone):
    arrow = f'<span aria-hidden="true" style="color: var(--muted-fg)"> → </span><span style="{SR}">changes to</span>'
    li = ''.join(f'<li style="padding: 10px 14px;{" border-top: 1px solid var(--hover);" if i else ""} font-size: 14px; line-height: 1.5"><strong style="font-weight: 600">{w}:</strong> <span style="color: var(--muted-fg)">{b}</span>{arrow}{a}</li>' for i, (w, b, a) in enumerate(CHANGES))
    return fcol(sec('c.v5', h3('What changes') + muted('What version 5 changes compared with the published version 4.', 13) + f'<ul aria-label="Changes" style="list-style: none; margin: 0; padding: 0; {CARD}">{li}</ul>'
                    + muted('Meetings and circulations already started keep the rule they started with: a vote copies the rule when it opens.', 12)),
                sec('c.old', '<p style="margin: 0; font-size: 14px">No changes.</p>'), gap=10, extra='; max-width: 900px')
VSTATES = {'draft': ('Version 5 · Draft', 'Draft', 'neutral', 'Started by Arif Rahman, 21 Nov 2026'), 'review': ('Version 5 · In review', 'In review', 'warn', 'Submitted by Arif Rahman, 21 Nov 2026, 15:10'),
           'published': ('Version 4 · Published', 'Published', 'ok', 'Published 9 Nov 2026 by Nusrat Jahan')}
def b1_page(phone):
    head = title_block('Management committee <span style="font-weight: 400; color: var(--muted-fg)">MGMT</span>', '', phone, sec('v.manager', sec('s.published', btn('New draft', 'noop', phone))), pill('Active', 'ok'), back=('Back to Committee types', 'CommitteeTypes' + P(phone) + '.dc.html'))
    picker_ = ''.join(sec('s.' + k, f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px"><span style="{"width: 100%" if phone else "width: 230px"}">{pselect([l, "Version 4 · Published", "Version 3 · Retired"] if k != "published" else [l, "Version 3 · Retired"], phone, 0, "230px", "Version")}</span>'
                      f'{pill(b, tone)}{muted(line_, 13)}</div>') for k, (l, b, tone, line_) in VSTATES.items())
    lines = (sec('c.open', t('Changes apply to every committee of this type from its next vote: a vote keeps the rule it opened with.', 13, 'var(--text-2)'))
             + sec('c.readOnly', callout(t('Only a draft can be changed. Start a new draft to change this type.'), 'muted', 'lock')))
    tabs = tab_strip('Parts of the committee type', phone)
    others = sec('t.other', callout(t('This tab is as on the committee type board.'), 'muted', 'info'))
    body = sec('t.voting', t_voting(phone)) + sec('t.changes', t_changes(phone)) + others
    problems = sec('problems', '<div role="alert" style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--danger-border); border-radius: 8px; background: var(--danger-bg); color: var(--danger-fg); font-size: 13px"><strong style="font-weight: 600">Fix these before saving:</strong>'
                   '<ul style="margin: 0; padding-left: 18px"><li>Between meetings, carried by: between 1/10 and 1/1.</li><li>Deadline: not more than the longest deadline.</li></ul></div>')
    bar_ = (f'<div style="position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; padding: 12px {"0" if phone else "16px"}; border-top: 1px solid var(--border); background: var(--bg)">'
            + sec('c.editable', sec('unsaved', muted('Unsaved changes. Save before submitting.', 13)) + btn('Save', 'saved', phone) + btn('Submit for review', 'op.submit', phone, 'primary'))
            + sec('c.reviewer', f'<span style="flex: 1; min-width: 220px">{area("", phone, rows=1, ph="Remark (required to send it back)")}</span>' + btn('Send back', 'noop', phone) + btn('Approve and publish', 'op.stepUp', phone, 'primary'))
            + '</div>')
    return fcol(head, new_line('B1'), picker_, lines, problems, tabs, body, bar_, gap=14)
B1_DIALOGS = {'submit': dict(title='Submit version 5 for review?', lead='A second administrator reviews it. It applies from each committee’s next vote once it is published.', body=lambda phone: '', ok='Submit for review', refuse='Save your changes first.', toast='Submitted for review.'),
              'stepUp': dict(STEP_UP, refuse='Someone other than the submitter has to review it.', toast='Version 5 is published.')}
B1_JS = r"""
    const viewer = this.props.viewer || 'manager'; const v = { manager: viewer === 'manager', approver: viewer === 'approver' };
    const vk = this.props.version || 'draft'; const s = {}; ['draft', 'review', 'published'].forEach((k) => { s[k] = k === vk; });
    const editable = s.draft && v.manager, reviewer = s.review && v.approver;
    const c = { editable: editable, reviewer: reviewer, readOnly: !editable && !reviewer, open: s.draft || s.review, v5: s.draft || s.review, old: s.published };
    const TABDEFS = [['policy', 'Policy'], ['quorum', 'Quorum'], ['outcomes', 'Outcomes'], ['voting', 'Voting'], ['terms', 'Terms'], ['agenda', 'Agenda'], ['meetings', 'Meetings'], ['minutes', 'Minutes'], ['actions', 'Actions'], ['changes', c.v5 ? 'Changes (4)' : 'Changes']];
    const tp = this.props.tab && this.props.tab !== 'auto' ? this.props.tab : ''; const tab = st.tab || tp || (reviewer ? 'changes' : 'voting');
    const t = { voting: tab === 'voting', changes: tab === 'changes' }; t.other = !t.voting && !t.changes;
    const unsaved = editable && (st.unsaved !== undefined ? st.unsaved : !!this.props.unsaved);
""" + dialogs_js(B1_DIALOGS) + r"""    const vals = Object.assign(base, { v: v, s: s, c: c, t: t, tabs: mkTabs(TABDEFS, tab, 'tab'), unsaved: unsaved, problems: editable && !!this.props.problems,
      saved: () => this.setState({ unsaved: false, toast: 'Saved.' }), fsStyle: editable ? '' : 'pointer-events: none; opacity: 0.75', ro: !editable,
      dg: dg, op: op, sb: sb, al: al, fe: fe, noop: () => {} });
"""
B1_PROPS = ('"viewer":{"editor":"enum","options":["manager","approver"],"default":"manager"},"version":{"editor":"enum","options":["draft","review","published"],"default":"draft"},'
            '"tab":{"editor":"enum","options":["auto","voting","changes"],"default":"auto"},"unsaved":{"editor":"boolean","default":false},"problems":{"editor":"boolean","default":false},' + dlg_props(B1_DIALOGS))

# ================================================================ B8 (Phase 5 E07, design §9 L1, L2, L5): the item in progress, moved and followed live
LIVE_ITEMS = [(it[0], it[1], it[2], it[4]) for it in TOP]
def live_status(phone):
    dot = '<span aria-hidden="true" style="width: 8px; height: 8px; border-radius: 50%; background: var(--ok-fg); flex-shrink: 0"></span>'
    on = f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500; color: var(--ok-fg)">{dot}Live</span>'
    poll = f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted-fg)">{svg(I["clock"], 14)}Updates every 15 seconds</span>'
    return f'<span role="status" style="display: inline-flex">{sec("lv.on", on)}{sec("lv.poll", poll)}</span>'
def presenter_strip(phone):
    nav = (f'<div style="display: flex; gap: 8px{"; width: 100%" if phone else ""}">'
           + btn('Previous item', 'prevItem', phone, 'outline', extra='; flex: 1' if phone else '') + btn('Next item', 'nextItem', phone, 'primary', extra='; flex: 1' if phone else '') + '</div>')
    txt = fcol(t(f'Now: item {h("now.num")} — {h("now.title")}', 15, 'var(--fg)', 600), muted(h('now.by'), 12), gap=2)
    return (f'<section aria-label="The item in progress" style="position: sticky; top: {"-16px" if phone else "0"}; z-index: 3; display: flex; {"flex-direction: column; align-items: stretch" if phone else "align-items: center; justify-content: space-between"}; gap: 10px 16px; '
            f'padding: 12px 16px; border: 1px solid var(--info-border); border-radius: 10px; background: var(--card); box-shadow: 0 4px 12px rgba(0,0,0,0.06)">{txt}{nav}</section>')
def live_rows(phone):
    now_b = f'<span style="{CHIP}gap: 5px; border: 1px solid var(--primary); background: var(--primary); color: var(--primary-fg)"><span aria-hidden="true" style="width: 6px; height: 6px; border-radius: 50%; background: currentColor"></span>Now</span>'
    title = f'<h4 style="margin: 0; font-size: 15px; line-height: 22px; font-weight: 600"><span style="display: inline-block; min-width: 20px; color: var(--muted-fg); font-weight: 500">{h("it.num")}</span>{h("it.title")}</h4>'
    head = frow(title, sec('it.now', now_b), gap=8)
    make = sec('it.showMake', btn('Make this the current item', 'it.make', phone, 'ghost', aria='Make item {{it.num}} the current item'))
    rec = sec('it.rec', callout(strong('This item is in progress now.') + t('You will be asked to leave the room for this item. Its papers are not shown to you.', 13, 'var(--text-2)'), 'warn', 'tri'))
    body = fcol(frow(head, make, between=True), muted(h('it.purpose'), 13), rec, gap=6)
    when = f'<span style="font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums">{h("it.time")}</span>'
    li = (f'<li aria-current="{h("it.aria")}" style="display: grid; grid-template-columns: {"1fr" if phone else "56px 1fr"}; gap: {"6px" if phone else "16px"}; padding: 14px 16px; border-top: 1px solid var(--hover); {h("it.bg")}">'
          + ('' if phone else when) + body + '</li>')
    return f'<ol style="list-style: none; margin: -1px 0 0; padding: 0"><sc-for list="{h("rows")}" as="it" hint-placeholder-count="5">{li}</sc-for></ol>'
def follow_chip(phone):
    return (f'<div style="position: sticky; bottom: {"0" if phone else "16px"}; z-index: 3; display: flex; justify-content: center; pointer-events: none">'
            f'<div style="pointer-events: auto; display: inline-flex; align-items: center; gap: 10px; padding: 6px 6px 6px 14px; border-radius: 999px; background: var(--fg); color: var(--bg); box-shadow: 0 6px 20px rgba(0,0,0,0.2); font-size: 14px">'
            f'<span>Now: item {h("now.num")}</span><span aria-hidden="true">·</span>'
            f'<button type="button" onClick="{h("goToIt")}" style="height: {"44px" if phone else "30px"}; padding: 0 12px; border: 0; border-radius: 999px; background: var(--bg); color: var(--fg); font-size: 13px; font-weight: 600; cursor: pointer">Go to it</button></div></div>')
def b8_page(phone):
    head = meeting_header(phone, pill('In progress', 'warn'), live_status(phone))
    stale = sec('stale', callout(strong(h('staleHead')) + t(f'Your move was not made. The strip shows item {h("now.num")}.', 13, 'var(--text-2)'), 'warn', 'info', role='alert'))
    who = sec('v.chair', muted('You chair this meeting and are recorded as present, so you move the item in progress; so do the secretaries.', 12))
    officer = sec('v.officer', fcol(presenter_strip(phone), stale, who, gap=8))
    follow = sec('v.follower', panel(frow(rcheck_follow(phone), muted('The page moves to the item in progress. It stops when you scroll or open a paper.', 12), between=True), phone, 6))
    sr = f'<p role="status" aria-live="polite" style="{SR}; margin: 0">Now: item {h("now.num")}, {h("now.title")}</p>'
    agenda = scard('Agenda', live_rows(phone), phone, muted('Revision 2 · 9 items · 09:00–10:30', 13), pad=False)
    chip = sec('chip', follow_chip(phone))
    return fcol(head, new_line('B8', 'E07'), officer, follow, sr, agenda, chip, gap=14)
def rcheck_follow(phone):
    return (f'<label style="display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 500; {"min-height: 44px; " if phone else ""}cursor: pointer">'
            f'<input type="checkbox" role="switch" checked="{h("following")}" onChange="{h("toggleFollow")}" style="margin: 0; width: 16px; height: 16px; accent-color: var(--primary)">Follow the meeting</label>')
B8_JS = r"""
    const ITEMS = """ + json.dumps(LIVE_ITEMS, ensure_ascii=False) + r""";
    const vk = this.props.viewer || 'secretary'; const v = { secretary: vk === 'secretary', chair: vk === 'chair', member: vk === 'member', recused: vk === 'recused' };
    v.officer = v.secretary || v.chair; v.follower = v.member || v.recused;
    const lk = this.props.live || 'live'; const lv = { on: lk === 'live', poll: lk === 'polling' };
    const stale = v.officer && (st.stale !== undefined ? st.stale : !!this.props.stale);
    const paused = v.follower && (st.paused !== undefined ? st.paused : (this.props.follow || 'following') === 'paused');
    const cur = st.cur || (stale || paused ? '6' : '5');
    const idx = Math.max(0, ITEMS.findIndex((x) => x[0] === cur)); const it = ITEMS[idx];
    const by = st.mine ? 'Moved by you, just now' : (cur === '6' ? 'Moved by the chair, 09:57' : 'Moved by Nasrin Akter, 09:25');
    const move = (n) => this.setState({ cur: n, mine: true, stale: false });
    const rows = ITEMS.map(([n, ti, tm, pu]) => ({ num: n, title: ti, time: tm, purpose: pu, now: n === cur, aria: n === cur ? 'step' : 'false',
      bg: n === cur ? 'background: var(--info-bg)' : '', showMake: v.officer && n !== cur, make: () => move(n), rec: v.recused && n === '5' && n === cur }));
    const vals = Object.assign(base, { v: v, lv: lv, rows: rows, stale: stale, chip: paused,
      staleHead: v.chair ? 'Nasrin Akter, the secretary, moved to item 6.' : 'The chair moved to item 6.',
      now: { num: it[0], title: it[1], by: by }, following: !paused,
      prevItem: () => { if (idx > 0) move(ITEMS[idx - 1][0]); }, nextItem: () => { if (idx < ITEMS.length - 1) move(ITEMS[idx + 1][0]); },
      toggleFollow: () => this.setState({ paused: !paused }), goToIt: () => this.setState({ paused: false }), noop: () => {}, ro: false });
"""
B8_PROPS = ('"viewer":{"editor":"enum","options":["secretary","chair","member","recused"],"default":"secretary"},"live":{"editor":"enum","options":["live","polling"],"default":"live"},'
            '"stale":{"editor":"boolean","default":false},"follow":{"editor":"enum","options":["following","paused"],"default":"following"},')

# ================================================================ build
BOARDS = [  # name, title on the canvas, desktop height, title note key
    ('VotingPolicy', 'Voting: the committee type’s Voting tab (B1)', 2200, 'vtPolicyTitle'),
    ('VotePanel', 'Voting: the secretary’s vote panel in the meeting (B2)', 1300, 'vtPanelTitle'),
    ('VoteMember', 'Voting: a member votes in the meeting (B3)', 1200, 'vtMemberTitle'),
    ('LiveMeeting', 'Live meeting: the item in progress, moved and followed (E07, B8)', 1100, 'vtLiveTitle'),
    ('VotesWaiting', 'Voting: votes waiting for you (B4)', 900, 'vtWaitingTitle'),
    ('Circulation', 'Voting: a circulation, for a member and the secretary (B4, B5)', 1300, 'vtCircTitle'),
    ('VoteDecision', 'Voting: the result in the decision (B6)', 1200, 'vtDecisionTitle'),
    ('StayNoVote', 'Voting: stays for the discussion, does not vote (B7)', 1000, 'vtStayTitle'),
]
NOTE = (
    'Voting (Phase 5 E05) and the live meeting (E07): what is designed here, for the owner’s review before it is built\n\n'
    '• B1 VotingPolicy: the committee type’s new Voting tab (Management committee, draft version 5): in meetings (rule, abstentions, tie, second factor, recording for someone), between meetings (forms, rule, responses needed, deadline, reminder), written consent (fixed rule), secret ballot; “In words”, an example and “Try it”. Tweaks: `viewer`, `version` (draft, review, published), `tab` (voting, changes), `unsaved`, `problems`.\n'
    '• B2 VotePanel: item 5 of MCC 12/2026 on the Decisions tab. Tweaks: `state` (none, prepared, open, tied, closed, cancelled), `secret`, `outcome` (carried, declined, noDecision, casting), `cancelKind` (officer, declared), `quorum`, `fewVoters`; dialogs prepare, close, onBehalf, cancel, stepUp.\n'
    '• B3 VoteMember: the item’s card. Tweaks: `viewer` (member, alternate, chair and each reason a person may not vote: notVoting, steppedOut, notPresent, observer, guest, seatTaken; recused sees no card), `state`, `ballot` (notYet, inApp, onBehalf), `secret`, `fresh` (no step-up), `outcome`. For → “You are voting For” → the authenticator → done.\n'
    '• B8 LiveMeeting (Phase 5 E07, beside B2/B3): the presenter strip (Previous item, Next item, Make this the current item) for the secretaries and the presiding chair; Now, Follow the meeting and the “Go to it” chip for members; the stale-move notice (409 PROGRESS_MOVED); Live or “Updates every 15 seconds”. Tweaks: `viewer` (secretary, chair, member, recused), `live` (live, polling), `stale`, `follow` (following, paused).\n'
    '• B4 VotesWaiting: the card on Meetings (and Home). Tweak `empty`.\n'
    '• B4/B5 Circulation: MCC C3/2026. Tweaks: `viewer` (member, secretary), `stage` (draft, out, ended, withdrawn), `form` (circular, approval, consent), `secret`, `ballot`, `recused`, `noMotion`; dialogs create, motion, circulate, remind, withdraw, confirm, stepUp.\n'
    '• B6 VoteDecision: the locked vote block, Correct (what may change) and where the decision shows. Tweaks: `viewer`, `kind` (open, secret, casting, circulation).\n'
    '• B7 StayNoVote: the third choice in Declare an interest, My declaration, the chair’s ruling, the secretary’s sheets. Tweaks: `viewer` (member, chair, secretary), `mine`, `ruled`, `dialog`.\n'
    '• Questions for the owner are in NOTES.md, “Voting (Phase 5 E05)”. API: as built in E05 T1–T7; one gap noted (a check before circulating).')

if __name__ == '__main__':
    for phone in (False, True):
        sfx = P(phone)
        admin_page(f'VotingPolicy{sfx}.dc.html', 'Management committee · Voting', 'Committee types', f'CommitteeTypes{sfx}.dc.html', phone, b1_page(phone), all_dialogs(B1_DIALOGS, phone), B1_PROPS, B1_JS, 2200)
        page(f'VotePanel{sfx}.dc.html', 'MCC 12/2026 · Vote on item 5', 'Committees', f'Committees{sfx}.dc.html', phone, b2_page(phone), all_dialogs(B2_DIALOGS, phone), B2_PROPS, B2_JS, 1300)
        page(f'VoteMember{sfx}.dc.html', 'MCC 12/2026 · Item 5', 'Committees', f'Committees{sfx}.dc.html', phone, b3_page(phone), all_dialogs(B3_DIALOGS, phone), B3_PROPS, B3_JS, 1200)
        page(f'LiveMeeting{sfx}.dc.html', 'MCC 12/2026 · Live', 'Committees', f'Committees{sfx}.dc.html', phone, b8_page(phone), '', B8_PROPS, B8_JS, 1100)
        page(f'VotesWaiting{sfx}.dc.html', 'Meetings · Votes waiting for you', 'Meetings', f'MyMeetings{sfx}.dc.html', phone, b4_list_page(phone), '', B4_PROPS, B4_JS, 900)
        page(f'Circulation{sfx}.dc.html', 'MCC C3/2026 · Circulation', 'Meetings', f'MyMeetings{sfx}.dc.html', phone, circ_page(phone), all_dialogs(CIRC_DIALOGS, phone), CIRC_PROPS, CIRC_JS, 1300)
        page(f'VoteDecision{sfx}.dc.html', 'MCC 12/2026 · Decision on item 5', 'Committees', f'Committees{sfx}.dc.html', phone, b6_page(phone), all_dialogs(B6_DIALOGS, phone), B6_PROPS, B6_JS, 1200)
        page(f'StayNoVote{sfx}.dc.html', 'MCC 12/2026 · Declarations', 'Committees', f'Committees{sfx}.dc.html', phone, b7_page(phone), all_dialogs(B7_DIALOGS, phone), B7_PROPS, B7_JS, 1000)

    c = proj / 'canvas.json'; d = json.loads(c.read_text())
    last = max(v['y'] + v.get('h', 900) for k, v in d['boards'].items() if v.get('page') == 'committees' and not k.startswith(tuple(b for b, *_ in BOARDS)))
    y0 = last + 360  # rows are 360 apart; a row's title note sits 260 above its boards
    y = canvas_rows(d, 'committees', BOARDS, y0)
    d['notes'].setdefault('votingNote', {'page': 'committees', 'x': 2030, 'y': y0, 'w': 620, 'size': 24, 'fill': 'blue', 'text': ''})
    d['notes']['votingNote']['y'] = y0
    d['notes']['votingNote']['text'] = NOTE
    if 'noteOrder' in d and 'votingNote' not in d['noteOrder']: d['noteOrder'].append('votingNote')
    c.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
    print('ok', y0, y)
