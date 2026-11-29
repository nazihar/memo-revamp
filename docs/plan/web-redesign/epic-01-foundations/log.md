# E01 Foundations — log

## 2026-11-29 — Plan
- The redesign plan was approved (`../overview.md §11`). The gate is delegated, so this plan goes straight to build.
- Research R1–R4: Radix's scroll lock injects `<style>` (blocked by our CSP); Base UI's does not. Base UI's only `<style>` elements are turned off by `CSPProvider`. shadcn has defaulted to Base UI since July 2026, and its Base UI Drawer and Toast need neither vaul nor Sonner. Geist has no Arabic glyphs, so IBM Plex Sans Arabic is kept.
- ADR-0071 (shadcn on Base UI under the strict CSP) and ADR-0072 (tokens, Geist, density) are proposed. T1 confirms ADR-0071; T5 accepts ADR-0072.
- Open until T1: how Base UI's modal marks the page behind it, checked against axe's `aria-hidden-focus`.

## 2026-11-29 — T2 and T3 (tokens, fonts, name)
- **Tokens** (`web/src/styles/tokens.css`): the Rules' neutral palette, light and dark, under the shadcn names (`--background`, `--foreground`, `--card`, `--popover`, `--muted`, `--primary`, `--secondary`, `--accent`, `--border`, `--input`, `--ring`, `--destructive`, the `--sidebar-*` set, the status pairs). The boards' extensions keep their names (`--hover`, `--active`, `--chip`, `--border-strong`, `--text-1..3`, `--info-bg/fg`), all mapped to Tailwind colours. `--accent` is `--hover`, so every `bg-accent` hover and selected state takes the boards' hover surface. Charts: `--series-1`, `--series-2` and `--critical` as in the Rules; `--chart-1` and `--chart-2` are aliases. The Phase 0 health aliases stay.
- **Radii:** `--radius` 10 px, so `rounded-xs` 4 (checkbox), `-sm` 6 (badge, menu item), `-md` 8 (button, input), `-lg` 10 (card), `-xl` 12 (dialog), `-2xl` 16 (bottom sheet). Before, `-sm`/`-md`/`-lg` were 4/6/8 px, so every rounded corner grows by 2 px.
- **Changed for contrast** (checked with the WCAG formula of `lib/contrast.ts` on every surface the app pairs them with):
  - Light `--muted-foreground` `#6d6d6d` (Rules `#737373`: 4.35:1 on `--muted`, 4.16:1 on `--hover`/`--accent`, so meta text in hovered or selected rows failed). `#6d6d6d` is the nearest grey at 4.5:1 on both (5.10:1 on the page). Dark `#a1a1aa` passes everywhere (5.3:1 or more).
  - Light `--ring` `#8a8a8a` (Rules `#a3a3a3`: 2.5:1 on the page; a focus outline needs 3:1, WCAG 1.4.11). `#8a8a8a` is the nearest grey at 3:1 on the page, `--sidebar`, `--muted` and `--hover`. Dark `#a1a1aa` is 7.8:1.
  - Red text: `--destructive` (`#dc2626`, white text 4.83:1) is a fill. As text it is 3.87:1 on the dark card and 4.47:1 on its own light tint (`bg-destructive/5`). `text-destructive` (119 uses) now takes `--status-danger-fg` (`#b91c1c` / `#f87171`, 5.98:1 and 6.58:1 on those tints) through Tailwind's `--text-color-destructive` theme key, read before `--color-destructive` for text only (Tailwind 4.3.3 source); `bg-` and `border-destructive` keep the fill. A Tailwind upgrade that dropped that key would fall back to the fill colour, and axe would report it on the dark pages.
  - Accepted as in the Rules (not text): `--input`/`--border` `#e5e5e5` and `--border-strong` are under 3:1 against the card, as Ledger's `#c7cdd6` was; inputs keep their label and focus ring. `--series-2` is 3.20:1 on the light card, `--critical` 3.89:1 on the dark card (non-text, 3:1).
