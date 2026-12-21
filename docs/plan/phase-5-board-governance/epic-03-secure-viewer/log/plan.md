# E03 plan — notes and open questions

Written 2026-12-21 on `phase5/book`, after E02 closed (`log/T05.md` of E02). The plan gate is delegated; the lead decides the questions below. **The owner reviews T1's boards before T5 and T6.**

## What I decided
- **Viewing is E01 and E02's own path:** PDF.js range loading of the member's watermarked copy, with no server-rendered pages (research §2). The measured numbers already meet page 1 (6 ranges, 413 KB on a copy); T7 turns that into a timed P2 check.
- **Search is on the server** over the copy's book text (`book.text`), as a POST so the words never sit in a URL (research §4, threat I3). It is not audited, because the open is; the query is never logged.
- **Print and download only on the reader's own current copy.** Earlier versions and officers' previews of someone's copy are read-only. This keeps one copy code per printed version current and makes the rule simple to say.
- **Members never see a failed copy:** FAILED reads as "being prepared". Officers see the failure on the panel and use Compile again (E02).
- **No new table:** prints and downloads are recorded in the audit only.
- **For E07:** an address (`?copy=mine&item=` or `&page=`) and `useBookViewer().open({item, page})` / `goToItem`. Nothing live.
- **ADR:** the viewer gets its own decision (overview §7 plans ADR-VIEWER-POLICY). It is drafted as `adr-viewer.md` in this folder, with no number taken. Amendments, marked proposed, are written into ADR-0056 (the policy field), ADR-0062 (the members' surfaces) and ADR-0078 (members read their copies; notices on).

## Open questions for the lead
1. **Q1 — The ADR number.** ADR-VIEWER needs the next free number after 0079.
   - Recommendation: assign it now, so T7 moves the draft to `docs/adr/<n>-book-viewer-policy.md` and adds the README row.
2. **Q2 — Upgrade pdfjs-dist 6.4.299 → 6.5.438 in T5?**
   - 6.5.438 (1 Nov, Apache-2.0) fixes destroying a document during a hanging range request, which the idle close does, and errors in the range readers.
   - Options:
     - (a) upgrade in T5, with the register row and the visual baselines;
     - (b) stay on 6.4.299.
   - Recommendation: **(a)**. It has had seven weeks to bake (the register skipped 6.5.x only for the bake period), and its fixes are on our path.
3. **Q3 — How printing works.**
   - Options:
     - (P1) the viewer draws the chosen pages to 150 dpi images and prints them (at most 300 pages a time, recorded first);
     - (P2) the browser's PDF viewer in a frame;
     - (P3) a server-made print file.
   - Recommendation: **P1**. It needs no CSP change, prints the watermarked copy, and is the only option where "print, no download" means something. P2 and P3 hand over a savable PDF.
4. **Q4 — Pinned or current policy.**
   - Options:
     - (a) a meeting follows its pinned committee type version, as minutes and voting do;
     - (b) it follows the version in force today, as actions do.
   - Recommendation: **(a)**. It is predictable and matches what members were told when the book was published. Tightening a type takes effect from the next meeting, which the runbook says.
5. **Q5 — Where the "book ready" notice lands** (E02 left it to E03).
   - Options:
     - (a) the meeting page with the book open (`?copy=mine`); Back returns to the meeting;
     - (b) the meeting page with the card.
   - Recommendation: **(a)**. The notice says the book is ready, and directors should not have to look for it.
6. **Q6 — Where the viewer's idle limit lives.**
   - Options:
     - (a) in the committee type's book policy (default 15 minutes, 5–60, never longer than the session's idle);
     - (b) an organisation security setting beside the session limits;
     - (c) fixed at 15 minutes.
   - Recommendation: **(a)**. One reviewed policy says everything about a committee's books.
7. **Q7 — Overlap with the voting lane.**
   - The book policy copies E05 T1's `voting` plumbing in the same forum files:
     - `ForumTypePolicy`;
     - the version store and controller;
     - the checks and presets;
     - `forum/V10__voting_policy.sql`, so E03's migration is named `V11__book_policy.sql`;
     - the web type editor, and the `CommitteeType` board, where E05 adds a Voting tab and E03 a Board book section.
   - Recommendation: merge the voting lane first; the book lane then takes those files as an add-beside merge. Or the lead may prefer the book lane to merge `phase5/voting`'s T1 commit before T2, so T2 builds on it with no conflict later.
8. **Q8 — The owner's review of the boards.**
   - Recommendation: the lead shows T1's screenshots and the boards on the local preview together with E04's boards, if E04 is planned by then, so the owner reviews the book and annotations in one sitting (overview Q1 names both).

## Risks
- **Raster printing of large ranges is slow on weak machines.** Mitigated by the 300-page cap, progress and Cancel.
- **Firefox before 140 and Safari before 17.2 lack the Custom Highlight API.** Search still moves to the page; the words are simply not marked.
- **The idle close depends on the client.** The session limits stay the boundary (ADR-0023).

## Lead's decisions (2026-12-21, under the delegated gate)
- **Q1:** the viewer ADR is **ADR-0080**. T7 moves the draft into `docs/adr/0080-…` and adds the index row.
- **Q2:** upgrade pdfjs-dist from 6.4.299 to 6.5.438 in T5, as recommended.
- **Q3–Q6:** as recommended: print draws pages to images (300 at a time, recorded first); the policy follows the pinned committee type version; the notice opens the meeting page with `?copy=mine`; the idle limit is in the book policy (default 15 min, 5–60, never longer than the session's).
- **Q7, order:** T2 waits until the voting lane's E05 backend is on master; the book lane then merges master and renumbers its migration. Until then: T1 (boards), T3, T4.
- **Q8:** draw the E03 boards now; E04 is planned meanwhile. If E04's boards are ready by then, the owner reviews both together; E03's review does not wait for them.
- The planner's own choices (search by POST, print and download only on one's own current copy, a failed copy shows as "being prepared", audit only, `?copy=mine&item=`/`&page=` for E07/E08) are accepted.

## Owner board review (2026-12-21)
- The owner accepted the boards and every question as recommended. Screen tasks may start.
