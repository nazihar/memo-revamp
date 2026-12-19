# 2026-12-19: the owner's look-and-feel feedback, built live

The owner gave nine pieces of feedback, one at a time, on the local stack. Each was built and checked locally
before the next. The loop went out as one branch (`redesign/owner-feedback`) and one PR. Web only: no backend
change and no migration.

## Owner's decisions (2026-12-19)
1. **Scrollbars**: thin (5 px) everywhere.
2. **Modals and sheets**: they open and close smoothly, over the shadcn backdrop.
3. **Date and time pickers**: one picker kit. A period is one field for both ends (`DateRangePicker`), and typing is
   accepted.
4. **Type and sizes**: one type scale (`text-xs` 12, `text-meta` 13, `text-sm` 14, `text-base` 16, `text-lg` 18,
   `text-title` 22, then `text-2xl`). Counts are one `Count` pill and initials one `Initials` circle in three sizes.
5. **Tables and the parts around them** (all ten fixes):
   - every list's filters go through `ListFilters`;
   - one `SearchField`;
   - a row's actions are `RowActions` (a ⋯ menu when there are two or more);
   - a list foot is `ListFooter` ("25 of 140 shown", Show more).
6. **Every button has the pointer cursor.**
7. **Form validation in one style**:
   - an empty field says "Required.", and every other problem is a short statement with no "Please";
   - `required` and `optional` marks on fields;
   - no silent `maxLength` or browser `min`/`max`;
   - each error sits under its control;
   - a refusal is the form's "Not done" alert.
8. **Schedule a meeting is a page**, not a sheet, because the form is long: `/committees/$forumId/meetings/new`, in
   four groups (The meeting, When, Where, Who can see it), with "Save as draft" beside Schedule.
9. **Status colours**: every status badge and every action button has a colour that fits it.
   - **Grey**: not started, or ended with no verdict (Draft, Closed, Withdrawn, Cancelled, Retired).
   - **Blue**: under way, or with someone (In review, Scheduled, In progress, Waiting for triage, Circulated,
     Invited, Planned, Importing).
   - **Amber**: needs attention (Returned, Deferred, Due soon, Awaiting a ruling).
   - **Green**: a good outcome, or in force (Approved, Accepted, Held, Published, Active, Sent).
   - **Red**: a bad outcome or a failure (Rejected, Declined, Locked, Suspended, Failed).
   - **Solid red**: Overdue only.
   - **Buttons by outcome**: approve green, submit or send blue, return amber, reject red outline. The confirmation
     dialogs carry the same tone.

## Built
- Web: the shared parts above in `components/ui` and `components/page`, with every page moved onto them. Also their
  Arabic and their unit tests, and the e2e specs that read the changed words and controls. `components/README.md`
  documents each rule.
- Removed: `ScheduleSheet` (replaced by the page), `AccountInitial` (replaced by `Initials`) and the declarations
  form's own validators (replaced by the form kit's).

## Checks (2026-12-19)
- Web: `tsc` (app and e2e), ESLint, Prettier and `pnpm i18n` are clean, and Vitest passes in full (1439 tests).
- e2e: the changed smoke specs passed against the local stack when they were built. The PR runs them all.
- The visual baselines were re-rendered. The render found that the picker fields' button was a 40 px touch target on
  phones. An invisible `::after` now makes it 44 px, as for the kit's checkbox, and `density.spec` counts it.
- The PR's CI found what local runs had not:
  - about 20 smoke specs needed to confirm the new confirmations, or to measure sheets and dialogs once they had
    opened;
  - the sign-in page was over the first page's script budget (312 KB against 256 KB), because the form kit brought
    every picker with it. The kit's light part is now `ui/form-core` (`useLightForm`), which the sign-in and platform
    pages use; the code steps load after the password; `/login` is 218 KB.
- Rendering locally needs the preview with no backend behind it (`MEMO_API_ORIGIN=http://localhost:9`). Otherwise
  the gallery's session call reaches the local backend, which answers 404 for `host.docker.internal`, and the app
  shows the operator console.
