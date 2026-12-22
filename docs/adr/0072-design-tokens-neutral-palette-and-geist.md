---
status: accepted
date: 2026-11-29
deciders: product owner (approved the redesign plan, 2026-11-29), agent
---

# 0072 — Design tokens: the neutral palette, Geist, compact density

## Context and problem statement
The Phase 1a look ("Ledger": a blue primary, IBM Plex Sans, 40 px controls; Phase 1a E01 design §1) is replaced by the redesign's rules (`docs/design/web-ui/canvas/project/Rules.dc.html`, sections 2–5): shadcn's neutral palette in light and dark, Geist, 32 px controls on desktop and 44 px targets on phones. Tenant branding (Phase 1a E07) sets the primary colour today. Research: `docs/plan/web-redesign/epic-01-foundations/research.md §R2`.

## Decision drivers
- WCAG 2.2 AA in both themes (4.5:1 text, 3:1 non-text).
- Right-to-left and Arabic as today.
- Fonts from our own origin (`font-src 'self'`).
- Tenant branding without breaking contrast.

## Considered options
1. The Rules' tokens as drawn, Geist for Latin and Cyrillic, IBM Plex Sans Arabic for Arabic
2. The Rules' tokens with Noto Sans Arabic
3. Keep Ledger

## Decision outcome
Chosen option: **1**.

- **Tokens:** the Rules' table, in `src/styles/tokens.css` under the shadcn names:
  - `--background`, `--foreground`, `--card`, `--muted`, `--muted-foreground`, `--border`, `--input`, `--primary`, `--primary-foreground`, `--sidebar`, `--ring`, `--destructive`;
  - the status pairs;
  - `--series-1` and `--series-2` (`--chart-1` and `--chart-2` kept as aliases until their last use goes).
  - Dark is the Rules' palette A: `--card` one step above the page.
- **Tenant branding:**
  - The brand colour replaces `--primary` only when it keeps 4.5:1 against `--primary-foreground` in that theme. Otherwise it is used for the logo only.
  - The check is `lib/contrast.ts`, run where the branding is applied.
- **Type:**
  - Geist variable for Latin, Cyrillic and Vietnamese; Geist Mono for references, hashes and codes.
  - IBM Plex Sans Arabic for Arabic (`:lang(ar)` and the font stack).
  - All self-hosted from `@fontsource-variable` and `@fontsource`.
- **Density:**
  - Desktop: controls 32 px by default, 28 px small, 36 px for decisions and dialogs; 14 px body text.
  - Phones: 40 px secondary and 44 px for anything tappable.
  - The meeting, minutes and attendance pages keep 44 px buttons and 17 px text (Rules §11).
- **Radii, shadows and spacing** as in the Rules, sections 4–5.

### Consequences
- Good: one look across every page; shadcn components drop in without re-theming.
- Bad: every visual baseline changes. The denser desktop asks more of occasional users, so the meeting pages stay large and IMPROVEMENTS 20 (text size and density settings) is noted.
- Follow-ups: the Phase 1a E01 tokens' design note is marked superseded by this ADR (done at E01 T5).

### Accepted at E01 T5 (2026-11-29)
Built in E01 T2–T4 (`docs/plan/web-redesign/epic-01-foundations/log.md`). What changed from the decision above, all for contrast or for the phone check:
- Light `--muted-foreground` is `#6d6d6d` and light `--ring` `#8a8a8a` (the Rules' `#737373` and `#a3a3a3` miss 4.5:1 and 3:1 on the hover and page surfaces); `text-destructive` takes the status red (`--status-danger-fg`), the fill stays `--destructive`.
- On phones and touch screens every button is at least 44 × 44 px (not 40 px for `default`); inputs are 40 px with 16 px text. The `touch:` variant carries it, and a Button without a size takes its surface's (`ButtonSizeContext`; dialog footers `lg`). `size="room"` (44 px, 16 px text) is the meeting, minutes and attendance pages' main actions.
- The focus indicator stays a 2 px outline in `--ring` with a 2 px offset (a 50 % ring would fall under 3:1, and an outline survives forced colours).
- Branding: the runtime rule above (`brandFitsPrimary`, `BrandingApplier`) and, from T5, the save checks on the Branding page (`BRAND_CHECKS`) and on the server (`Branding.kt`, which refuses a save): 4.5:1 with `--primary-foreground` (`#fafafa` / `#09090b`) and with the page (`#ffffff` / `#09090b`), 3:1 with the card (`#ffffff` / `#121214`). A colour saved under the old checks that fails is ignored at run time and refused on its next save.
- Every visual baseline was re-rendered on the new tokens and fonts.

### Amended at Phase 5 E08 T6 (2026-12-22): the director scale
Director mode (ADR-0082) is the one exception to compact density. While the director frame shows, `html[data-mode="director"]` sets the root to 112.5% (18 px) from 640 px wide, so every rem size grows by an eighth (`text-base` 18 px, the touch-size controls 49.5 px), and the `touch:` variant also matches inside `[data-mode="director"]`, so controls take their phone sizes there on any screen. Below 640 px the root stays 16 px with the 44 px touch sizes phones already have. No token, colour or font changes: Geist stays, and the full app keeps compact density. Checked by the director size test (controls ≥ 48 px and reading text ≥ 18 px at 1280 px) and reflow at 320 px (`web/e2e/director.ts`).

### Confirmation
- axe contrast checks on every e2e visit, in light and dark.
- A unit test of the brand rule.
- Fonts load only from the app's origin: the CSP fixture and the network log of the gallery run.

## More information
- Geist on Fontsource: https://fontsource.org/fonts/geist (OFL-1.1; package `@fontsource-variable/geist` 5.3.0, accessed 2026-11-29)
- The design rules: `docs/design/web-ui/canvas/project/Rules.dc.html` §2–5, §11
