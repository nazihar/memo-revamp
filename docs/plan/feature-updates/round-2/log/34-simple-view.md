# Item 34: director mode becomes Simple view (2026-12-29)

The owner asked whether "director mode" is the right name, since everyone with a committee seat gets it, and agreed to three things: the name Simple view (with Full view for the normal app), no change to who gets it or when it turns on by itself, and waiting memos on its Home.

## Built
- **Words:** the account menu, the bar, the band, My account, the first-time message, the audit page and the API's own descriptions and refusals, in English and Arabic. The API path, the audit action, the table and the code keep `director` (ADR-0082, amended).
- **Home in Simple view:** memos to decide come after the votes, due first: what is asked, the subject, the reference, when it is due and for whom one acts. After five, how many more, with All memos. A memo one may no longer see has no name and no button. The read is shared with Full view's Home (`features/inbox/next-tasks.ts`).
- A memo opens on Full view's memo page with the band, as before.

## Tests
- `places.test.tsx` (the rows, the failed read), `director-frame.test.tsx`, `director-meeting.test.tsx`.
- `e2e/smoke/director/simple-view-memos.spec.ts`: a memo sent to a board member waits on Home, opens, and is gone once approved.
- The reference pictures of Home in Simple view were drawn again.
