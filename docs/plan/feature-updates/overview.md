# Feature updates (after Phase 5): overview

**Status:** approved by the owner on 2026-12-24 ("work as fast as you can but make sure all are properly done and tested"). Steps 1 and 2 are merged (#415, #416); step 3 is built.
**What it is:** the 31 changes and bugs the owner and Claude collected on 2026-12-23 and 24 while walking the application. They are improvements to what is built, not a phase of `MASTER_PLAN.md`.

## 1. Items and steps

The items' agreed wording lives in the owner's list (a document outside the repository); each step's `tasks.md` repeats what its items ask for.

| Step | Folder | Items |
| --- | --- | --- |
| 1. Shared rules and sidebar | `step-1-shared-look/` | 4, 5, 7, 8, 9, 14, 15, 16, 18, 22, 31 |
| 2. Memos, meetings, administration | `step-2-*/`, one folder per group | Memos: 1, 13, 25, 26, 27, 28, 29. Meetings: 6, 24, 30. Administration: 3, 17, 19, 20, 21, 23 |
| 3. Viewer, marking and signatures | `step-3-*/`, one folder per group | 2, 10, 11, 12 |

- Items 4, 13, 15, 16 and 24 are bugs.
- Item 11's pen, print and scan part is not built: it waits for the client's legal team. Item 12's attendance sheet is dropped unless a client asks.
- Three sets of drawings were approved by the owner before building: the agenda builder (30), the viewer and marking (10, 2), signatures (11, 12).

## 2. Delivery

- **Three pull requests, one per step.** Step 1 goes first because every other item uses its shared pieces. The groups of steps 2 and 3 branch from step 1's branch as soon as those pieces are pushed, and don't wait for its merge.
- Each group builds and tests on its own branch and writes only its own folder here. The full unit and browser suites run before each pull request; review and green CI before the merge.
- If one group holds up its step, the finished ones go ahead.
- The owner looks at the result once everything is finished. No walk per step.

## 3. Rules every group follows

The shared look is in `docs/design/web-ui/NOTES.md` ("Feature updates") and, for how to use each part, `web/src/components/README.md`: one button rule, one badge look, one empty state, full-width pages, dates as "23 Dec 2026", one name per page, and a question before anything typed is lost.

## 4. Exit

- All items built and merged; CI and the nightly green on `master`.
- `STATUS.md` and the design notes say what changed; each step has its log.
- The owner's whole-application review follows (carried from Phase 5).
