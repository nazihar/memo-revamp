# E09 plan — notes and open questions

Written 2026-12-21 on `phase5/rooms` (from master f3cfab93). Nothing is built. The book lane (E01–E04) and the voting lane (E05, E07) are read from their worktrees; neither is on master. The plan gate is delegated: the lead decides the questions below. **The owner reviews T1's boards before T6 and T7.** T2–T5 are backend and may run before that.

## What I decided
- **A room is a meeting of kind REVIEW** (ADR-0083, research §2 option A), as E05 made a circulation a meeting of kind CIRCULATION. Its documents are agenda papers, so books, watermarked copies, the viewer, print policy, annotations and sharing, recusal and the leak suites apply unchanged. No new annotation anchor kind (ADR-0081's note is amended). The alternative, a module with its own documents, would rebuild most of the book lane.
- **Sign-offs live in a new small module `room`**, on `meeting`'s published `ReviewRooms`, as `voting` sits on `Circulations`.
- **The audience is the invitees** (a new source INVITEE), not the roster. In the paper rule an invitee counts as a member; a room is open to non-officers only while open. Officers keep reading it in every state.
- **One property, `MeetingKind.sits`,** replaces E05's `== CIRCULATION` guards where the feature is meeting-only. T2 lists each guard it changes.
- **Sign-offs are advisory:** no pass rule, no decision, no resolution number, nothing released to the memo. A binding decision still needs a meeting or a circulation.
- **Per matter (agenda item), not per room**, so recusal is exact; a room with one matter looks like one sign-off.
- **Step-up as for votes**, with its own switch on the committee type (`rooms.stepUpToSignOff`, on by default) and ADR-0036's window.
- **Opening needs no chair's agreement** (a room is not the agenda of a sitting). Opening sends the declarations prompt to invitees.
- **Policy on the committee type** (`rooms {maxDays, reminderHours, stepUpToSignOff}`), pinned per room, so nothing differs by code.
- **No first-copy notice for a room** (the opening notice covers it); later versions use room words.
- **No new dependency.** pdfjs-dist (6.5.438) and db-scheduler (17.3.0) have newer releases; not E09's to upgrade.

## Open questions for the lead
1. **Q1 — When can building start?** E09 needs the book lane (copies, viewer, annotations) and the voting lane (`MeetingKind.CIRCULATION`, the guards E09 generalises, `Circulations.withdraw`, the reminder pattern).
   - Options: (a) start after both are on master; (b) start after book only and add the kind column and guards here, then reconcile with voting at merge.
   - Recommendation: **(a).** (b) means two lanes editing the same ~25 guards and the same migration checks; the conflict costs more than the wait. T1 (boards) can start as soon as the E03/E04 viewer boards are on master.
2. **Q2 — Who can be invited?**
   - Options: (a) the committee's members in office only; (b) any active user of the tenant cleared for the room's level, members offered first.
   - Recommendation: **(b).** A credit committee often asks a risk reviewer or a specialist to look at a proposal. Clearance still applies, and everyone invited is asked to sign off.
3. **Q3 — Do invitees keep reading after the room closes?**
   - Options: (a) no: access ends at close, the record stays with the officers; (b) yes, like members of a held meeting.
   - Recommendation: **(a).** "Time-boxed restricted space" is the point of a room; if the matter goes to a meeting, its papers go on that agenda and members read them there. Invitees still see their own sign-offs.
4. **Q4 — Can a sign-off be changed before the close?**
   - Options: (a) final once given (as E05 ballots); (b) a new sign-off supersedes the last until the close, all kept and each notified.
   - Recommendation: **(b).** A sign-off is advisory, and the common case is "comment" followed by "approve" once the question is answered, or a new paper added while the room is open.
5. **Q5 — Who sees other invitees' sign-offs?**
   - Options: (a) officers only (each invitee sees their own); (b) every invitee sees names and choices, officers also the comments.
   - Recommendation: **(a).** Independent review is the point of a credit room; seeing others' approvals invites herding. The owner may prefer (b): ask at the board review (T1 can show both with a tweak).
6. **Q6 — Submissions in rooms.**
   - Options: (a) uploaded papers only; (b) a submission may be placed in a room and goes back to the tray (DEFERRED) when the room closes or is withdrawn.
   - Recommendation: **(b).** The overview's example, a large loan, arrives as a memo submission; E05's withdraw already returns submissions to the tray. If T3 finds the placement rules fight it, fall back to (a) and say so in its log.
7. **Q7 — Rooms in director mode (E08).**
   - Recommendation: E09 provides `/me/review-rooms`; whichever of E08 and E09 is built second adds the "To review" place to director mode. Tell the E08 planner.

## Risks
- **The `sits` refactor touches circulations.** Mitigated by `MeetingKindGuardsIT` (each guard × each kind) and the E05 suites run in T2.
- **Two unmerged lanes underneath.** Their "As built" notes may change before merge; T2 re-reads them after merging master.
- **Board review timing.** T1 needs E03/E04's viewer boards; if they are not on master, T1 draws from the boards lane's branch.

## Lead's decisions (2026-12-21, under the delegated gate)
- **ADR-0083:** a review room is a meeting of kind REVIEW, with advisory sign-offs in a small `room` module. Accepted as the plan's direction (the ADR stays proposed until E09 closes).
- **Q1:** building starts once both the book and the voting lanes are on master. T1 (boards) can start once the E03/E04 viewer boards are reviewed.
- **Q2, Q3, Q4, Q6, Q7:** as recommended. The E08 planner has been told about `/me/review-rooms`.
- **Q5 (who sees other invitees' sign-offs):** officers only for now; asked of the owner at the E09 board review.
- Migration numbers are renumbered at merge; the room policy on the committee type and no chair's agreement to open: accepted.

## Owner's answers at the board review (2026-12-22, all as recommended)
1. **Who sees sign-offs:** the committee's secretaries and chair only; each invitee sees their own.
2. **The withdrawal reason:** shown to the officers only; invitees are told the room was withdrawn, and when.
3. **The words:** "Sign off", with Approve, Comment and Decline; "a sign-off is advice to the committee, not a vote".
4. **Changing a sign-off:** a new one replaces the last until the room closes; the tracker keeps the history.
5. **At the close:** invitees lose the documents and their notes; their sign-offs stay with them and with the officers.
6. **The committee's Review rooms tab:** shown to every member, with the empty state when they have no room.
7. **Who can be invited:** anyone cleared for the room's classification; the committee's members in office are offered first.
8. **Reminders:** one automatic reminder `reminderHours` before the close to invitees with a matter pending; "Remind those pending" works at most once an hour.
