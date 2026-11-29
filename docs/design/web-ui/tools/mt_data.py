"""The sample meeting shared by the meeting boards (tools/meetings.py, agenda.py, minutes.py).

MCC 12/2026 of the Management Credit Committee: Wednesday 18 November 2026, 09:00–10:30 Dhaka time, in person in the
Board room, 7th floor, Head Office. It was first set for Thursday 19 November, 10:00 and moved (so Farhana's earlier yes
is "for the old time"). Revision 2 of the agenda (17 Nov) added the late credit paper CR/2026/0142 with the chair's
agreement. Shirin Akter declared an interest in item 6 and leaves the room for it. Rafiq Chowdhury sends apologies;
his alternate Karim Reza attends. The previous meeting, MCC 11/2026 (5 Nov), has draft minutes out for comments until
20 November, approved by circulation.
"""
NAME = 'Management Credit Committee — MCC 12/2026'
WHEN_LONG = 'Wednesday, 18 November 2026'
TIMES = '09:00–10:30 Dhaka time'
PLACE = 'Board room, 7th floor, Head Office'

# sections: title, consent, members only, new items land here, items
# items: number, title, start, minutes, purpose, presenters, late, resolution sought, papers [(title, pages)], ref, sub, restricted
AGENDA = [
    ('Opening', False, False, False, [
        ('1', 'Welcome and apologies', '09:00', 5, 'For noting', '', '', '', [], '', False, 0),
        ('2', 'Declarations of interest', '09:05', 5, 'For noting', '', '', '', [], '', False, 0),
        ('3', 'Minutes of the last meeting', '09:10', 5, 'For noting', '', '', '', [], '', False, 0),
        ('4', 'Matters arising and actions', '09:15', 10, 'For discussion', 'Nasrin Akter', '', '', [], '', False, 0)]),
    ('Credit proposals', False, False, True, [
        ('5', 'Credit line renewal for Meghna Agro', '09:25', 30, 'For decision', 'Imran Hossain', 'Late paper',
         'Renew the working capital line of BDT 250,000,000 for 12 months, on condition that the security cover is restored to 120%.',
         [('Credit memo CR/2026/0142', 14), ('Valuation report: Meghna Agro warehouse', 4)], 'CR/2026/0142', False, 0),
        ('5.1', 'Security cover after the revaluation', '', 0, 'For discussion', 'Imran Hossain', '', '', [('Revaluation summary', 2)], '', True, 0),
        ('6', 'Restructuring: Jamuna Steel Mills', '09:55', 15, 'For decision', 'Sadia Islam', '',
         'Approve the rescheduling of the term loan over 5 more years, with a 6-month grace period.', [('Credit memo CR/2026/0147', 12)], 'CR/2026/0147', False, 7)]),
    ('For noting', True, False, False, [
        ('7', 'Watch list movements, October', '10:10', 5, 'For noting', 'Shirin Akter', '', '', [('Watch list report, October', 6)], 'RSK/2026/0044', False, 0),
        ('8', 'Large exposures report, October', '10:15', 5, 'For noting', 'Tanvir Ahmed', '', '', [('Large exposures, October', 8)], 'RSK/2026/0045', False, 0)]),
    ('Close', False, False, False, [
        ('9', 'Any other business', '10:20', 10, 'For discussion', '', '', '', [], '', False, 0)]),
]
ITEMS = [it for s in AGENDA for it in s[4]]
TOP = [it for it in ITEMS if not it[10]]
def item_label(it): return f'Item {it[0]} — {it[1]}'