- **Branding:** `BrandingApplier` sets `--brand-light`/`--brand-dark` only when `brandFitsPrimary` (`lib/contrast.ts`) finds 4.5:1 with that theme's `--primary-foreground` (`#fafafa` / `#09090b`); otherwise it removes the property and the neutral primary shows (the logo is unaffected). Tests: `lib/contrast.test.ts` (both themes, above and below 4.5:1, a light colour that passed the old check against white but fails on `#fafafa`, malformed values) and `BrandingApplier.test.tsx` (both applied; both refused with the logo still shown and stale values removed; one theme applied, the other neutral).
  - Not changed: the Branding page's live checks (`BRAND_CHECKS`) and the server's validation (`Branding.kt`) still use the Ledger values. Moving them to `#fafafa`/`#09090b` (text) and `#ffffff`/`#09090b` (page) is a backend change; noted for T5 or E02.
- **Fonts:** `@fontsource-variable/geist` and `@fontsource-variable/geist-mono` 5.3.0 (OFL-1.1, exact pins, licence exceptions and OFL texts at `/licenses/` like Plex's) replace `@fontsource/ibm-plex-sans`, which is removed with its imports, OFL text and exception. Plex Sans Arabic 5.3.0 stays, imported as its **Arabic subset only** (`arabic-{400,500,600}.css`): with the full files, Plex's own Latin glyphs won on Arabic pages and Latin text did not render in Geist. Stacks: `--font-system` Geist Variable first, `:lang(ar)` Plex Sans Arabic first; `font-mono` is Geist Mono Variable, so the 21 references and codes already marked `font-mono` take it.
  - Files: the build ships 17 font files (11 Geist/Geist Mono woff2 subsets, 3 Plex Arabic woff2 plus their 3 woff fallbacks) instead of 60. Checked in Chromium on the e2e build: English `/patterns` and `/status` load one file (`geist-latin-wght-normal`); Arabic loads the three Plex Arabic weights and `geist-latin-wght-normal`; body text is Geist in English and Plex Sans Arabic in Arabic, `font-mono` resolves to Geist Mono; no request leaves the origin.
- **Name:** `app.name` is "Memo & Meetings"; Arabic "المذكرات والاجتماعات" (was "إدارة المذكرات والاجتماعات", "Memo and meeting management"); the page title in `index.html` too. Catalogues regenerated (`pnpm i18n`).
- **Bundle:** first-route JS 168.8 KB gzip before and after (entry script plus its modulepreloads in `dist/index.html`, gzip level 9); the main stylesheet 12.19 → 11.50 KB gzip.
- **Checks:** lint, typecheck, `pnpm i18n`, build: clean, no new warnings. Vitest: 597 tests. Two full runs on a machine shared with a parallel build hit load timeouts (15 route tests, then 2: the dashboard and the delegation-of-authority list); each of them passes when its files are rerun. E2E `visual` and `pseudo` projects (95 tests, API mocked) against the e2e build with `--ignore-snapshots`: all pass, so no axe or CSP failure in light, dark, English, Arabic and en-XA. Baselines were not rendered (T5).
- **For T4 and T5:** `bg-accent` is now a quiet grey (`#f0f0f0` / `#1c1c1f`), so selected states that relied on Ledger's blue accent (the active nav item, the import step, the chosen memo type) are now told apart by weight and border only; E02/E03 restyle them. `text-accent-foreground` is the foreground colour. `--status-neutral-fg` is near-black (`#171717`). `bg-popover` had no Tailwind colour before (the note editor's menus were transparent); it is now the card.

