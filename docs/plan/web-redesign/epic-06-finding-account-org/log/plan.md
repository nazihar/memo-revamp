## 2026-12-06 — Plan

- **Where things stood.** E01–E03 and E05 were built; E04's close (#344) and E09's screen tasks were open; E07 was closing its screens; E08 was not yet planned. The gate is delegated (`../../overview.md §11` Q2), so the plan goes straight to build. Under the owner's rules of 2026-12-05 the plan is its own docs PR, API first in T2, fewer and bigger PRs. STATUS gains one line here; the rest is the close task's.
- **Read for the plan:** the overview's E06 row, §1, §3, §4 (D2, D7), §5 (NOTES 6–7, X14), §8, §10 and §11; NOTES "Behaviour notes", items 6–7, "Home and Dashboard", "Operator console" and "Committees on the existing screens"; IMPROVEMENTS 14–17, 20, 46; the 20 E06 boards (Search, Saved, Notifications, Dashboard, Security, Prefs, SignIn with its eleven screens, Status, Org, Position, desktop and phone); the eight feature folders (about 13,000 lines) and their 13 routes; the generated client; the notification, search, org and identity controllers and stores where a view was in doubt; the catalogue parts and their sizes; E09's plan (the model) and E07's, the E04, E05, E07 and E09 logs for the kit (list kit, admin kit, `SaveBar`, `ResponsiveMenu` with `text`, `DataTable` phone lines, `text-room`, `DocViewer`, `e2e/focus.ts` in #344) and for how closes were done.
- **API.** Nine gaps, all in T2 (`research.md`): NOTES 6 and 7 (E06-a, E06-b), facets that keep the other values (E06-c), saved-search labels (E06-d), the position's history with holders and lines and a cursor (E06-e, E06-f), the unit's path on a position (E06-g), the password's minimum (E06-h), and step-up before replacing the authenticator (E06-i, a security gap found while reading). Ten more board values that the API lacks are board defects (`design.md §8`) or are derived in the browser. No earlier PR built an X item for these pages; X14 stays hidden until Phase 1b.
- **Tasks** (`tasks.md`): T1 shared parts (catalogue parts, the copy and download helpers, the e2e spec); T2 the API; T3–T9 the screens by area, each owning its files; T10 the close. Ten tasks.
  - Start at once: T1, T2, T5, T9 (T9 merges after T1). Once T1 has merged: T3, T4, T6, T7, T8, all merging after T2.
  - With 4–5 builders: T1→T6, T2, T5→T3, T9→T8, T4; then T7. Critical path T2 → T4 → T10.
- **Catalogue.** Sign-in reads core, and the Arabic core is at 13.1 of 15 KiB. T1 moves `login`, `reset`, `enrol`, `invitation`, `password`, `recoveryCodes` into a new `signIn` part (with a gate in `_auth.tsx`), `org` (108 keys) into an `org` part and `health` into a `status` part; E06 adds no key to core (`design.md §3.1`).
- **ADR-0074** (notification context at read time) is written with this plan as proposed; T2 accepts it.
- **Design defects** E06-D1 to E06-D23 (`design.md §8`) are fixed in the boards or NOTES at T10.
- **Kept although the boards leave it out:** `design.md §9`.

## 2026-12-06 — Decisions on the plan's open questions

Each with the options and the recommendation. Under the owner's delegation they are taken as recommended unless the coordinator says otherwise; the builders follow them.

1. **The notification's second line (NOTES 7, E06-b).**
   - **A (recommended):** context computed when the list is read, by a source per module that checks the reader's access then (ADR-0074); `params` gain ids only; emails unchanged.
   - B: write the subject, excerpt and title into `params`: the cheapest read, but the text goes into the email outbox and stays visible for 13 months after the reader's access ends.
   - C: no second line; correct the board.
2. **The sign-in notice's place ("Dhaka, Bangladesh").**
   - **A (recommended):** the browser and system from the stored device line ("Chrome on Windows · Check your devices"); no place; the board corrected (E06-D23).
   - B: the address (IP) in the notice: more personal data in every stored row and email for little help.
   - C: GeoIP: a new dependency and a database refreshed monthly on every installation, on-premise ones included.
