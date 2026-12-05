## 2026-12-06 — Plan

- **Where things stood.** E01–E03 and E05 were built; E04 and E07 were being built in other worktrees (E07 T1, T2, T5 and T7 merged; T3/T8, T4, T6/T9 and T10 open). The gate is delegated (`../../overview.md §11` Q2), so the plan goes straight to build. Under the owner's rules of 2026-12-05 the plan is its own docs PR, API first in T2, fewer and bigger PRs. STATUS gains one line here; the rest is the close task's.
- **Read for the plan:** the overview's E09 row, §3 "E09" (the three behaviour changes), §4 (D11, D12), §5, §6 R7, §10 and §11; Rules §9 and §11; the 42 committee boards (21 screens, desktop and phone) and NOTES' committee sections; IMPROVEMENTS 48–60; the nine committee feature folders (about 60,000 lines) and their 23 routes; the generated client; the controllers where a view was in doubt; E07's plan and logs T01, T02, T05, T07 (the admin kit and `VersionedEditor`); E04 and E05 for close tasks and log names.
- **API.** NOTES' "nothing new" holds except for one read: the refer targets (E09-a, `research.md`). Four more board values that the API lacks are board defects, not gaps (the former committee's officers, the facet by label, DRAFT on the template preview), or derived in the browser (a declaration on another item in Attendance).
- **Tasks** (`tasks.md`): T1 shared parts; T2 the API; T3 the document viewer; T4–T12 the screens by area, each owning its files; T13 the close. Thirteen tasks: the meeting page alone is about 25,000 lines across four officer areas, so it is split into T5 (the page and members), T6 (attendance, invitations, quorum) and T7 (decisions, declarations, actions at the meeting); everything else is grouped by shared files.
  - Start at once: T1, T2, T3, T8, T10, T12. Once T1 has merged: T4, T5, T6, T7, T9, T11. T4 and T7 merge after T2; T12 merges after T3.
  - With 4–5 builders: T1→T5, T2→T4, T3, T12, T10 first; then T7, T6, T9, T11, T8.
- **Design defects** E09-D1 to E09-D17 (`design.md §8`) are fixed in the boards or NOTES at T13. E07 D8 on the `CommitteeType` board is E09's too (decision 10).
- **Kept although the boards leave it out:** `design.md §9`.

## 2026-12-06 — Decisions on the plan's open questions

Each with the options and the recommendation. Under the owner's delegation they are taken as recommended unless the coordinator says otherwise; the builders follow them.

1. **The refer targets (E09-a).** The Refer pickers (triage and a meeting's decision) list only committees the secretary may see, so a secretary cannot refer to a committee they do not sit on, although the server accepts any active one.
   - **A (recommended):** build `GET /forums/{forumId}/refer-targets` in T2 (active committees the caller is cleared for, names and codes only, for `forums.manage` and the committee's secretary). The board works as drawn; the write is unchanged.
   - B: keep today's limit and correct the boards; secretaries ask an administrator to refer.
2. **The document viewer (R7).**
   - **A (recommended):** our own continuous viewer on the PDF.js core API we already pin: canvases near the viewport at the device's pixel ratio, zoom and Fit width, "n / m", keys, range loading, the text layer only if it passes the CSP fixture. `PdfViewer` stays for the memo pages.
   - B: `PDFViewer` from `pdfjs-dist/web`: more built in (find, text layer), but a larger lazy chunk and more surface to prove under the CSP.
   - C: today's one page at a time: not the board.
3. **The template preview in the viewer.**
   - **Recommended:** no download (today's dialog has one; the overview's "still no download" means dropping it), no DRAFT stamp (the title says it is a sample; the board is corrected), and Preview enabled while the template has problems, with the 422 shown inside the viewer (Rules §6).
   - Alternatives: keep a Download for the template only; stamp the preview on the server (a backend change in T2).
4. **Dialog or sheet.** **Recommended:** a side sheet when the form has a file upload, a rich remark or more than four fields (`design.md §3.2`), so Post an update, Mark as done and Record an update join the overview's list (New committee, Edit, Clone, Cover sheet, New action, Action edit, Correct the decision, Your declaration). Alternative: only the overview's list, the rest centred as the boards draw them.
5. **Correct and History of a decision.** **Recommended:** Correct opens the full `DecisionForm` in a side sheet, with every field the app has today (not the board's three); History opens a 560 px dialog. Alternative: keep History inline (it is short), which leaves the board.
6. **Switch off a committee type (IMPROVEMENTS 57, an Idea, not on the board).** **Recommended:** ask first, as memo types do since E07 T5 (`SwitchOffDialog`, frontend only, the app's own sentence); mark 57 Built at T13. Alternative: act at once as today and as the board.
7. **The room's reading size.** Rules §11 says 17 px on the meeting page; the app has 16 and 18. **Recommended:** a `text-room` utility (17 / 26 px) in T1, used on the meeting, attendance, decisions and minutes pages; phones keep 16. Alternative: `text-lg` (18 px) and correct the Rules.
8. **Scheduling fails after the draft is saved** (Schedule a meeting). Today the sheet closes with an error toast, against Rules §11 ("never a toast"); the draft exists. **Recommended:** open the new draft meeting's page with the refusal as an alert at its top ("Saved as a draft, not scheduled: …"), where Schedule is in the ⋯ menu. Alternative: keep the sheet open on the saved draft with the refusal in its "Not done" alert (more state in the sheet).
9. **Committee types list and the review tab.** **Recommended:** the list on `AdminList` with tabs, filter, row menu and footer, as memo types (Rules §9; E09-D13), though the board draws none of them; a version in review opens on Changes for every viewer, as memo types. Alternative: the board's plain table; Changes first for the approver only.
10. **Who corrects the `CommitteeType` board for E07 D8.** **Recommended:** E09's close (T13) owns every committee board, `CommitteeType` included; E07 T12 leaves it. Alternative: E07 T12 fixes D8 on all four editor boards and E09 the rest.
11. **"(to {date})" on attendance per member.** The board's Karim Reza sat until 30 Jun but his row says nothing; the app shows only "(from …)". **Recommended:** show "(to {date})" from `seatTo` (already in the view) and fix the board's sample. Alternative: note in NOTES that only "from" is shown.
