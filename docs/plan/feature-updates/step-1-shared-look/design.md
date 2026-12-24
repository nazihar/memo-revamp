# Step 1, shared rules and sidebar: design

Web only, apart from one date in the sign-in emails. No new table, endpoint, permission or audit event.

## 1. Shared parts (item → part)

| Item | Part |
| --- | --- |
| 9 buttons | `ui/button` (`icon-lg` added), `ui/icon-tips` (one tooltip for every icon-only button), `ResponsiveMenu outline`; `e2e/kit-guards.test.ts` refuses a borderless button with words |
| 14 badges | `ui/badge` tones; overdue and due soon through one helper |
| 8 empty states | `EmptyState` (the bordered box, `onClearFilters`), `EmptyLine` (`bordered` where the section has only its heading), `DataTable`'s `empty` in place of the table |
| 7 width | `page/PageColumns`, `page/widths` (`TEXT_WIDTH`, `FIELD_WIDTH`, `FORM_COLUMNS`, `FORM_COLUMN`) |
| 22 dates and words | `lib/` date helpers; the status words of both kinds of type |
| 19 header (used in step 2) | `page/RecordHeader`, `page/StateBanner` |
| 16 forms | `ui/close-question` (`useCloseQuestion`, `hasEntries`), used by `FormDialog`, sheets and guards |

## 2. The leave question (item 4)

The dialog closed before its answer was read, and the guard took the close as "stay". The guard now acts on the button pressed; closing in any other way stays.

## 3. What was typed is kept or asked about (items 15, 16)

- A dialog, sheet or page with changes asks before it closes. Notes flush their draft on close.
- An approver's remark is kept per memo while the app stays open in that tab, and cleared when it is sent. It is never written to Web Storage: a remark can quote a confidential memo.
- The Email page read the mail server's empty answer (204) as a server; it now says none is set.

## 4. The sidebar (items 5, 18, 31)

`navigationGroups(viewer)` in `web/src/app/navigation.ts` gives four groups. A group with no entry is left out.

| Who | Your work | Look up | Reports | Administration |
| --- | --- | --- | --- | --- |
| Anyone signed in | Home, Memos | Committees, Organisation | | |
| Unit scope or `memo.dashboard.read` | | | Memo reports | |
| A committee seat | Meetings, Actions | Decisions | Committee reports | |
| No seat, but invited to a meeting, or has an action | Meetings, or Actions | | | |
| `forum.read` / `forums.manage` | | Decisions, Declarations of interest | Committee reports | |
| Administration permissions | | | | Overview, and a section for each area the person may open |

- The menu only shows what the server already allows; the server's checks did not change.
- For someone without a seat the shell asks once whether they have a meeting or an action. A failed answer hides the entry, never the page: the address still works.
- **Old addresses** keep working: `/inbox?tab=actions…` opens `/actions` with the same choices and words, `/search/saved` is unchanged. The Memos page keeps the address `/inbox`, so links in emails already sent still open.

## 5. Performance

NFR P5 (first page's script at most 256,000 bytes) still holds; the figure is in the log.
