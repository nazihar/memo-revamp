# E01 Foundations — design

> Scope: `../overview.md §2` E01. Decisions: ADR-0071 (shadcn on Base UI under the strict CSP), ADR-0072 (tokens, Geist, density). No backend change, no new table, no new endpoint.

## 1. What changes
| Area | Today | After E01 |
|---|---|---|
| Primitive library | Radix (`radix-ui` 1.8.1) for menus, tabs, slot; our `<dialog>` modals | Base UI (`@base-ui/react`) through shadcn's CLI, inside `<CSPProvider disableStyleElements>`; Radix stays until E02's sweep |
| shadcn setup | Hand-copied files, no `components.json` | `web/components.json` (Base UI, style chosen at `init`, `baseColor: neutral`, `cssVariables: true`, aliases to `@/components`, `@/components/ui`, `@/lib`, `@/lib/utils`, `@/hooks`) |
| Tokens | Ledger in `styles/tokens.css` | The Rules' neutral palette under shadcn names, light and dark (ADR-0072) |
| Fonts | IBM Plex Sans 400/500/600 + Plex Sans Arabic | Geist variable + Geist Mono variable + Plex Sans Arabic 400/500/600 |
| Density | 40 px controls, 44 px icon buttons | 32 px default, 28 px small, 36 px decisions and dialogs; phones 40 / 44 px |
| Product name | "Memo & Meeting Management" (`app.name`) | "Memo & Meetings" (overview §11 Q4) |
| Patterns gallery | Ledger components | The new tokens, plus a "Primitives" section that opens every Base UI surface (the spike's proof, kept as a regression page) |

## 2. Tokens
`src/styles/tokens.css` holds `:root` and `.dark` with the Rules' values (§2 of `Rules.dc.html`; the full list is in `docs/design/web-ui/tools/tokens.css`). The board-only names map onto shadcn names:

| Board token | App token |
|---|---|
| `--bg` | `--background` |
| `--fg` | `--foreground` |
| `--muted-fg` | `--muted-foreground` |
| `--primary-fg` | `--primary-foreground` |
| `--ok-bg` / `--ok-fg`, `--warn-*`, `--danger-*` | `--status-ok-bg` / `--status-ok-fg`, `--status-warn-*`, `--status-danger-*` |
| `--subtle` | `--sidebar` |
| `--hover`, `--active`, `--chip`, `--border-strong`, `--text-1..3`, `--info-*` | Kept under these names (extensions beyond shadcn) |

- **Charts:** `--series-1` and `--series-2` take the Rules' values. `--chart-1` and `--chart-2` become aliases, so `analytics/bars.tsx` and the dashboard charts keep working.
- **The `--bar-*` colours of the operator console** (one set for both themes) arrive with E03's operator shell.
- **Tenant branding** (`features/admin/BrandingApplier.tsx`):
  - It sets `--brand-light` and `--brand-dark` through CSSOM, as today. `--primary` in each theme is `var(--brand-…, <neutral>)`.
  - New: the applier sets a brand colour only when `contrast(brand, primary-foreground) ≥ 4.5` in that theme (`lib/contrast.ts`). Otherwise it leaves `--primary` neutral; the logo still shows.
  - The Branding page and the server (`branding/Branding.kt`) still check a colour against the Ledger values (`#ffffff` and `#0d1726` for the text, `#f6f7f9` and `#10151d` for the page) when it is saved. The runtime check guards stored values and the small gap between the two (a light colour at 4.5:1 on white can be 4.35:1 on `#fafafa`); aligning the save-time check with the new palette is a backend change, left for E02 or T5 (log, "T2 and T3").
- **Red text:** `--destructive` is a fill under white text. `text-destructive` takes `--status-danger-fg` through Tailwind's `--text-color-*` namespace (index.css), because `#dc2626` as text falls below 4.5:1 on the dark card and on its own light tint.
- **Values changed for contrast:** the light `--muted-foreground` (`#6d6d6d`, Rules `#737373`) and `--ring` (`#8a8a8a`, Rules `#a3a3a3`); see the log.

## 3. Fonts
- `index.css` imports:
  - `@fontsource-variable/geist/wght.css`;
  - `@fontsource-variable/geist-mono/wght.css`;
  - `@fontsource/ibm-plex-sans-arabic/arabic-{400,500,600}.css` (the Arabic subset only).
- `--font-sans`: `'Geist Variable', 'IBM Plex Sans Arabic', system-ui, …`. `--font-mono`: `'Geist Mono Variable', ui-monospace, …`.
- `:lang(ar)` puts Plex Sans Arabic first. Only its Arabic glyphs are loaded, so Latin words and digits inside Arabic pages still use Geist (the browser falls back per glyph); with the full Plex files they would render in Plex's own Latin.
- `@fontsource/ibm-plex-sans` is removed once no import uses it (T3).

## 4. Density
- Button sizes:

  | Size | Height |
  |---|---|
  | `sm` | 28 px |
  | `default` | 32 px |
  | `lg` | 36 px |
  | `icon` | 32 px |
  | `icon-sm` | 28 px |

- Below 640 px, `default` grows to 40 px and every tappable element meets 44 px through a min-size rule in `index.css` (`@media (pointer: coarse), (max-width: 639px)`).
  - As built (T4): a `touch:` custom variant in `index.css` (the same two media conditions), used in the components' own classes, so each control's phone size reads where it is defined. Every button size, tab, menu item, table sort button and navigation link is at least 44 × 44 px there (the AC's check); inputs, selects and textareas are 40 px with 16 px text (the Rules' "phone secondary … inputs").
- The meeting page's large type and 44 px buttons are a `size="room"` variant used by `features/meetings` (Rules §11), so its look does not shrink.
- Inputs, selects and textareas follow the same heights.
- **E01 changes only the shared primitives.** Pages that set their own heights (`min-h-10` and similar) are found by a search and listed in the log for E02's sweep.

## 5. The spike page
The patterns gallery (`/patterns`, development and e2e builds only) gains "Primitives", which opens each Base UI component the shadcn CLI installs:
- Dialog, AlertDialog, Sheet, Drawer;
- Select, Combobox, Popover, DropdownMenu, Tooltip;
- Toast, OTP field, Calendar, ScrollArea.

The e2e `patterns.spec` visits it with the CSP fixture and axe, in light and dark and in English and Arabic. The page stays after E01 as the regression check for every future primitive.

## 6. Performance budget
- First-route JS within NFR P5 (≤ 250 KB gzip), measured by the build and by Lighthouse CI in the nightly. Fonts are not JS; they count towards LCP (≤ 2.5 s).
- The figure after T1 and after T3 goes in `research.md §R4` and the log.

## 7. Migration and compatibility
- No API, data or route change.
- Visual baselines are all re-rendered (expected: every page changes).
- E2E journeys find controls by role and name, which E01 does not change; only `app.name` changes in the frame.