## 2026-11-29 — T1 (spike: shadcn on Base UI under the CSP)
- **Setup:** `web/components.json` (style `base-nova`, Base UI, `baseColor` neutral, `cssVariables`, `rtl`, aliases `@/components`, `@/lib/utils`, `@/lib`, `@/hooks`; `ui` is `@/components/ui/base` until E02, so no current screen changes). `shadcn init` would have rewritten `index.css` and `lib/utils.ts`, so it ran in a scratch copy only; `add` ran in `web/` with `shadcn@4.23.1`. The root `tsconfig.json` gains `compilerOptions.paths`, which the CLI reads.
- **Added:** dialog, alert-dialog, sheet, drawer, select, combobox, popover, dropdown-menu, tooltip, toast, calendar, scroll-area (plus button, input, textarea, input-group) under `web/src/components/ui/base/`, each with a first-line comment naming the command. Packages, exact pins: `@base-ui/react` 1.9.0 (with `@base-ui/utils` 0.5.0, `reselect` 5.3.0), `react-day-picker` 10.0.2 (with `@date-fns/tz` 1.5.0), `date-fns` 4.4.0. The CLI's `cn` 0.5.2 and `input-otp` 1.5.0 were not kept. Rows in `docs/dependencies.md`; all MIT, so no licence exception.
- **Root:** `main.tsx` renders `<CSPProvider disableStyleElements>`; `LocaleProvider` renders Base UI's `DirectionProvider` with the page's direction. The end of `index.css` has Base UI's `base-ui-disable-scrollbar` rule and what the CLI's files take from `shadcn/tailwind.css` (`data-horizontal`/`data-vertical`, `no-scrollbar`). After merging T2/T3 the components use the new `--popover` and `--secondary` tokens directly.
- **Gallery:** a "Primitives (Base UI)" section, last on `/patterns` (the visual spec's section indexes 0, 2 and 4 are unchanged), with a trigger per surface; strings in the catalogue with Arabic.
- **Results** (research §R1, "T1 spike results"): every modal surface (Dialog, AlertDialog, Sheet, Drawer) passes the CSP fixture and axe in light and dark, English and Arabic; Tab stays inside, Escape closes, focus returns; the destructive AlertDialog starts on Cancel. **`aria-hidden-focus`:** Base UI puts `aria-hidden` on the containers outside the popup (not on `#root`); axe reports it as "needs review" while a modal is open, so no violation. Popover, menu, tooltip, toast, Select, ScrollArea and Calendar pass too.
- **Failed, with the fallback:** shadcn's Input OTP (`input-otp` appends a `<style>`, blocked by `style-src-elem`) → Base UI's `OTPField` with shadcn's look (`ui/base/otp-field.tsx`). The Combobox with its search field on the page fails axe `aria-hidden-focus` (Base UI hides the page while the list is open but leaves it tabbable) → the search field in the popup (shadcn's "Combobox in Popup"), which passes. No modal needs our `<dialog>` fallback. ADR-0071 amended and kept proposed until E02 builds the two replacements.
- **Also found:** Base UI's Tooltip is visual only (no `role="tooltip"`, no `aria-describedby`); the toast is announced by a polite live region and its close button is `aria-hidden` until focused; focus guards return focus on the next animation frame, so the e2e spec waits after each key; Combobox has an English "Dismiss" for screen readers that we cannot translate.
- **Tests:** `ui/base/base-ui.test.tsx` (10: the four modals' focus, Tab, Escape and return; the destructive AlertDialog; Select arrows, type-ahead, Enter, Escape; Combobox filter, arrows, Enter, Escape; the toast's live region). `e2e/smoke/primitives.spec.ts` (5: every surface in light/dark × English/Arabic with the CSP fixture and axe after each opens, and the Drawer on a 390 px phone); no screenshots. `patterns.spec` finds the form's Code field with `exact: true` now that "Verification code" is on the page.
- **Bundle** (research §R4): entry script and modulepreloads 168.8 → 169.1 KB gzip; everything the first route downloads without a backend 198.4 → 199.4 KB (budget 250). The gallery's own chunk grows from 18.0 to 143.6 KB gzip.
- **Checks:** `pnpm install --frozen-lockfile`, lint (no warnings), typecheck, `pnpm i18n`, build: clean. Vitest 607 tests; on a machine running builds beside it, two full runs each had failures in unrelated route tests: the meeting page and declarations (load timeouts; they pass when their files are rerun) and the officer's close-agreed test, which also fails about one run in five on `master`: it checked focus right after `findByText`, before the effect that moves focus. It now waits for the focus (`officer.test.tsx`); afterwards the file passed 9 of 10 runs, and the one failure was not captured, so the file may hold another timing-sensitive test. E2E against the e2e build on a fresh preview port: smoke `primitives` and `patterns` 11/11; `visual` and `pseudo` with `--ignore-snapshots` 95/95.
- **For T4/T5 and E02:** E02 points `aliases.ui` back at `@/components/ui` as it replaces each of our files, and builds InputOTP on `OTPField` and the Combobox with its field in the popup; tooltips only repeat the trigger's name; Sheet's `side` is physical, so pass `left` in right-to-left; measure each component's bundle cost as pages take them (Select and Combobox in a shared chunk). T5 rewrites `components/README.md` fully (its modal rule already describes Base UI).

