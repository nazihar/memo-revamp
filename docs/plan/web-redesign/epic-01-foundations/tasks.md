# E01 Foundations — tasks

| # | Task | Size | Depends |
|---|---|---|---|
| T1 | **Spike: shadcn on Base UI under the CSP.**<br>• Set up `components.json` (Base UI, neutral, CSS variables) and wrap the root in `CSPProvider disableStyleElements`.<br>• Add through the CLI: Dialog, AlertDialog, Sheet, Drawer, Select, Combobox, Popover, DropdownMenu, Tooltip, Toast, Input OTP, Calendar, ScrollArea. They go under `components/ui/base/` for now, so no current screen changes.<br>• Build the patterns gallery's Primitives section.<br>• Run the CSP fixture, axe (light and dark, English and Arabic) and the component focus tests.<br>• Record which libraries the CLI pulled in and measure the first-route bundle.<br>• Outcome: ADR-0071 accepted, or amended with fallbacks | M | — |
| T2 | **Tokens.**<br>• The Rules' neutral palette in `tokens.css` under shadcn names, light and dark, with `--series-*`, the `--chart-*` aliases and the extensions (`--hover`, `--chip`, `--text-1..3`, `--info-*`).<br>• Brand colour only at 4.5:1 (`BrandingApplier`) | M | — (parallel with T1) |
| T3 | **Fonts.**<br>• Geist and Geist Mono variable, self-hosted; Plex Sans Arabic kept; `:lang(ar)` stack.<br>• Plex Sans removed.<br>• LCP and bundle checked | S | — (parallel with T1) |
| T4 | **Density.**<br>• Button, Input, Textarea, Select and Checkbox heights per ADR-0072; the phone minimums; the `room` size for the meeting pages.<br>• List the page-level height overrides for E02 | M | T2 |
| T5 | **Close.**<br>• "Memo & Meetings" as `app.name` (and the Arabic string).<br>• Rewrite `components/README.md` (the modal rule and where shadcn files come from).<br>• `docs/dependencies.md` rows; ASVS rows; ADR-0072 accepted.<br>• Visual baselines re-rendered (mode `all`); the full e2e suite green; nightly Lighthouse within P5; log | M | T1–T4 |

**Parallel:** T1, T2 and T3 start together, in separate worktrees; T4 follows T2; T5 joins them.

**Done (2026-11-29):** T1 #274, T2 and T3 #271, T4 #273, T5 the close PR; E01 is built (`log.md`). The `app.name` and `docs/dependencies.md` items of T5 were done with T2/T3 and T1.

## Acceptance criteria
- **T1:**
  - **Given** the Primitives section in an e2e build, **when** each surface is opened and closed in turn, **then** the CSP fixture records no violation and axe reports no serious or critical issue, in light and dark and in English and Arabic.
  - **Given** an open Dialog, Sheet or Drawer, **then** Tab cannot reach the page behind it, Escape closes it and focus returns to its trigger.
  - **Given** the build, **then** the first route's JS is within 250 KB gzip, and the figure is recorded.
  - **Given** a surface that fails any of these, **then** the ADR names it and its fallback.
- **T2:**
  - **Given** light and dark, **then** every text pair in the gallery passes axe contrast.
  - **Given** a stored brand colour below 4.5:1 against the primary text, **then** `--primary` stays neutral and the logo still shows (unit test).
- **T3:**
  - **Given** any page, **then** the font requests go only to the app's origin, and Latin text renders in Geist.
  - **Given** Arabic, **then** Arabic text renders in IBM Plex Sans Arabic and the page is right-to-left.
- **T4:**
  - **Given** a desktop window, **then** a default Button is 32 px tall.
  - **Given** a 390 px window, **then** every button and link in the gallery has a target of at least 44 × 44 px (an e2e check).
- **T5:** every journey passes, baselines are updated, and `app.name` reads "Memo & Meetings" in the frame and the page title.

## Tests to write
See `test-plan.md`.
