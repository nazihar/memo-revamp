# E09 Review rooms — research

> Step 1 of `AGENTS.md §5`. Lane **rooms** (`phase5/rooms`). Written 2026-12-21. Sources accessed 2026-12-20 (the brief's date for Phase 5 citations).

## 1. Versions and licences
E09 adds no library. It touches these, all already in `docs/dependencies.md`:

| Library | Pinned | Current stable | Licence | Note |
|---|---|---|---|---|
| Apache PDFBox | 3.0.8 | 3.0.8 | Apache-2.0 | The book compiler and copies (E01, E02); E09 changes only the cover's words. [Maven Central](https://repo1.maven.org/maven2/org/apache/pdfbox/pdfbox/maven-metadata.xml) |
| pdfjs-dist | 6.4.299 | 6.5.438 | Apache-2.0 | E03's viewer, reused as is. No upgrade in E09: the book lane pinned it and owns the viewer. [npm](https://registry.npmjs.org/pdfjs-dist/latest) |
| db-scheduler | 16.12.0 | 17.3.0 | Apache-2.0 | The close timer and reminders. A major upgrade is not E09's; for the lead's dependency round. [Maven Central](https://repo1.maven.org/maven2/com/github/kagkarlsson/db-scheduler/maven-metadata.xml) |
| Spring Modulith | 2.1.1 | 2.2.0 | Apache-2.0 | The new `room` module and `verify()`. No upgrade needed. [Maven Central](https://repo1.maven.org/maven2/org/springframework/modulith/spring-modulith-bom/maven-metadata.xml) |

## 2. The question: what is a review room in our model?
A room is a time-boxed, restricted space: a secretary puts documents before named people, they read and annotate them in the secure viewer, and each signs off (approve, comment, decline). Everything the book lane built (books per view, watermarked copies, the viewer, print policy, annotations, recusal) is keyed to a **meeting** and its **agenda revisions**.

### Option A — a room is a meeting of kind REVIEW (as E05 made a circulation a meeting of kind CIRCULATION)
- **+** Reuses, unchanged or nearly: the agenda (one section "For review", items, papers, restrictions, hidden titles, classifications), pinned revisions (a paper added while open is a new revision with "what changed"), the one paper rule (ADR-0061), declarations and recusal with the prompt (ADR-0062), the book, per-member watermarked copies, the viewer, search, print/download policy (ADR-0075, 0078, 0080) and annotations with sharing (ADR-0081: **no new anchor kind**), the copy notices, and the submissions tray (a credit proposal arrives as a memo submission).
- **+** Every existing leak suite covers the room's documents once a room fixture is added.
- **−** Another meeting kind for the meeting-only guards E05 wrote for CIRCULATION (about 25 places: invitations, replies, register, quorum, minutes, analytics, next meetings, lists). Mitigation: one property on the kind (`sits`: ORDINARY and SPECIAL) replaces the `== CIRCULATION` checks.
- **−** The audience is not the committee roster but the invitees: a new audience source (INVITEE) and one branch in `PaperViewers`.
- **−** Needs the voting lane's `MeetingKind.CIRCULATION` work on master first (it adds the kind column and the guards).

### Option B — a new `room` module with its own documents
- **+** No meeting guards; clean words ("room", "document").
- **−** Re-implements: pinned document versions, a paper rule, recusal for rooms, a compile and per-member watermark pipeline (the book's is keyed to `book_meeting`), viewer endpoints, an annotation anchor kind (ADR-0081 foresaw one), notices, and a fresh leak suite. Roughly the book lane again, at three to four times A's size, with a second rule to keep in step.

### Option C — a room is an E05 circulation of form APPROVAL
- **+** Least new code: deadline, eligibility, reminders, the tally.
- **−** A sign-off is not a vote: no pass rule, no resolution number, no decision released to the memo, and "comment" is not a vote choice. Circulations also take the whole committee, not invited people. It would bend ADR-0076.

**Recommendation: A**, with the sign-offs in a small new module `room` that depends on `meeting`'s published API (as `voting` does for circulations). ADR-0083 records it.

## 3. Sign-off practice
- A sign-off is advisory: it records each reviewer's position for the secretary and the record. A binding decision still needs a meeting or a circulation (E05). This keeps ADR-0065's numbered resolutions as the only decisions.
- Per item, because a room can hold several matters and recusal is per item (ADR-0062).

## 4. What leading board portals do (R8)
- **OnBoard** "Voting & Approvals": approvals between meetings tied to the board book, due dates, nudging those who have not responded, locked outcomes with an audit trail. Adopt: deadline, reminders, "Remind now", tied to the documents. <https://www.onboardmeetings.com/board-portal/voting-and-approvals/>
- **Nasdaq Boardvantage** "Approvals & Signatures": directors approve materials or sign with a click. Adopt: approve from the document view. <https://nasdaq.com/solutions/governance/boardvantage/features/approvals-signatures>
- **Diligent Boards**: approvals and votes with comment boxes for feedback; signature workflows notify only those who must act. Adopt: a comment with the sign-off, only invitees asked. <https://diligent.com/features/boards/boards-voting>
- **Azeus Convene** "Workspaces": separate spaces with their own members and restricted documents. Adopt: a room's audience is its invitees only. <https://www.azeusconvene.com/board-portal-glossary/workspaces>
- **Admincontrol**: role-based folder restriction for conflicts of interest; data rooms for due diligence. Do better: our recusal is a declaration that removes access by itself, and room access ends at close. <https://admincontrol.com/en/help/board-management-solution/folder-access-permissions>
- None of the public material shows access that ends by itself when a review closes; we make it the default (log Q3).
