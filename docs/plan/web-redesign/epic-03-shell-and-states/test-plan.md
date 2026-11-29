# E03 App shell and page states — test plan

Template and layers: `docs/plan/TESTING_STRATEGY.md`. E03 is mostly browser work. Its one backend change (T6, NOTES 9) adds no endpoint, table or permission, so the persistence, RLS and authorisation-matrix layers do not apply; the change itself is covered at the integration and security layers.

| Layer | Tests | Task | CI stage |
|---|---|---|---|
| Component | The frame: banner, `nav` "Main navigation" and `main` landmarks, axe; the toggle (`aria-expanded`, 56 px state, names kept, the choice kept in `memo.sidebar`); the drawer (opens, a link closes it, Escape, focus back); one current entry; the back link; the page title with terms; the skip link first | T1 | `ci` web |
| Component | Sections (first visible page, current on every page of the section), the `unitScope` audience, the committee entries' audiences, the longest-match current entry; property test: for any set of permissions, every visible entry's address is one the viewer may open | T2 | `ci` web |
| Component | The palette: ⌘K, Ctrl K and "/" (not while typing, not under a modal), Escape and focus back, Enter on text and on an option, debounce and cancellation kept, axe with it open | T3 | `ci` web |
| Component | The bell: dot and name, the panel's five, Mark all as read, a notification marked read on open, phones as a link; the account menu's items, Language and Theme, Sign out clears the cache | T4 | `ci` web |
| Component | Each page state's words and roles; "Still loading…" after 10 s (fake timers); `pageStateFor` for 403, 404, 500 and a network error; not found at the root; the no-access guard does not call the page's API | T5 | `ci` web |
| Component | The signed-out surface: once for many 401s, opaque, `next` (path and search, no fragment, rejected when it is not one "/"), the console's sign-in; other 401s go to sign-in; the offline bar shows on `offline` and on a network failure, hides on `online` or a health answer | T6 | `ci` web |
| Integration (backend) | `SessionEndedIT`: an expired session (idle and absolute, with the clock), one revoked from My security, signed out elsewhere, a made-up cookie value: each 401 `session-ended`, `reason SESSION_ENDED`; no cookie: the plain 401; a partial session: `mfa-required`; the operator host with `MEMO_OPERATOR`; a public endpoint with a dead cookie still answers | T6 | `ci` backend |
| Architecture | `ApplicationModules.verify()`: `common.web` does not depend on `identity` (the cookie names come by configuration) | T6 | `ci` backend |
| End-to-end + CSP | `shell.spec.ts`: collapse and reload at 1280 px, the drawer at 800 and 390 px, Arabic (sidebar and drawer on the right), the CSP fixture on every visit. Extended by T2 (sections as the demo administrator and auditor), T3 (palette), T4 (bell, account menu), T5 (unknown address, no-access page), T6 (offline via the context's `setOffline`, signed out by deleting the session cookie mid-page), T7 (the console's bar) | T1–T7 | `ci` e2e |
| Journeys | The specs that pressed "Open menu" (`patterns`, `density`, visual `patterns`); `search.spec` (the palette), `notifications.spec` (the bell), `platform.spec` (the bar), `meeting-analytics.spec` (the menu by section); the full suite at T9 | T1–T9 | `ci` e2e, nightly |
| Accessibility | axe in light, dark and Arabic with the drawer, the palette, the bell panel, the account menu and the signed-out surface open; `density.spec` 44 px targets in the top bar and drawer at 390 px; the keyboard and 400 % reflow pass over the frame at T9 | T1–T9 | `ci` e2e, nightly visual |
| Visual | Every baseline re-rendered at T9 (mode `all`); the nightly visual job is expected to fail on the frame until then | T9 | nightly visual |
| i18n | Every new string in English and Arabic; `pnpm i18n` verify; the pseudo-locale run shows no hard-coded text in the frame | T1–T9 | `ci` web, nightly pseudo |
| Performance | First-route JS ≤ 250 KB gzip after each task (build output; Lighthouse CI nightly) | T1–T9 | `ci` build, nightly |
| Security | The CSP fixture on every e2e visit; `SessionEndedIT` shows the answer does not depend on the cookie's value; `next` stays on the app's origin | T1, T6 | `ci` |

Seed data: none new. The journeys use the demo administrator, the auditor and `user@` for the menus, and the operator for the console.
