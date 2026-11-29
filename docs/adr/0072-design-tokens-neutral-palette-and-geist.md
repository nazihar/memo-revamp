---
status: proposed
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
- Follow-ups: the Phase 1a E01 tokens' design note is marked superseded by this ADR.

### Confirmation
- axe contrast checks on every e2e visit, in light and dark.
- A unit test of the brand rule.
- Fonts load only from the app's origin: the CSP fixture and the network log of the gallery run.

## More information
- Geist on Fontsource: https://fontsource.org/fonts/geist (OFL-1.1; package `@fontsource-variable/geist` 5.3.0, accessed 2026-11-29)
- The design rules: `docs/design/web-ui/canvas/project/Rules.dc.html` §2–5, §11
