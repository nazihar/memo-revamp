# Web UI redesign: overview

> Level-1 plan (see `AGENTS.md §5`). It splits the work of building the redesign into epics, fixes their order, lists the API changes, research and ADRs, and states what "done" means. Each epic gets its own detailed plan (`epic-<NN>-<slug>/`: research, ADRs, design, threat model, tasks, test plan) just before it starts.
>
> **Status:** approved 2026-11-29, every question answered as recommended (§11). Written 2026-11-29. **E01–E11 built (2026-12-07); closed 2026-12-20 after the owner's walkthrough (§8, `retrospective.md`).**
>
> **Source:** the design in `docs/design/web-ui/` (canvas snapshot 2026-11-29, version 128): 166 boards, `Rules.dc.html` (design rules, sections 1–11), `NOTES.md` (API items 1–15, behaviour notes, page notes) and `IMPROVEMENTS.md` (1–60). Every board was read against `web/src` and, where an API was in question, against the backend (2026-11-29). The per-board findings are summarised in §3 and §5.

---

## 1. Goal

Build the web app from the redesign. That covers every user, administration, committee and operator page, on desktop and phone, in light and dark. It uses shadcn/ui components on the neutral palette, at the density, layout, wording and accessibility rules of `Rules.dc.html`, and adds the behaviour the boards introduce: Home, the Inbox table with filters and the reading pane, next task, "Since you last looked" and unread markers.

### What exists
- **Every feature on the boards is already built** (Phases 1a–4). The boards were drawn from the app, so wording, states and who sees what mostly match `web/src`. The committee pages (Phase 4) match almost string for string.
- **The app's kit is small.** `components/ui` has Button, Badge, our own Dialog / AlertDialog / Sheet on the native `<dialog>` (ADR-0021), DropdownMenu (Radix, non-modal), Field, a native `<select>` Select, Tabs, Skeleton and Toast. There is no `components.json`; shadcn is copied by hand.
- **The look is "Ledger"** (Phase 1a E01, owner-approved 2026-10-18): IBM Plex Sans and Plex Sans Arabic, a blue primary, 40 px controls.
- **Scale of the swap:**
  - the native Select is used 154 times in 138 files;
  - `DataTable` is used by 33 features and pages with Previous / Next;
  - TanStack Form is used in 2 components;
  - the tests are 58 e2e specs, 81 unit test files and 108 visual baselines.

### What the redesign changes
- **Tokens and type:**
  - shadcn neutral in light and dark, a `--card` one step above the page in dark;
  - status pairs and the chart hues `--series-1` / `--series-2`;
  - Geist and Geist Mono;
  - 32 px controls and 14 px text on desktop, 44 px targets on phones.
- **Shell:**
  - a sidebar that collapses from 240 px to 56 px and becomes a drawer below 860 px;
  - a 48 px top bar with search (⌘K), the bell and the account menu, which takes over language and theme;
  - "Back to …" links instead of breadcrumbs.
- **Patterns:**
  - Combobox for long or growing lists, Select for short fixed ones;
  - tables that become lists on phones;
  - dialogs that become bottom sheets on phones, and side sheets for long forms;
  - Show more instead of page numbers;
  - form validation by TanStack Form with `noValidate`;
  - refusals inside the dialog;
  - skeletons and the new page states (not found, no access, offline, signed out).
