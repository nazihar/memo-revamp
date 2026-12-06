## 2026-12-06 — the nightly green again (not a task)

The `nightly` workflow failed every night from 2026-11-30, when the redesign's screens started to land. PRs do not run
its jobs. Last red run before this branch: 47606381257 (master 4157f3d1).

### Firefox and WebKit smoke
- **The job ran out of time.** Both browsers ran in one job: 354 tests on 2026-12-05 took 43 of its 45 minutes, 638 on
  2026-12-06 were cancelled at 45 with WebKit half done (E07 T12's admin pages arrived). Each browser now runs in three
  shards, each on its own stack, and the Chromium documents leg (in-browser editing, attachment search, the Word 97
  import) is a seventh matrix entry. A hand dispatch can skip the backend suite (`backend-tests: false`) to rerun only
  the browser, Lighthouse and stack jobs.
- **Firefox, a real accessibility bug:** an empty table's box (`TableScroll`) became a scrolling region with nothing to
  focus (axe `scrollable-region-focusable`), on My actions, the Inbox tabs at 800 px and wider and the organisation page.
  A visually hidden caption keeps the caption's top margin, and Firefox counts it as height to scroll (54 px of content
  in a 41 px box). The box now scrolls sideways only (`overflow-y-hidden`).
- **Firefox, focus in the drawer at 400 %:** Firefox does not scroll a link that is already partly shown when it takes
  focus, so the entry was cut off at the bottom of the 256 px drawer. The sidebar's list now scrolls the focused entry
  fully into view (`SidebarContent`, `block: 'nearest'`).
- **Firefox, a test that cannot work there:** the code boxes' paste. Firefox gives a page-made `ClipboardEvent`'s data
  in protected mode, empty. The paste is checked in Chromium and WebKit, and in `choosing.test.tsx`.
- **WebKit, a test too strict:** Home's date. WebKit on Linux formats the long English date with the system's ICU, which
  may leave out the comma after the weekday; the pattern takes it with or without.
- **WebKit, the keyboard walks read too early:** WebKit scrolls a newly focused element into view after the key press
  has returned (measured in the Linux Playwright image: "Sunday, from" at 412 px in a 256 px window right after Tab,
  at 226 px 300 ms later). The administration pages' walks (T12) read the stop at once and found fields below the
  window, at 1280 px (Security) and at 400 % (the business calendar). `stopsInMain` (`e2e/focus.ts`) now waits until the
  focused element stays put for three frames (at most 0.5 s) before reading it. Run in the Linux image against the local
  stack, as the Windows WebKit behaves differently (its Tab passes over links).
- **Flaky, passing on retry:** the builder's `chooseOption` (the list still open after the choice) in both browsers;
  it passed here in Firefox.

### Lighthouse (NFR P5)
- `/` loaded 89 scripts, 61 of them under 1.5 KB (a router hook, an icon, a Base UI helper each). Every response has
  about 0.9 KB of headers (the security headers included), which Lighthouse counts: about 77 KB of the 356 KB.
- `vite.config.ts` now groups the libraries every page needs (React, TanStack Router and Query, react-intl and
  formatjs, tailwind-merge, lucide), the generated API client, and Base UI's shared helpers, one chunk each: 42 scripts,
  about 302 KB by the same measure (gzip of each script plus 0.9 KB, 352 KB for the master build against CI's 356).
- **Still over 256 000 bytes.** The scripts themselves are about 266 KB gzip, over P5's 250 KB before any header.
  What is left is mostly the framework (React DOM about 60 KB, the router about 20, Query 10, formatjs and react-intl
  14), the API client (15), the entry (35: the route tree, the catalogue loaders, search validators, the toaster) and
  the Home page with its shell. Lazy loading the signed-out notice, the drawer's sheet and the notification texts, and
  dropping module preloads, would save about 32 KB together, not enough. The budget is left as it is (P5 is the
  number); reaching it needs an owner decision: a larger restructuring of the first page, or a different P5.

### Visual and pseudo-locale
- Compared in `mcr.microsoft.com/playwright:v1.64.0-noble` against `vite preview` of the e2e build, the API proxy on
  a closed port: pseudo passes; no baseline of a merged, intended change was out of date, so none was re-rendered.
- **Left to their owners:** E06 T10, `inbox.spec` approvals dashboard (4), dashboard tables shown (2), dashboard on a
  phone (2), `shell.spec` status page (4), and `search.spec` (one timeout here under load); E09 T13, `actions.spec`
  action owner (4 and the phone) and `minutes.spec` recused reader (4 and the phone).
- `inbox.spec`'s "dashboard tables shown" pressed the toggles from a list that shrank as each became "Show as chart",
  so it timed out; it now presses the first one left four times and fails only on its screenshot (E06 T10's).

### Also
- `UploadIT` (master CI 47619574557): the spool directory is the whole test JVM's, so an earlier test's background
  upload could hold a file there. The test now waits only for the files its own upload created.