3. **Mentions and a followed memo's update under "Memos you follow" on the board.**
   - **A (recommended):** keep the server's categories (Memo approvals) and correct the board: preferences are per category, and moving `MEMO_MENTIONED` to Memos you follow would silently stop mention emails (that category has no email of its own).
   - B: move the kinds to Memos you follow and give mentions an email there: a preference migration for little gain.
4. **An index for the unread and category filters.**
   - **A (recommended):** measure first with `NotificationPerformanceIT` (20,000 rows for one person); add the partial index `(tenant_id, user_id, created_at DESC, id DESC) WHERE read_at IS NULL` only if the 80 ms budget is missed, built per partition `CONCURRENTLY` and attached.
   - B: add it now: a migration that, done on the parent, blocks notification writes while it builds.
5. **Facet counts after a facet is chosen (E06-c).**
   - **A (recommended):** one more candidate call without the three facet filters when one is set, facets counted in memory, within the existing 300 ms search budget (measured).
   - B: keep today's counts and keep the chosen values listed without a count; correct the board.
6. **When search filters apply.**
   - **A (recommended):** on change on desktop, one search after a 300 ms pause (as typing); on phones the sheet keeps "Show results" without a number (E06-D2).
   - B: an Apply button everywhere, as today (not the board).
   - C: a live count in the sheet: a count endpoint, or one audited, rate-limited search per tick.
7. **Saved searches' criteria by name (E06-d).**
   - **A (recommended):** `labels` on `SavedSearchView` in T2.
   - B: resolve the names in the browser from the memo types and the org tree: two more reads on the page, and not every person can list every memo type.
8. **The saved-search limit before saving (the board's `atLimit`).**
   - **A (recommended):** the board's alert shown when the server refuses with `SAVED_SEARCH_LIMIT`, inside the dialog; nothing checked beforehand.
   - B: publish the limit in the API and hide Save beforehand: more contract for a rare case.
9. **The email switch for "Memos you follow" beside the radios.**
   - **A (recommended):** the radios (Daily digest, At once, Never) are the email control for that category; the switch is not shown (E06-D8). The server already sends followed memos by the watch setting, not by the preference.
   - B: show both as drawn: a switch that does nothing.
10. **Set up a new authenticator from My security (E06-i).**
    - **A (recommended):** a dialog in the page over the existing enrolment endpoints (QR, key, code, new codes), and T2 makes the server ask for step-up before re-enrolment from a complete session, as `AGENTS.md §3.4` asks for security-setting changes. This tightens a rule, which the overview's §1 ("no change to any authorisation rule") did not foresee: recorded here as the reason.
    - B: keep sending the person to `/login/enrol-mfa`, outside the shell, and leave the server as it is (a stolen session can replace the authenticator).
11. **The password's minimum (E06-h).**
    - **A (recommended):** `GET /auth/password-rules` (public, the tenant by host, rate-limited) and `minLength` on `TOO_SHORT`; every hint reads it.
    - B: keep "12" in the web: wrong for every tenant above 12.
12. **Organisation with no unit in the address.**
    - **A (recommended):** open the first top unit and replace the address, as the board; on phones drill down from the top without a tree.
    - B: keep "Choose a unit to see its positions" (not the board).
13. **The position history (E06-e, E06-f).**
    - **A (recommended):** a paged endpoint that joins the position's assignment and reporting-line entries, the old one kept and deprecated.
    - B: change `getOrgHistory` in place: simpler, but an open old tab breaks for one release.
14. **Catalogue parts (design §3.1).**
    - **A (recommended):** move sign-in, `org` and `health` out of core into `signIn`, `org` and `status`; a gate in `_auth.tsx`; a failed part falls back after one retry.
    - B: keep them in core and add E06's sign-in words there: the Arabic core would near its limit with E08 and Phase 1b still to add sign-in screens.
