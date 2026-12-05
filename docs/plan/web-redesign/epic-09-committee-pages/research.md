# E09 Committee pages — research

> The overview gives E09 one research question, R7 (the PDF viewer, `../overview.md §6`), and no ADR. The rest came up while reading the 42 committee boards (21 screens, desktop and phone) against the code, on 2026-12-06. Versions are the repository's unless a source is cited; nothing is taken from memory.

## Versions
- **No package is added.** The committee pages use the kit E02 built (`web/src/components/README.md`), the frame E03 built and E07's admin kit (`components/admin/`, for the committee type editor). `@base-ui/react` stays on the lockfile's version.
- **PDF.js:** the app pins `pdfjs-dist` **6.4.299** (`web/package.json`), already used by `features/memo/PdfViewer.tsx`. The latest upstream release is **v6.5.438**, published 2026-11-01 (https://github.com/mozilla/pdf.js/releases, read through the GitHub API on 2026-12-06). The viewer task (T3) builds on the pinned version; moving to 6.5 is Renovate's ordinary update PR, which must pass the same CSP and viewer tests.
- **Backend:** no new library. The one new read (T2) follows the forum module's existing patterns (`ForumAccess`, `ForumStore`).
- No `docs/dependencies.md` row is needed.

## What exists (read for this plan)
- **Web.** About 60,000 lines in nine feature folders, built in Phase 4 and moved onto the kit in redesign E02 (T6c). The boards were drawn from these pages, so wording, states and who sees what match almost string for string (NOTES "Committee pages": "the boards show what the app reads today").
  - `features/forums/` (Committees, a committee and its Members, History, Policy and Submissions tabs, a paper, My committees; 5,000 lines);
  - `features/meetings/` (the meeting page, `page/`, `replies/`, `attendance/`, `declarations/` with the register, `agenda/` with the builder and the type editor's Agenda tab, My meetings; 24,600 lines);
  - `features/decisions/` (the Decisions tab, `DecisionForm`; 3,350);
  - `features/minutes/` (the minutes page, the editor, `CopyViewer`; 5,170);
  - `features/resolutions/`, `features/decision-register/`, `features/actions/` (an action, the action taken report, `officer/`; 9,050), `features/analytics/` (2,510), `features/forum-types/` (the committee types and their editor; 5,580).
  - 23 routes under `routes/_shell/_signedIn/` (`committees.*`, `meetings.*`, `resolutions.*`, `actions.*`, `decisions`, `declarations`, `analytics.*`, `admin.committee-types.*`, `me.committees`, `me.meetings`).
- **Viewers.** `features/memo/PdfViewer.tsx` (PDF.js core API, one page at a time on a canvas at a fixed 1.25 scale, no device-pixel-ratio scaling, no text layer, Previous / Next and the arrow keys). Three wrappers: `meetings/page/PaperViewer.tsx` (a paper, `Dialog size="full"`, "Back to the agenda"), `minutes/CopyViewer.tsx` (a reader's copy, an officer's "preview as", the record; polls 202 / 409 `RECORD_PENDING` after `Retry-After`) and `memo/FilePreviewDialog.tsx` (900 px, with Download; the committee type's template preview uses it, as do the memo pages).
- **The type editor's version panel.** `forum-types/ForumTypePage.tsx` draws its own version picker, inline remark, Send back / Approve and toasts its refusals. E07 T1 built `VersionedEditor` for all four editors and E07 decided its form for all of them (E07 D8); memo types (E07 T5) and workflows (E07 T7) already use it.
- **Shared with other epics.** `forums/papers*.ts` and `PaperTimeline` are read by the memo page (E05); `meetings/MyMeetings.tsx` holds Home's `MyMeetingsCard` (E04); `actions/messages.ts` and `RagBadge` are read by the Inbox's My actions (E04); E07 T3's Administration overview lists committee type versions in review and links to `/admin/committee-types/$typeId`.

## The reads the boards need (API first, all in T2)
Every value, count and state on the 42 boards was checked against the views the pages read (`web/src/api/generated/types.gen.ts`, and the controllers where a view was in doubt). NOTES' "nothing new" holds, with one exception:

| # | Board | Need | Today |
|---|---|---|---|
| E09-a | `Committee` (Submissions › Refer), `Paper` (Refer), `Meeting` (Decisions: the outcome Referred) | The committees a paper can be referred to: the board lists every active committee (ALCO, BRC, EXCO, RCC) to the MCC secretary | The pickers read `GET /forums`, which lists only the committees the caller may see (`ForumAccess.visible`: members, `forums.manage`, `forum.read`). A secretary of MCC who does not sit on BRC cannot choose it, although the server accepts any active committee (`SubmissionTriage.referred`). `ForumEscalationTargets.list()` already computes active committees, but only for the workflow builder (`GET /admin/workflow/escalation-targets`, administrators) |

**Checked and present** (the main ones; per board in `design.md`):
- Committees and a committee: `ForumResponse.typeName`, `chair`, `memberCount`, `termWarnings`; `MemberResponse.termEndsInDays`, `alternate`, `attributes`; the quorum line from `ForumPolicyResponse`; submissions' flags (`remindedAt`, `waits`, `previousId`); counts on the Submissions filters worked out from the open list; `ActionTotals`, `TrackerAbilities.askedToday`.
- My committees' "Next meeting": `GET /me/meetings` (`MeetingViews.mine`), already shown by `NextMeeting` (overview §3, change 3 is built). It includes an officer's draft meetings, which "Next meeting" should skip (design §4.1).
- The meeting page: `MyRsvpResponse` (the old time, alternates), `MemberAgendaResponse.lastSeenRevision` and `whatChanged` ("2 changes since you last looked"), `AttendanceResponse.itemInProgress` ("Now: item 5"), `LiveQuorumResponse.unmet`, `getMeetingQuorumChanges`, `getMeetingQuorumForecast`, invitation delivery, `getMyLateRequests`, `DecisionResponse` and `getItemDecisionHistory`, `MeetingActionsResponse.drafts`.
- The agenda builder: `AgendaDraftResponse` (chair's agreement and comments, `dirty`, `paperDeadline`, `plannedEndsAt`), `AgendaItemResponse.late` and `restrictedTo`.
- Minutes, resolution, registers, actions: `MinutesResponse.answers`, `copies`, `lastReview`; `ResolutionResponse.full`, `minutesApprovedAt`, extracts' states; `DecisionSearchRequest` filters and `DecisionFacetsView`; declarations' filters and rows; `ActionResponse.pendingRequest`, `source`; `ActionReportRowResponse.latestUpdate`, `memos`.
- Analytics: every measure, "9 in 10 within" (`p90Days`), working days, "by alternate", "joined late", "too few" (`enough`), per-member seat dates (`seatFrom`, `seatTo`).
- Committee types: the list's open version and its submitter (`openVersion`, `openState`, `openSubmittedBy`); every setting; the quorum example; the template's problems and warnings.

**Not gaps** (the board is corrected instead; `design.md §8`):
- `MyCommittees`: a former committee's card shows its chair, secretary and size, which `MyForumResponse` does not carry and which the card's own line says are not shown ("only your own membership is shown").
- `Decisions`: the "By outcome" facet counts committee-type labels ("Sanctioned", "Approved") separately; the API counts outcome kinds, as the Outcome filter beside it does.
- `DocViewer`: a DRAFT stamp on the committee type's template preview. Only readers' copies of draft minutes are stamped (server side); the preview fills the template with sample values and is titled so (research Q4).
- `Meeting` (Attendance): "Declared an interest in item 6" on a person's row while item 5 runs. Derived from the meeting's declaration register, which officers already read on the same page.

## R7 — the PDF viewer
**Question** (overview §6): continuous pages or one at a time, zoom, keyboard paging, virtualised rendering with PDF.js.

**What the board asks** (`DocViewer`, `DocViewerPhone`): a full-window viewer with a top bar (Back with the use's words, the title, "1 / 14", zoom − and + on desktop), the pages as one scrolling column on a muted ground, no Previous / Next and no download. Four uses, each with its own words for opening, being made, not available and failing: a paper of the agenda, a reader's copy of the draft minutes (DRAFT on every page), the approved record, the minutes template with a sample meeting.

**Options:**

| | A. Our own continuous viewer on the PDF.js core API (recommended) | B. `PDFViewer` from `pdfjs-dist/web` | C. Today's one page at a time |
|---|---|---|---|
| Fit to the board | Continuous column, page indicator, zoom, our bar | Continuous, zoom, find, its own toolbar-less viewer | Not the board: Previous / Next, one page |
| CSP (`style-src 'self'`) | Canvas pages; the text layer positions spans through CSSOM (`element.style`, `setProperty`), which the CSP allows; fonts through the `FontFace` API. `disableFontFace` is the fallback if any path inserts a `<style>` element (pdf.js's `FontLoader` falls back to one when constructable stylesheets are missing) | Ships `pdf_viewer.css` (copyable into our stylesheet) and the same text layer; more DOM and event-bus surface to prove against the fixture | Passes today |
| Bundle | A few KiB on top of `pdfjs-dist`, in the viewer's lazy chunk | The `web` build adds a large module to the lazy chunk | — |
| Accessibility | A text layer per page lets screen readers and Find read papers; pages are `role="img"` "Page n of m" if the text layer is left out | Text layer and Find built in | Image named by the title only |
| Range loading | `disableAutoFetch` and `disableStream` with the endpoints' existing HTTP range support: only the pages read are fetched | Same options | Fetches the whole file |
| Risk | Our code to keep: virtualisation (render near the viewport, release far pages), zoom, page tracking | Pre-1.0-style internal API of the `web` folder changes between releases | — |

**Recommendation: A.** One component, `DocViewer`, that the four uses configure:
- Pages render on canvases sized by `devicePixelRatio`, only near the viewport (`IntersectionObserver`), with placeholders sized from the first page so the scroll bar is right; far pages release their canvas (at most about eight alive).
- Zoom: −, + and "Fit width" (the default), 50–300 %. No pinch gesture (Rules §11: no hidden gestures).
- "Page n / m" follows the page most in view; the keys PageUp, PageDown, Home, End, + and − work when the viewer has focus; Escape is Back.
- The text layer goes in if the CSP fixture and axe pass with it in T3; otherwise pages are images named "Page n of m".
- `getDocument` with `disableAutoFetch: true`, `disableStream: true`, the existing `useWasm: false` and `enableXfa: false`, `isEvalSupported: false`, and the same-origin worker.
- No download and no print in the viewer (the board; overview §3).
- `PdfViewer` and `FilePreviewDialog` stay as they are for the memo pages (E05) and memo types (E07).

**To prove in T3:** the CSP fixture and axe on each of the four uses; one audit entry per open of a paper however many range requests the viewer makes (`PinnedServing` audits the first request of a session today); memory on a 200-page paper; 320 px reflow.

## Questions answered while planning
- **Q1. Is "Next meeting" on My committees new API?** No. `NextMeeting` in `meetings/MyMeetings.tsx` reads `GET /me/meetings`; `meetings.test.tsx` covers it. It should skip drafts (an officer's list includes their committees' drafts).
- **Q2. Are Correct and History of a decision inline today?** Yes (`decisions/DecisionsPanel.tsx` `ItemPanel`): Correct swaps the decision for `DecisionForm` in place; History is an `aria-expanded` toggle. Overview §3 change 2 moves them into a side sheet and a dialog.
- **Q3. Which forms are side sheets already?** Add member and Edit membership (`MemberSheet`), Schedule a meeting (`ScheduleSheet`), Edit settings and Reschedule (`MeetingDialogs`), New and Edit action (`ActionForm`), My declaration (`MyDeclarationSheet`), Record a declaration (`RecordSheet`), the agenda item (`ItemSheet`), Ask others and Propose a correction (minutes). Still centred: New committee, Edit, Clone, Cover sheet, Correct the decision, Post an update, Mark as done, Record an update. The boards draw every one of them centred (overview D11).
- **Q4. The template preview.** Today it is `FilePreviewDialog` (900 px, with Download, "being prepared" without polling), and Preview is disabled while the template has problems. In `DocViewer` it polls the rendition (`getFileVersionRenditions`) until the PDF is ready, has no download (the overview's "still no download" is in fact a change: the dialog has one today), and the 422 `TEMPLATE_PROBLEMS` shows inside the viewer with the button enabled (Rules §6). No DRAFT stamp: the title says it is a sample.
- **Q5. Can the committee type editor use `VersionedEditor` as it is?** Yes. About 80 % of `VersionPanel` maps onto its props (`versions`, `version` as `ForumTypeVersionResponse` fits `VersionInfo`, `onSave` / `onSubmit` with If-Match, `onApprove` without the page's own step-up, `conflict="reload"`). Refusals: only the shared ones (`SAME_PERSON`, `DRAFT_EXISTS`, `WRONG_STATE`); everything else is a field problem, so `reasons` is empty and `fieldLabel` maps the server's field paths (dotted, slashed and bare quorum paths). Things that stay usable in a read-only version sit outside `ReadOnlyFieldset`: Quorum's "Try it", the template preview, "List of tags" with Copy, "Open in the builder".
- **Q6. The meeting page's buttons.** The boards draw many in-page buttons at 32 px; Rules §11 says 44 px on the meeting, minutes and attendance pages, and `meeting-page.spec` and `declarations.spec` assert it (`smallTargets`). The kit's `size="room"` stays.
- **Q7. The stale agenda line.** "(from the next release: conflicts of interest)" is `agendaBuilder` `messages.ts` (`itemAccess`) and is on the `Agenda` board too; both go (overview §3).
- **Q8. Bundle.** The committee catalogue parts stay as they are (`forums`, `meetings`, `agendaBuilder`, `forumAdmin`, `forumMinutes`, `forumActions`, `decisionRegister`, `analytics`, …). `meetings.*` strings also load on Home (`/`), so a screen task that adds `meetings.*` strings records the core and Home sizes. `DocViewer` and PDF.js load lazily with the first viewer opened; first route unchanged (NFR P5).
