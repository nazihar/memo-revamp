# Step 1, shared rules and sidebar: log (2026-12-24)

Tasks T1 to T6 on one branch, in the order of `tasks.md`.

## What was built
- **Shared parts (7, 8, 9, 14, 19's header):** the two empty states (`EmptyState`, `EmptyLine`), one pale badge, button rules and the 32 px icon size, `FORM_COLUMNS` for wide forms, the page header. Each is in the gallery and in `web/src/components/README.md`.
- **Bugs 4, 15, 16:** Leave opens the page asked for; every form with changes asks before it closes; an approver's remark is kept while the page is open; the Email page says so when no server is set.
- **Names and dates (5, 22):** Inbox is Memos; a page has its menu entry's name; types are "In use" or "Switched off"; dates read "23 Dec 2026", also in the notification list and in the new sign-in email.
- **Sidebar (18, 31):** Your work, Look up, Reports, Administration; Actions has its own page (`/actions`), and `/inbox?tab=actions` opens it with the filters kept; Saved searches is reached from Search.
- **Empty lists, wide pages, buttons (7, 8, 9)** across the app.

## Tests
- Web unit and component tests: the full suite, green (count in the pull request).
- End to end, `smoke`: all 619 on the local stack. Two failed first: a focus race in the annotation spec (the spec now presses Enter on the search field itself) and links under 24 px in the meeting's side column (made taller). Both green when run again, with the new `shell/menu` and `shell/leave-page` specs.
- `pseudo`: 8 passed. Visual baselines: all rendered again (328 passed), looked through in light.
- Backend: `RecoveryIT` and `NotificationsIT`, for the email's date.
- NFR P5: Home with a committee secretary's work 250,752 bytes of a 256,000 budget. **About 5 KB is left**: steps 2 and 3 must not add to the first page's scripts; load new parts with their page.

## Differs from the plan
- Emails keep the server's ISO day in meeting and action messages; only the new sign-in email changed. The list's item 22 is about the app's pages.
- The multi-day vote's date still runs over the name on Meetings: item 24, step 2.

## For steps 2 and 3
- Editors take the shared header with items 17 and 19 (step 2).
- In a cloud thread the baseline script needs `docker run --network host` and `E2E_BASE_URL=http://localhost:4173`; the container has no other way to the npm registry.
- Links one under another in a side column need 24 px each (`py-0.5`): axe fails the page otherwise.