## 2026-11-29 — T4 (density)
- **Button** (`components/ui/button.tsx`): `sm` 28 px, `default` 32, `lg` 36, `icon` 32, `icon-sm` 28, and `room` 44 px with 16 px text (Rules §11). Icons 14 px in 28–32 px buttons, 16 px in `lg`, 20 px in `room`, 18 px on touch screens; icon-to-label gap 6 px (Rules §4). A Button with no `size` takes its surface's size (`ButtonSizeContext`, `components/ui/button-size.ts`): the `Dialog` footer provides `lg`, so every dialog's buttons are 36 px without a change on each page; `AlertDialog` sets `lg` itself. The memo decision bar (Approve, Return, Reject and the rest) and the decision dialog's two buttons dropped their `min-h-11`/`min-w-11` overrides for `size="lg"`.
- **Inputs, selects, textareas** 32 px; **tabs** 36 px; **menu items** 32 px (were 44); the **checkbox** stays a 16 px box — its target is the label around it or 24 px of space (WCAG 2.5.8's spacing exception), which axe's `target-size` rule (in our `wcag22aa` tag set) checks on every e2e visit.
- **Phones and touch screens:** a `touch:` custom variant in `index.css` (`@media (pointer: coarse)` and `@media (width < 40rem)`) rather than one global min-size rule, so each component's phone size reads in its own classes and a page class (via tailwind-merge) cannot silently undo it. Under it every Button size is at least 44 × 44 px (`touch:min-h-11 touch:min-w-11`, icon sizes `touch:size-11`), tabs and menu items 44 px, inputs 40 px with 16 px text. Design §4 said `default` grows to 40 px; buttons take 44 instead, because the Rules' "44 px for anything tappable" and the T4 acceptance check (every button and link at 390 px) require it; 40 px is kept for inputs, the Rules' "phone secondary … inputs (16px text)". The shorthand `@custom-variant touch (@media (pointer: coarse), (width < 40rem))` compiles to an invalid selector (Lightning CSS warns, the rule is dropped), hence the block form with two `@slot`s.
- **Fixed for the phone check** (the gallery at 390 px): the DataTable sort buttons (32 px) and the navigation links (40 px) get `touch:min-h-11` (sort buttons also `touch:min-w-11`).
- **Focus:** kept the 2 px outline in `--ring` with a 2 px offset rather than the Rules' 3 px ring at 50 %: `--ring` was darkened in T2 to reach 3:1 as an outline, and at 50 % it falls back under 3:1 (WCAG 1.4.11); an outline also survives forced-colours mode, a box-shadow ring does not.
- **`size="room"`** (the person's main actions in the room; their `min-h-11 text-base` overrides removed):
  - `meetings/MeetingPage.tsx` — Join the meeting (keeps `min-h-12 text-lg`, the page's one large button).
  - `meetings/replies/WillYouAttend.tsx` — the reply choices (keep `BIG`); `meetings/replies/CardReply.tsx` — the reply choices on the meeting card.
  - `meetings/page/AgendaView.tsx` — Ask to discuss this item, withdraw that request, and each paper.
  - `meetings/attendance/AttendancePanel.tsx` — mark everyone who said yes as arrived; the per-person arrivals and departures (arrived in person/online, back, apologies, absent, stepped out, back in the room, left).
  - `decisions/DecisionsPanel.tsx` — Decide the consent items together, Correct.
  - `minutes/ReaderCard.tsx` — Read the minutes, No comments, Suggest a correction; `minutes/MinutesCard.tsx` — Open the minutes; `minutes/ReviewCard.tsx` — Read the draft/final, Send back, Ready to circulate, Approve.
  - Not changed: secondary buttons on those pages (Print, What changed, Back to the agenda, Add to calendar, Save note, History, Suggest changes, Not yet, Adopt/Not adopt, the officer panels). They keep their `min-h-11`, so they stay 44 px; E02 can turn them into `room`.
- **Tests that matched `/min-h-11|size-11/` against class names** (officer, declarations, late, officers, register) now match whole classes, since `touch:min-h-11` would otherwise make them pass for any button. The two declarations-sheet checks skip the dialog's own Close (32 px on desktop, 44 px on touch), as the officer test already did.
- **Page-level overrides for E02's sweep:** 310 height or size classes in 110 files fight the new sizes (search: tokens `min-h|h|size|min-w` `-9…-12`, any variant prefix except `touch:`, in `features`, `components` and `routes`, excluding `components/ui` and tests): `min-h-11` 277, `min-h-10` 19, `min-h-12` 3, `size-11` 2, `min-w-11` 2, `size-10` 2, `size-9` 2, `min-w-10` 1, `h-9` 1, `min-h-9` 1. Most are 44 px buttons on the Phase 4 committee pages, which Rules §11 keeps at 44 on the meeting, minutes and attendance pages but not on the officer and register pages; a few are not controls (avatars, the `States` icon tile). None breaks a layout or a test, so none was changed beyond the ones above. By file (count, then lines):

| File | Count | Lines |
|---|---|---|
| `features/decisions/DecisionForm.tsx` | 18 | 387, 457, 471, 490, 505, 539, 584, 616, 648, 711, 746, 754, 771, 810, 859, 882, 944, 968 |
| `features/actions/officer/Tracker.tsx` | 12 | 195, 205, 219, 237, 257, 287, 308, 320, 348, 363, 394, 459 |
| `features/forum-types/ActionsTab.tsx` | 12 | 57, 74, 104, 117, 142, 177, 211, 223, 248, 270, 295, 316 |
| `features/forum-types/MinutesTab.tsx` | 11 | 113, 131, 196, 271, 282, 295, 310, 364, 411, 520, 583 |
| `features/actions/officer/ActionForm.tsx` | 9 | 249, 258, 264, 283, 342, 386, 400, 419, 462 |
| `features/resolutions/ResolutionsTab.tsx` | 9 | 72, 91, 103, 157, 195, 206, 223, 306, 319 |
| `features/decision-register/RegisterPage.tsx` | 8 | 201, 234, 252, 342, 355, 478, 495, 522 |
| `features/meetings/declarations/RegisterPage.tsx` | 8 | 165, 183, 204, 217, 229, 249, 288, 305 |
| `features/meetings/MeetingPage.tsx` | 8 | 100, 142, 146, 151, 156, 161, 269, 336 |
| `features/actions/FollowUpMemos.tsx` | 7 | 97, 190, 193, 249, 260, 360, 401 |
| `features/actions/officer/MeetingActions.tsx` | 7 | 78, 87, 137, 229, 312, 319, 358 |
| `features/minutes/dialogs.tsx` | 7 | 214, 283, 306, 433, 509, 548, 602 |
| `features/actions/officer/OwnerPicker.tsx` | 5 | 36, 119, 124, 155 |
| `features/decision-register/SearchForm.tsx` | 5 | 41, 130, 234, 247, 262 |
| `features/forums/SubmissionsTab.tsx` | 5 | 120, 229, 247, 258, 266 |
| `features/meetings/agenda/AgendaList.tsx` | 5 | 137, 198, 200, 515, 949 |
| `features/meetings/agenda/ItemSheet.tsx` | 5 | 215, 438, 460, 596, 653 |
| `features/meetings/attendance/AttendancePanel.tsx` | 5 | 214, 333, 347, 656, 719 |
| `features/meetings/attendance/EntryDialogs.tsx` | 5 | 128, 141, 356, 391, 435 |
| `features/analytics/PeriodPicker.tsx` | 4 | 42, 72, 85, 93 |
| `features/forum-types/MeetingsTab.tsx` | 4 | 69, 91, 152, 167 |
| `features/meetings/declarations/RecordSheet.tsx` | 4 | 49, 215, 235, 284 |
| `features/meetings/page/MeetingAgenda.tsx` | 4 | 227, 286, 301, 391 |
| `features/meetings/replies/WillYouAttend.tsx` | 4 | 27, 200, 226, 368 |
| `features/memo/InboxPage.tsx` | 4 | 88, 197, 207, 215 |
| `features/resolutions/ResolutionPage.tsx` | 4 | 96, 119, 190, 261 |
| `components/shell/AppShell.tsx` | 3 | 37, 41, 71 |
| `features/actions/ActionDialogs.tsx` | 3 | 142, 145, 176 |
| `features/actions/ActionReportPage.tsx` | 3 | 79, 145, 278 |
| `features/actions/officer/Frame.tsx` | 3 | 69, 78, 113 |
| `features/actions/officer/OfficerActions.tsx` | 3 | 117, 243, 598 |
| `features/decision-register/ExportDialog.tsx` | 3 | 96, 100, 143 |
| `features/forum-types/QuorumTab.tsx` | 3 | 200, 327, 687 |
| `features/forums/MemberSheet.tsx` | 3 | 195, 254, 273 |
| `features/meetings/declarations/MyDeclarationSheet.tsx` | 3 | 135, 144, 155 |
| `features/meetings/MeetingFields.tsx` | 3 | 76, 146, 241 |
| `features/meetings/MyMeetings.tsx` | 3 | 60, 90, 170 |
| `features/memo-types/FieldsTab.tsx` | 3 | 388, 398, 408 |
| `features/memo-types/SettingsTab.tsx` | 3 | 149, 160, 287 |
| `features/minutes/CommentsPanel.tsx` | 3 | 126, 135, 148 |
| `features/actions/ActionLinks.tsx` | 2 | 31, 66 |
| `features/actions/ActionPage.tsx` | 2 | 187, 297 |
| `features/actions/Evidence.tsx` | 2 | 66, 119 |
| `features/actions/MyActions.tsx` | 2 | 54, 82 |
| `features/actions/officer/CloseAgreed.tsx` | 2 | 97, 134 |
| `features/analytics/AttendancePage.tsx` | 2 | 115, 288 |
| `features/analytics/words.ts` | 2 | 23 |
| `features/decision-register/links.tsx` | 2 | 47, 83 |
| `features/decisions/DecisionsPanel.tsx` | 2 | 202, 353 |
| `features/forums/MemberDialogs.tsx` | 2 | 219, 292 |
| `features/inbox/BulkBar.tsx` | 2 | 23, 75 |
| `features/inbox/TeamList.tsx` | 2 | 132, 140 |
| `features/meetings/agenda/AgendaBuilderPage.tsx` | 2 | 222, 237 |
| `features/meetings/declarations/DeclarationsPanel.tsx` | 2 | 38, 61 |
| `features/meetings/declarations/OfficerDeclarations.tsx` | 2 | 49, 230 |
| `features/meetings/replies/RecordDialog.tsx` | 2 | 130, 197 |
| `features/minutes/ApprovedPanel.tsx` | 2 | 48, 595 |
| `features/minutes/MinutesPage.tsx` | 2 | 72, 127 |
| `features/minutes/ReviewCard.tsx` | 2 | 101, 252 |
| `components/page/States.tsx` | 1 | 43 |
| `components/page/TreePanel.tsx` | 1 | 132 |
| `features/analytics/DetailPage.tsx` | 1 | 159 |
| `features/analytics/OverviewPage.tsx` | 1 | 52 |
| `features/auth/AuthLayout.tsx` | 1 | 39 |
| `features/decision-register/NumberCheck.tsx` | 1 | 63 |
| `features/decision-register/RegisterRow.tsx` | 1 | 17 |
| `features/decisions/ConsentDialog.tsx` | 1 | 134 |
| `features/decisions/DecisionText.tsx` | 1 | 96 |
| `features/forum-types/ForumTypesPage.tsx` | 1 | 226 |
| `features/forum-types/PolicyTab.tsx` | 1 | 173 |
| `features/forums/FormDialog.tsx` | 1 | 9 |
| `features/forums/ForumDialogs.tsx` | 1 | 386 |
| `features/forums/ForumsPage.tsx` | 1 | 37 |
| `features/forums/MemberRow.tsx` | 1 | 93 |
| `features/forums/SubmissionPage.tsx` | 1 | 106 |
| `features/health/HealthPage.tsx` | 1 | 94 |
| `features/imports/BatchPage.tsx` | 1 | 129 |
| `features/inbox/Listing.tsx` | 1 | 74 |
| `features/inbox/WatchingList.tsx` | 1 | 44 |
| `features/meetings/agenda/AgendaLink.tsx` | 1 | 21 |
| `features/meetings/agenda/Chair.tsx` | 1 | 417 |
| `features/meetings/agenda/CheckField.tsx` | 1 | 18 |
| `features/meetings/attendance/ItemQuorumDialog.tsx` | 1 | 71 |
| `features/meetings/attendance/QuorumBanner.tsx` | 1 | 122 |
| `features/meetings/attendance/QuorumOverrideDialog.tsx` | 1 | 114 |
| `features/meetings/declarations/DeclareSheet.tsx` | 1 | 122 |
| `features/meetings/declarations/ItemDeclaration.tsx` | 1 | 34 |
| `features/meetings/declarations/LateRequests.tsx` | 1 | 20 |
| `features/meetings/declarations/ReviewSheet.tsx` | 1 | 82 |
| `features/meetings/MeetingsTab.tsx` | 1 | 210 |
| `features/meetings/page/PaperViewer.tsx` | 1 | 44 |
| `features/meetings/page/WhatChanged.tsx` | 1 | 27 |
| `features/meetings/replies/ApologiesDialog.tsx` | 1 | 61 |
| `features/meetings/replies/InvitationsPanel.tsx` | 1 | 131 |
| `features/meetings/replies/ResendDialog.tsx` | 1 | 131 |
| `features/meetings/replies/words.ts` | 1 | 12 |
| `features/meetings/TimeZonePicker.tsx` | 1 | 128 |
| `features/memo/MemoTypeChooser.tsx` | 1 | 70 |
| `features/memo/MetadataFields.tsx` | 1 | 106 |
| `features/memo/notes/NoteSheet.tsx` | 1 | 405 |
| `features/minutes/CopyViewer.tsx` | 1 | 126 |
| `features/minutes/MinutesCard.tsx` | 1 | 92 |
| `features/minutes/MinutesEditorPage.tsx` | 1 | 99 |
| `features/minutes/MinutesToRead.tsx` | 1 | 59 |
| `features/minutes/ReaderCard.tsx` | 1 | 267 |
| `features/minutes/SecretaryPanel.tsx` | 1 | 42 |
| `features/notifications/NotificationBell.tsx` | 1 | 43 |
| `features/search/SearchBox.tsx` | 1 | 266 |
| `features/workflows/builder/StepDetails.tsx` | 1 | 511 |
| `routes/_shell.tsx` | 1 | 41 |

- **Bundle:** first-route JS unchanged; the main stylesheet 11.50 → 11.67 KB gzip (the `touch:` rules).
- **Checks:** lint, typecheck, `pnpm i18n` (no catalogue change), build: clean, no new warnings. Vitest: 602 tests (new: `components/ui/button.test.tsx` — the six sizes, the touch classes, the inherited size, a page class winning; `dialog.test.tsx` — footer buttons `lg`, Close `icon`). One full run on a machine shared with a parallel build hit load timeouts in 8 files (dashboard, imports, meetings, minutes, DOA, officer, attendance, meeting page); all 8 pass (127 tests) when rerun alone. E2E `visual` and `pseudo` projects against the e2e build with `--ignore-snapshots`: 98 passed (95 before plus the new `e2e/visual/density.spec.ts`: at 390 px every visible button, link and tab in the gallery and in the navigation sheet is at least 44 × 44 px, inline links in running text excepted as WCAG 2.5.8 allows; inputs 40 px with 16 px text; at 1280 px a default Button and the filter input are 32 px, a tab 36 px, the dialog's buttons 36 px, and nothing is under 24 px). No axe or CSP failure. Baselines were not rendered (T5).
- **For T5 and E02:** every baseline changes (heights, gaps, icon sizes). The gallery's Primitives section (T1) should take the same `touch:` classes when its shadcn Base UI files are adjusted (their `h-8`/`size-8` have no phone size); `density.spec` will then check them at 390 px. The tightened class-name tests above will fail if E02 replaces a `min-h-11` with `size="room"` without updating them; they should then check for the `room` classes or measure in e2e instead.

## 2026-11-29 — T5 (close, #275)
- **Branding checks on the new tokens** (ADR-0072). The Branding page's live checks (`BRAND_CHECKS`, `lib/contrast.ts`) and the server's save checks (`Branding.LIGHT_CHECKS`/`DARK_CHECKS`) now agree. A colour keeps 4.5:1 with its theme's button text (`--primary-foreground`: `#fafafa`, `#09090b`) and with the page (`--background`: `#ffffff`, `#09090b`), and 3:1 with panels (`--card`: `#ffffff`, `#121214`). The Rules (§2) and NOTES ("Branding": 4.5:1 on the page, 3:1 on panels) together give these checks. Before, both checked against Ledger's `#ffffff`/`#f6f7f9` and `#0d1726`/`#10151d`.
  - The server is still the authority. It refuses a save with the existing `LOW_CONTRAST` field problem and reports identical checks once (in dark, the button text is the page colour). The API and contract do not change.
  - Light is stricter than before: `#767676` was 4.54:1 on white and passed, but it is 4.35:1 on `#fafafa`. Dark is a little looser (`#09090b` is darker than `#0d1726`), and dark matches what `BrandingApplier` already applies at run time. A stored colour that now fails stays ignored at run time and is refused on its next save.
  - The page labels each check ("Text on buttons", "On the page", "On panels", with Arabic). On a refusal, the field shows its first (strictest) problem.
  - Tests: `BrandingChecksTest` (new, 5: the values, the examples, `#767676` in light, a colour that fails everything, the dark duplicate reported once), `BrandingIT` (`#767676` refused at "4.35:1 against #fafafa"), `contrast.test.ts` (the checks and which ones a colour misses), `admin.test.tsx` (the labelled checks as you type).
- **ADRs:** ADR-0072 is accepted, with a note of what T2–T4 changed (light `--muted-foreground` and `--ring`, `text-destructive`, 44 px touch buttons, the outline focus, the branding checks). ADR-0071 is accepted: the spike settled the decision. Its two replacements, InputOTP on `OTPField` and the Combobox with its field in the popup, are E02 follow-ups in its Consequences. The Phase 1a E01 tokens section is marked superseded by ADR-0072.
- **`web/src/components/README.md`** is rewritten for the redesign:
  - where shadcn components come from (`components.json`, Base UI, `ui/base/` until E02);
  - the CSPProvider rule;
  - which of our own components remain, and what is not allowed;
  - tokens, fonts and density (sizes, `touch:`, `room`, `ButtonSizeContext`);
  - react-intl and logical properties.
- **ASVS:** rows for V3.4 (the CSP proof on the Primitives page, the fixture, CSPProvider, fonts from the origin) and V15.2 (the new packages pinned, licence-checked and in the SBOM).
- **Visual baselines:** all 108 were re-rendered (`--update-snapshots=all`) in `mcr.microsoft.com/playwright:v1.64.0-noble`, against the e2e build on a fresh preview port. The file set is unchanged.
  - The render used a copy of `update-visual-baselines.sh` that writes to a separate mount, because on the Windows mount the script's `rm -rf` of `e2e/__screenshots__` half-fails.
  - Reviewed by eye: the memo view (light), the dashboard (dark, RTL), the phone approve sheet (RTL), the form pattern (dark), the status page (RTL) and the phone minutes reader. All show the neutral palette, Geist and Plex Sans Arabic. No page is blank, no font is missing and no page shows an error state.
  - Compare mode in the same image: `visual` + `pseudo` 98/98, with no axe or CSP failure.
- **Bundle (NFR P5):** first-route JS, meaning the entry script and its modulepreloads in `dist/index.html` at gzip level 9, is **169.3 KB** (T1: 169.1), within 250. The main stylesheet is 20.7 KB gzip, up from 11.7 at T4: T1's merge brought the `ui/base` files' Tailwind classes and Base UI's rules. It is outside P5, and E02 should watch it.
- **Checks:**
  - `pnpm install --frozen-lockfile`, lint (after typing one tuple), typecheck, `pnpm i18n` and build: clean.
  - Vitest: 614 tests. The one full run on a loaded machine had 5 load timeouts in route tests (dashboard, decisions, meeting page, declarations, replies). All 5 files pass when rerun alone (55 tests).
  - Backend: `:backend:test --tests '*Branding*' --tests '*Contrast*'` passes (7 tests), and `ktlintCheck` is clean.
  - The full smoke suite against the stack runs in the PR's CI and nightly.
- **Carried to E02:**
  - InputOTP on `OTPField`, and the Combobox with its field in the popup.
  - Point `aliases.ui` back at `@/components/ui` and remove Radix.
  - The 310 page-level height overrides (T4) and `touch:` sizes for the `ui/base` files.
  - Measure each component's bundle cost as pages adopt it (§R4).
- E01 is built. The owner checks the shell after E05, per the plan, so this epic has no `ux-review.md`.