- **Restructured pages:**
  - Home (new);
  - the Inbox, from cards to a table with filters and a reading pane;
  - every memo page (header, outcome bar, five tabs, a right column by state; the draft as stacked sections);
  - the admin areas (section links, admin lists, one versioned-editor shell);
  - the operator console (a dark bar, sign-in in the organisation's frame).
- **New behaviour:**
  - next task, with "1 of 7" and J/K;
  - "Since you last looked";
  - unread markers;
  - the reading pane;
  - Inbox filters and counts;
  - notification filters;
  - the Home cards;
  - the unified document viewer with zoom;
  - type-the-address to suspend an organisation;
  - and, later (§2 E11), the secretary's "Your committee work" and the committee type impact.

### What this work does not do
- **No feature is removed.** Where a board leaves out something the app does, the app keeps it. Examples:
  - Claim / Release and blocked tasks on the memo page;
  - legal entities on Organisation;
  - Raise classification on imported memos;
  - the expired-link reset state;
  - the minutes' structure banner, "Circulate without a review?" and the correction flow;
  - the decisions register's chips, sorts and number check;
  - the editor's and extract's failure states.
- **Board ideas still marked "Idea" in `IMPROVEMENTS.md` stay out:** for example 4, 6, 7 beyond J/K, 13 (co-author presence), 31, 49–51 and 60. The admin pages keep section links (IMPROVEMENTS 31 is not done).
- **No Phase 5 scope:** books, annotation, voting, signatures, live mode, director mode.
- **No change to the CSP**, the session model or any authorisation rule.

---

## 2. Epics

Estimates are in team-weeks and size the scope. As in Phases 0–4, the quality gates set the pace.

| # | Epic | Purpose | Est. | Depends on |
|---|---|---|---|---|
| E01 | **Foundations: shadcn under our CSP, tokens, type** | shadcn on **Base UI** under the strict CSP (§6 R1, §11 Q3): a spike proves every component against the CSP fixture and axe, modals included; an ADR records it, amending ADR-0021. `components.json` and the shadcn CLI. The neutral tokens in light and dark with tenant branding (a brand `--primary` only at 4.5:1). Geist with an Arabic pairing, self-hosted (`font-src 'self'`). The density change. The patterns gallery on the new tokens. The bundle measured | 2–3 wks | — |
| E02 | **The component kit** | Button sizes, Input, Textarea, Label / Field, Checkbox, Switch, RadioGroup, Select, Combobox (a Drawer on phones), the directory picker rebuilt on Combobox, InputOTP, date picker, Tabs (underline, segmented, pills), Table and `DataTable` with a phone card mode and Show more, Card, Alert, Badge variants (with the action status pill), Skeleton, toasts. A form-dialog engine on TanStack Form (`noValidate`, field errors, a "Not done" alert, submit stays enabled), bottom sheets and side sheets. **Then the sweep:** every native Select becomes Select or Combobox, every paged list becomes Show more | 3–4 wks | E01 |
| E03 | **App shell and page states** | Sidebar 240 / 56 / drawer, top bar with ⌘K search, bell and account menu, the navigation changes (Dashboard audience, committee entries, Administration sub-items), "Back to …" links, the operator shell's dark bar. Page states: skeletons, empty, section errors, not found, no access (403), offline bar, signed out (API 9) | 2 wks | E02 |
| E04 | **Home and the Inbox** | Home (counts, Needs your decision, My meetings, My committees, Your memos, Your unit, notifications, saved searches). The Inbox table for My tasks, Watching, Team and My actions with filters, due-first sort, counts, unread markers and the bulk bar; select mode on phones; the reading pane at ≥ 1400 px. API 1–5, 8, 11 and the Home and list totals (§5) | 3–4 wks | E03; the reading pane needs E05 |
| E05 | **Memo pages** | One layout for every memo after submission (header, outcome bar, tabs, right column by state); the draft as stacked sections with its readiness checklist; Imported and Document. The decision dialogs on the engine, with "Open my next task after this", the queue position and J/K, "Since you last looked" and New tags (API 10–11), StepUp with InputOTP. Re-skinned memo parts (access, co-authors, links, attachments, preview, note sheet, final record, interests, committees) | 4–5 wks | E02, E03 |
| E06 | **Finding things, account and organisation** | Search and Saved searches, Notifications (API 6–7), the Approvals dashboard, My security, Notification settings, sign-in (11 screens), Platform status, Organisation and Position | 2–3 wks | E03 |
| E07 | **Administration** | The admin kit (section links, admin list, the versioned-editor shell shared by memo types, workflows, delegation of authority and committee types, read-only mode). Then: Overview, Open tasks, Users, User detail, Roles, Classification, Memo types and editor, Numbering, Distribution lists, Workflows and builder, Delegation of authority, Queues, Substitutions, Business calendar, Security, Email, Branding, Language and terms, Audit, Import and batch | 4–5 wks | E02, E03 |
| E08 | **Operator console** | Sign-in and enrolment in the organisation's frame, Organisations with status tabs (API 12), New organisation, Organisation detail (suspend by typing the address), Platform audit (API 13) | 1–2 wks | E03 |
| E09 | **Committee pages** | Committees, a committee, a paper, My committees, My meetings, the meeting page, the agenda builder, minutes and the editor, resolution, decisions and declarations registers, action taken report, an action, analytics (four pages), committee types and editor, the unified document viewer. Mostly layout, phone patterns and the side-sheet convention; three behaviour changes (§3) | 4–5 wks | E02, E03; the type editor shares E07's shell |
| E10 | **Close-out** | Every journey green on dev, visual baselines on the new design, the keyboard, axe and reflow pass, Arabic and right-to-left, the bundle budget, the moderated usability walkthrough, design docs corrected (§4), demo script, retrospective | 1–2 wks | E04–E09 |
| E11 | **Designed improvements that need new API** (optional, §10 Q6) | API 14 and the secretary's "Your committee work" on Home (IMPROVEMENTS 58). API 15 and the committee type impact: "Who this affects" and the Committees column (IMPROVEMENTS 33, 56). The first page's script back under NFR P5's 250 KB, and the Lighthouse budget back to 256,000 (Q8) | 2–3 wks | E04, E09 |

### Order and parallelism

```mermaid
flowchart LR
  E01[E01 Foundations] --> E02[E02 Component kit<br/>and sweep]
  E02 --> E03[E03 Shell and<br/>page states]
  E03 --> E04[E04 Home and Inbox]
  E03 --> E05[E05 Memo pages]
  E03 --> E06[E06 Finding, account,<br/>organisation]
  E03 --> E07[E07 Administration]
  E03 --> E08[E08 Operator console]
  E03 --> E09[E09 Committee pages]
  E05 --> E04R[E04 reading pane]
  E07 --> E09T[E09 committee type editor]
  E04 --> E10[E10 Close-out]
  E05 --> E10
  E06 --> E10
  E07 --> E10
  E08 --> E10
  E09 --> E10
  E10 --> E11[E11 Improvements<br/>with new API]
```

- **Critical path:** E01 → E02 → E03 → E05 → E04 (reading pane) → E10, about 15–20 team-weeks. Total about 28–38.
- **After E03, the screen epics are independent and run in parallel** (§11 Q2), each in its own worktree and branch. Start order: E05, E04, E07, E09, E06, E08 (the most-used pages first). Files many epics touch (`app/navigation.ts`, the message catalogues, `ar.json`, the generated client, the visual baselines) merge often and in small PRs, `ar.json` by unioning keys; only one worktree runs the local Compose stack at a time.
- **Inside E01–E03 too:** the font and token work runs beside the R1 spike, and the kit's components are built in parallel once the spike settles the primitive library.
- **The backend items (§5) are small reads.** Each lands in the epic that needs it, as an expand-only API change, and the web client is regenerated.
- **Each screen epic ships whole areas.** Old and new styles may sit side by side for a while after E02: the sweep moves every page to the new tokens and controls at once, so nothing looks half-way, and then the epics restructure the pages one area at a time.

---

## 3. Epic scope highlights

What each screen epic must get right. The detail goes into its own `design.md`.

- **E04 Home and Inbox.**
  - The four Inbox boards (Main, Watching, Team, My actions) are one board with a `tab` tweak: build one list component.
  - Not drawn on the boards, so to be designed in the epic:
    - the row ⋯ menu (Claim, Release, Watch per NOTES);
    - the Memo type and Due filter popovers;
    - the phone Filters sheet;
    - sort options other than Due first.
  - Where the reading-pane switch and the next-task choice are remembered (§6 R5).
- **E05 Memo pages.**
  - The right column changes with the state:

    | State | Right column |
    |---|---|
    | In review, approver | Your decision |
    | In review, initiator | Waiting for approval |
    | Returned | Back with you |
    | Approved, closed | Final record and approvals |
    | Stopped | Stopped at step N |

    Then the route, committees, and people with access.
  - The dialogs keep `ActionDialog`'s rules (an idempotency key per open, the remark optional or required by action).
  - Next task applies to every decision that leaves the task. The boards show it only on approve / return / reject; extend it to recommend, send back, forward and answer.
  - The header "More options" menu holds the actions the boards drop from the task card: Claim, Release, Watch, Raise classification.
- **E07 Administration.**
  - Build the versioned-editor shell first, from the four existing `VersionPanel`s (`MemoTypePage`, `WorkflowDefinitionPage`, `DoaPage`, `ForumTypePage`).
  - The Administration overview lists 19 entries, not 18; Records › Audit is missing on the desktop board.
  - Email: the retry line follows the backend (8 attempts). Saving only checks the format; only "Send a test email" reaches the server, so the board's "the server checks the settings when you save" is not used.
- **E09 Committee pages.** Three behaviour changes:
  1. **One document viewer** for papers, minutes copies, the record and the template preview, with zoom. The template preview moves from a dialog to full screen; still no download.
  2. **Correct and History of a decision** move into dialogs; today they are inline.
  3. **"Next meeting" on My committees**, from `GET /me/meetings` (no new endpoint).

  Long forms move to side sheets: New committee, Edit, Clone, Cover sheet, New action, Action edit, Correct the decision, Your declaration. Also drop the agenda builder's stale "from the next release: conflicts of interest" line, which is the app's own copy.

---

## 4. Design defects to fix before or while building

The boards are the source of truth, but these contradict the code or each other. Each is fixed in the design files (`.dc.html` or `NOTES.md`) in the epic that builds the page, and recorded in its log.

| # | Where | Problem | Fix | Fixed in (checked at E10 T4) |
|---|---|---|---|---|
| D1 | Every board | Product shown as "Memo & Meetings"; the app shows `memo` and "Memo & Meeting Management" | "Memo & Meetings" everywhere on screen (§11 Q4); the app changes, not the boards | E01 T2 (#271): `app.name` and the page title are "Memo & Meetings" in English and Arabic |
| D2 | Inbox boards vs about 65 others | The bell is a dropdown on the Inbox, a link everywhere else | Rules §5 says dropdown on desktop, page on phones: apply that everywhere | E03 T4 (#286): the bell panel on desktop, the Notifications page on phones; the behaviour note in NOTES at E03 T9 (#291) |
| D3 | NOTES, Branding | "Saving asks for step-up, as the app does": neither the app nor the backend does | Correct NOTES; no step-up added | E07 T10 (#333): Branding saves without step-up, as before; NOTES corrected at E07 T12 (#358) |
| D4 | OrgEmail | "Tried again up to five times" (the backend allows 8); "the server checks on save" (it does not) | Follow the backend | E07 T10 (#333): Email follows the backend (8 attempts, the test email checks the server); `OrgEmail` boards at E07 T12 (#358) |
| D5 | AdminOverview | 18 entries in five groups; the app has 19 in six; Audit missing on desktop | Follow `navigation.ts` | E07 T3 (#334): 19 entries in the seven sections of `adminSections`; `AdminOverview` boards at E07 T12 (#358) |
| D6 | OrgLanguage | `unsaved` and `error` tweaks render nothing | Each Save gets its own bar state | E07 T10 (#333): a Save bar for the defaults and one for the terms; `OrgLanguage` boards at E07 T12 (#358) |
| D7 | Notifications | "Show older" breaks the Show more rule; NOTES 6 lists four categories, the board five (Meeting invitations) | Show more; five categories | E06 T2 (#365) and T4 (#361): five categories and Show more in the app; NOTES 6 at E10 T4. The `Notifications` boards still say "Show older" on `master` at E10 T4: E06's close (T10) redraws them |
| D8 | Sent vs Returned | Two wordings of Withdraw | One wording, from the app's catalogue | E05 T20 (#332): "Withdraw" on `Returned`, "Reason (optional)" on `Sent`, as the catalogue |
| D9 | MemoParts vs state boards | People with access grouped two ways; Co-authors and Declared interests shown only on MemoParts | One grouping (Authors, Copies, Shared); both panels in the right column when they have entries | E05 T15 (#305) in the app; `MemoParts` and the state boards at E05 T20 (#332) |
| D10 | Sent, Closed, Draft | The sidebar's persona doesn't match the viewer | Boards only; no code impact | E10 T4: `Sent`, `Closed` and `Draft` show their initiator, Tanvir Ahmed, in the account menu and his sidebar (`tools/e10_persona.py`; NOTES, consistency pass). Their phone boards draw neither |
| D11 | Rules §11 vs Action / Minutes | Long forms drawn as 560 px dialogs | Side sheets (§3 E09) | E09 T4 (#354), T7 (#348) and T10 (#341): New committee, Edit, Clone, Cover sheet, Correct the decision, New action and Action edit as side sheets; the committee boards at E09's close (T13, #370) |
| D12 | Analytics | The committee select shows for oversight only on the board; the app shows it whenever there is more than one committee | Keep the app's rule | E09 T11 (#349) keeps the app's rule; NOTES at E10 T4: the board's member sits on one committee, so it draws no select |

---

## 5. API changes

NOTES items 1–13 are needed by this version, and 14–15 by E11. Reading the boards against the code found more reads that `NOTES.md` says are "nothing new" but are not. All of them are expand-only.

| # | Need | Epic | Recommendation |
|---|---|---|---|
| NOTES 1–5 | Inbox: counts, the action per task (Approve or Recommend), memo type name, sender, filters | E04 | Build |
| NOTES 6–7 | Notifications: unread and category filters, context in params | E06 | Build (five categories, D7) |
| NOTES 8 | Watching: the memo's status | E04 | Build |
| NOTES 9 | `SESSION_ENDED` problem reason on 401 | E03 | Build |
| NOTES 10–11 | Last seen per person per memo, what changed since, `unread` on inbox and watching | E05, E04 | Build (a new table; RLS; volume budget) |
| NOTES 12–13 | Operator: `hasAdmin` and status filters on the list, the organisation's name on platform audit entries | E08 | Build |
| X1 | Totals on Watching, Team, Open tasks; Home's "Returned to you" and "Your memos in review" | E04, E07 | Build: totals on the same queries |
| X2 | Open tasks: the memo type name, blocked tasks first | E07 | Build |
| X3 | Reassign: eligibility per candidate ("Already on the route", "Not cleared") | E07 | Build: a check endpoint over the existing rules; today it is refused after submit |
| X4 | Route: a committee entry with the meeting's date (`RouteEntryView`) | E05 | Build |
| X5 | Start a follow-up memo, linked on creation | E05 | Build: an optional `followsUp` on create, in one transaction |
| X6 | Draft: the missing position for "Add Managing Director"; DoA simulator: positions and acting-for | E05, E07 | Build: extend `DoaPreviewView` and `DoaSimulationGroup` |
| X7 | Memo tab counts and summaries ("12 people", "8 notes over 2 rounds") | E05 | Build: counts on `MemoView` |
| X8 | List and queue members: the current holder or "Vacant" | E07 | Build: on `ListMemberView` / `QueueMemberView` |
| X9 | Memos running on each workflow version | E07 | Build: one count |
| X10 | `countPer` on `NumberSeriesView` | E07 | Build |
| X11 | Audit: object labels and change summaries | E07, E08 | Show type and id as today, with a label only where the entry carries a name; sentences are IMPROVEMENTS 37 and 43, later |
| X12 | Operator: the organisation's full web address; the operator's name and email on platform audit | E08 | Build: the platform's base domain in config, sent with the registry |
| X13 | Document: who else is editing (co-editor avatars) | E05 | Not now (IMPROVEMENTS 13); the avatars are left out |
| X14 | Sign-in with single sign-on | E06 | Hidden until Phase 1b E01 |
| NOTES 14–15 | My committee work; committee type draft impact | E11 | §10 Q6 |

---

## 6. Research list

Each item is answered in the `research.md` of the epic shown, with sources and access dates. Versions are checked against official sources, never taken from this plan or from memory.

| # | Question | Epic |
|---|---|---|
| R1 | **shadcn under `style-src 'self'`.** Checked so far: Radix Select always mounts `RemoveScroll`, which injects a `<style>` element, so stock shadcn Select fails the CSP fixture; Popover does so only when modal. **Base UI (checked in `@base-ui/react` 1.9.0 and `@base-ui/utils` 0.5.0, 2026-11-29):** it locks scrolling through the element's style object (CSSOM, which `style-src` allows), not a `<style>` element; only Select and ScrollArea render a small `<style>` to hide scrollbars, and `CSPProvider disableStyleElements` turns that off (the rule then goes in our stylesheet). Chosen (§11 Q3). To prove in the spike: shadcn's Base UI variants through the CLI; how Base UI's modal marks the background (`markOthers`: `aria-hidden` or `inert`) against axe's `aria-hidden-focus`, the other reason for ADR-0021; Drawer on phones; toasts (Base UI Toast instead of Sonner if Sonner injects styles); cmdk or Base UI Combobox; OTP field; the date picker. Fallback for any component that fails: our own `<dialog>` surface with shadcn's look and API | E01 |
| R2 | **Fonts:** the Geist licence and how to self-host it; an Arabic face that pairs with it (IBM Plex Sans Arabic as today, or Noto Sans Arabic); subsetting; the effect on LCP | E01 |
| R3 | **shadcn CLI with Tailwind 4 and React 19**, `components.json`, the neutral theme, and how generated files sit next to our owned ones | E01 |
| R4 | **The bundle:** what cmdk, input-otp, the date picker and the fonts add against NFR P5 (first-route JS ≤ 250 KB gzip, about 199–242 KB today); code-splitting the admin and committee kits | E01, E02 |
| R5 | **Where per-person choices live** (the reading pane, next task, the Inbox tab and sort): browser storage vs a small preferences API, against the no-tokens-in-browser rule (preferences are not secrets) | E04 |
| R6 | **Last seen at volume:** a row per person per memo; writes on every open; the "since" diff from history; the index and the budget at 1,000,000 memos | E05 |
| R7 | **The PDF viewer:** continuous pages or one at a time, zoom, keyboard paging, virtualised rendering with PDF.js | E09 |

## 7. Planned ADRs

Numbers are given when written, from ADR-0071.

| ADR | Decision | Epic |
|---|---|---|
| ADR-SHADCN-CSP | shadcn/ui on Base UI under the strict CSP: the primitive library, `CSPProvider`, modal surfaces on Base UI, any fallbacks to our own `<dialog>` (amends ADR-0021) | E01 |
| ADR-TOKENS | The neutral tokens, Geist and its Arabic pairing, density, tenant branding of `--primary` (replaces the Phase 1a E01 "Ledger" tokens) | E01 |
| ADR-LAST-SEEN | Last seen and unread: data model, writes, retention, what "changed since" includes | E05 |
| ADR-PREFS | Per-person UI preferences, if R5 chooses the server | E04 |

---

## 8. Exit criteria

1. **Every board has its page.** Every route on the boards matches its board on desktop and phone, in light and dark, in every tweak state the board shows. The boards' known defects are fixed as in §4.
2. **Every control is a kit component.** No native `<select>` is left, every list pages with Show more, and every form validates with TanStack Form under `noValidate`.
3. **The CSP and accessibility hold.**
   - The CSP is unchanged, and the e2e CSP fixture is green on a page that opens every modal surface.
   - axe shows zero serious or critical violations in both themes.
   - The keyboard and reflow pass is done; Arabic is right-to-left on every page.
4. **API 1–13 and X1–X12 are built.** Each is in OpenAPI, the client is regenerated, and each has its tests (authorisation matrix, RLS and performance budgets for the new reads).
5. **CI and dev are green.** All e2e journeys pass in CI and against dev, the visual baselines are re-rendered on the new design, NFR P5 is met, and the nightly and `load` stages are green on `master`.
6. **The design is checked with people.** A moderated usability walkthrough of Home → Inbox → memo decision with next task, one admin change with review, and a meeting page on a phone. The design docs, runbooks where screens changed, the demo script and the retrospective are written.

### Exit status (E10 T5, 2026-12-07; updated at E11 T9)

**E01–E11 are built and the redesign is closed** (2026-12-20): the owner's walkthrough met criterion 6 (E10 decision 6). The evidence for each criterion is in `retrospective.md`.

| # | Status |
|---|---|
| 1 | **Met.** All 166 boards map to a route and the PR that built it (`epic-10-close-out/log/boards.md`); D1–D12 are fixed (§4) |
| 2 | **Met.** The kit guards and "no Previous / Next" are tests, with no exception (E10 T2) |
| 3 | **Met.** The CSP is unchanged; every route passes axe, the CSP fixture, Arabic right-to-left and the reflow check in E10 T2's sweep; the full matrix ran once |
| 4 | **Met.** API 1–13 and X1–X12 built, each with its PR in NOTES (X11 limited, X13 waits, Q5); NOTES 14–15 too, in E11 (#380, #387) |
| 5 | **Met, P5 included.** **NFR P5 is met** (E11 T5 #381, T7 #387), by Lighthouse's count against 256,000: **225,797** bytes on `/`, **203,804** on `/login`, **237,498** on Home signed in and **241,082** on Home with the secretary's card; the PR stage checks it (`e2e/budget/first-page.spec.ts`) and the nightly's Lighthouse budget is 256,000 again. E10's runs: `ci` and `deploy-dev` green on `master`, every journey against dev without the `@local-stack` tests (which CI runs) green (`epic-10-close-out/log/T05.md`). After #387 (`retrospective.md`, "E11's master-only runs and dev"): #387's merge failed `ci` on a test race (47724778592), fixed by #389; then `ci` 47729505698 on 64f50c10, `deploy-dev` 47730938085, the nightly 47728796372 (16 of 16 jobs, Lighthouse at 256,000) and `load` 47728800716 (8 of 8) on 46c76734, and every journey against dev on 2026-12-07 (375 passed and one session fixture refused on dev's clock skew, fixed in the runs PR and rerun green). The baselines are re-rendered, E11's new screens included (E11 T9) |
| 6 | **Met** (2026-12-20): the owner's walkthrough is done (`epic-10-close-out/ux-review.md`). The docs, runbooks, demo script and retrospective are written |

---

## 9. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | **The CSP blocks a shadcn component** late, after pages use it | E01's spike proves every Base UI component against the CSP fixture and axe before E02 builds on it; a failing one falls back to our `<dialog>` surface |
| R2 | **Big-bang churn:** the sweep touches about 140 files and every baseline; journeys break on changed labels and structure | The sweep is mechanical and lands per area in small PRs; journeys use roles and names, which the boards keep; baselines re-rendered per area with "baseline mode all" |
| R3 | **The Phase 4 exit walk and the redesign overlap:** the owner walks a UI that is about to change | The walk can happen at any time on dev; it is easiest before E05 and E09 restructure the memo and committee pages. The committee cycle journey (`committee-cycle.spec`) stays green throughout |
| R4 | **Phase 1b and the M1 security gate wait** about 28–38 team-weeks (§11 Q1) | Parallel screen epics shorten it (§2); 1b then builds its screens in the finished kit; the ASVS rows stay current so the one pen test still covers everything |
| R5 | **Bundle over NFR P5** with fonts and new libraries | R4 measured in E01; admin and committee kits code-split; Lighthouse CI in the nightly |
| R6 | **The boards drop behaviour** and a builder takes the drop literally | §1: nothing is removed; each epic's design lists what the boards leave out and keeps it |
| R7 | **Density 32 px hurts older, occasional users** (`AGENTS.md §3.7`) | The meeting page stays at 44 px buttons and 17 px text (Rules §11); IMPROVEMENTS 20 (text size, density) is noted for later; the walkthrough includes an occasional user |
| R8 | **Last seen writes** on every memo open add load | R6 measured; one upsert per open, no history; the inbox `unread` flag computed in the same query |

---

## 10. Open questions for the human

Recommendations first.

- **Q1 — Order.** Recommended:
  1. You walk the Phase 4 committee cycle on today's UI (its exit criterion 3).
  2. Redesign E01–E03 (foundations, kit, shell).
  3. Phase 1b, with its screens built in the new kit.
  4. The redesign's screen epics, beside 1b where they don't touch the same pages, then Phase 3 E07.

  The alternative, 1b first, means building 1b's sign-in, admin and console screens twice.
- **Q2 — Gate delegation.** Recommended: delegated, as in Phases 1a–4. The canvas is the approved screen design, so no screen-flow review is needed before build. You check the new shell and one memo page on dev after E05.
- **Q3 — The CSP stays as it is.** Recommended: keep `style-src 'self'` and ADR-0021. Modals stay on `<dialog>` with shadcn's look and API, and any shadcn component that injects styles is replaced (§6 R1). The alternative, a style nonce, means nonce plumbing in nginx, Vite and every customer's proxy.
- **Q4 — The product's name on screen.** The boards say "Memo & Meetings"; the app says `memo` and "Memo & Meeting Management". Recommended: one catalogue string, chosen by you, used everywhere. Which one?
- **Q5 — The extra API reads (§5 X1–X12).** Recommended: build them. Each is a small, read-only, expand-only change, and the alternative is to cut what the boards show. X11 (audit sentences) and X13 (co-editor presence) wait.
- **Q6 — E11 (the secretary's card and the committee type impact).** Recommended: in this work, as its last epic. Both are designed and high-value (IMPROVEMENTS 58 and 33 are High), but both need new endpoints.
- **Q7 — Fonts.** Recommended: Geist for Latin script, with IBM Plex Sans Arabic kept for Arabic (already self-hosted and tested), subject to R2.

**Assumptions** (say if any is wrong):
- **A1:** nothing the app does today is removed (§1).
- **A2:** English and Arabic as today; no new locale.
- **A3:** no pilot users exist. The usability walkthrough is with you and anyone you choose.

---

## 11. Approval

Approved by the owner on 2026-11-29: "ok go with your recommendations". Q1–Q4 were asked again the same day in short form; the answers below replace the first ones.

### Answers to open questions
- **Q1 — Order:** **the whole redesign first** (E01–E11), then Phase 1b, then Phase 3 E07. The Phase 4 walk is the owner's at any time (§9 R3).
- **Q2 — Gate delegation:** delegated, as in Phases 1a–4, **and the work runs in parallel as much as possible** (§2). The canvas is the approved screen design. The owner checks the new shell and one memo page on dev after E05.
- **Q3 — Components:** **shadcn on Base UI** under the unchanged CSP (`style-src 'self'`), after E01's spike (§6 R1). The owner asked first whether Base UI has Radix's problem: the problem is Radix's scroll lock, not shadcn, and Base UI locks scrolling without a `<style>` element. A component that fails the spike falls back to our own `<dialog>` surface.
- **Q4 — The product's name on screen:** **"Memo & Meetings"**, as on the boards: one catalogue string used everywhere (D1). The package, image and code names stay `memo`.
- **Q5 — The extra API reads:** X1–X12 are built; X11 is limited to labels the entry carries; X13 waits.
- **Q6 — E11:** in scope, as the last epic.
- **Q7 — Fonts:** Geist for Latin script, IBM Plex Sans Arabic for Arabic, subject to R2.
- **A1–A3** stand.
- **Q8 — The first page's script (2026-12-06):** the redesign took it over NFR P5; #368 brings it to about 302 KB by Lighthouse's count. The owner kept P5 at 250 KB. The nightly's budget holds at 310,000 bytes (306 KB measured, plus a little room) until E11 brings the first page back under 250 KB. **Done in E11 T5:** about 226 KB on `/`, 204 KB on `/login` and 238 KB on Home signed in, by Lighthouse's count; a PR-stage check (E11 T4) fails over 256,000 bytes, and the nightly's budget is back to 256,000, on `/` and `/login`. Home with the secretary's card (E11 T7) is 241,082 bytes. P5 is met (§8, criterion 5).
- **E11 (2026-12-07):** built in #380, #381 and #387, as planned in #379 (Q6). The redesign E01–E11 is built; next Phase 1b (Q1), with the owner's walkthrough still to come (§8, criterion 6).
- **Close (2026-12-20):** the owner reported the walkthrough done; criterion 6 is met and the redesign is closed. The same day the owner moved Phase 1b to Phase 7, so Q1's "then Phase 1b, then Phase 3 E07" no longer holds; the next phase is the owner's choice (`STATUS.md`).
