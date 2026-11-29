# E02 The component kit and the sweep — design

> Scope: `../overview.md §2` E02. Builds on E01 (ADR-0071 shadcn on Base UI under the strict CSP; ADR-0072 tokens, Geist, density). No backend change, no new endpoint. The plan rides in the first build PR (owner's rule, 2026-11-29).

## 1. Goal
Every control on every page comes from one kit in `src/components/ui`, built on the shadcn Base UI components E01 proved, with the Rules' behaviour:
- a Select or Combobox for every choice;
- Show more for every list;
- TanStack Form for every form, with `noValidate`;
- refusals inside the dialog;
- dialogs that become bottom sheets on phones.

After E02, no page imports `form-controls`, the `<dialog>` surfaces or Radix. The page restructures (Home, Inbox, memo pages and so on) are E04–E09; E02 changes controls, not layouts.

## 2. What exists and what replaces it
| Today (files that use it) | After E02 |
|---|---|
| `ui/dialog.tsx`: our `Dialog`, `AlertDialog` and `Sheet` on `<dialog>` (58) | The same names and props (`open`, `onOpenChange`, `title`, `description`, `footer`, `side`), now on Base UI Dialog, AlertDialog and Sheet. Below 640 px a `Dialog` renders as a bottom Drawer (Rules §6); a long form uses `side` (a side sheet on desktop, a tall bottom sheet on phones, Rules §11). `ModalLayer` is kept, so menus inside dialogs still portal into them |
| `ui/form-controls.tsx`: native `Input`, `Textarea`, `Select`, `Checkbox` (137; `<Select` in 81) | `Input`, `Textarea`, `Checkbox`, `Switch`, `RadioGroup` from shadcn Base UI. **`Select`** (shadcn Base UI) for fixed lists of up to about 10; **`Combobox`** (search field in the popup, E01 T1) for longer or growing lists. Each native `<select>` is classified in the sweep (§5) |
| `features/*/FormDialog.tsx`: two copies, forums and org (36) | One `ui/form-dialog.tsx` on TanStack Form: `noValidate`, a message under each field (`aria-invalid`, `aria-describedby`), focus to the first error, the submit button never disabled, the server's field errors on their fields (`applyFieldErrors`) and the rest in an alert titled "Not done" above the buttons. It keeps the forums copy's props (`submitLabel`, `secondary`, `side`, `destructive`, `large` → `size="room"`) |
| `PeoplePicker` (30) | A directory Combobox. It searches as you type (Command without its own filtering, debounced, cancelled on change) and covers people, positions and units; it opens as a Drawer on phones. Its props are kept |
| `<input type="date">` (22) | `DatePicker`: a Popover with the Calendar (react-day-picker, E01). The value stays ISO `yyyy-mm-dd`, and dates show the organisation's way (day month year, Rules §7). Typing a date stays possible (an Input beside the button) for keyboard users |
| A 6-digit code `Input` (step-up, sign-in, enrolment) | `InputOTP` on Base UI `OTPField`: six boxes in two groups of three, one real input underneath that takes typing, paste and the phone's one-time-code autofill (E01 T1: `input-otp` fails the CSP) |
| `ui/toast.tsx` + `useToast` (66) | Base UI Toast through shadcn's `toast`. The `useToast()` API stays, so callers do not change. Success words follow Rules §7: "Saved." or "Done." |
| `ui/misc.tsx` `Tabs` (12) | shadcn Base UI Tabs with three looks: underline (memo sections), segmented (admin and list filters) and pills (phones, scrolling) |
| `page/DataTable.tsx` (29) with Previous / Next | `DataTable` with **Show more** (cursor; 50 per batch on desktop, 25 on phones, NOTES) and a **phone card mode** below 640 px: a list of rows (title, a second line, the badge on the end). Columns declare which is the title, which is meta and which are hidden on phones |
| `ui/badge.tsx` | shadcn Badge with the Rules' variants: `neutral`, `warn`, `ok`, `danger`, `overdue` (solid red, overdue only), `muted`, plus the action status pill (icon and word, `RagBadge` aligned) |
| — | `Card`, `Alert`, `Table`, `Skeleton`, `Separator`, `ScrollArea`, `Tooltip` from shadcn Base UI |
| `ui/dropdown-menu.tsx` (Radix, 13) | shadcn Base UI DropdownMenu; a row "⋯" menu becomes a bottom sheet on phones (`ResponsiveMenu`) |
| `radix-ui` | Removed at the end of E02 |

`components.json`'s `aliases.ui` moves back to `@/components/ui` (T1). The files in `ui/base/` become the kit's files, and `ui/base/` goes away.

## 3. Rules every kit component follows
- **Sizes:** ADR-0072, with the `touch:` variant, `ButtonSizeContext` and `size="room"`.
- **Text:** every string through react-intl, with Arabic in `ar.json`. Base UI's built-in English labels (for example the Combobox "Dismiss") are overridden by our props wherever the component allows; where it does not, the gap is listed in the log.
- **Right-to-left:**
  - logical properties only;
  - a Sheet's `side` takes `start` / `end`, mapped to the physical side by direction (E01 T1 found `side` physical);
  - `DirectionProvider` stays fed by the locale.
- **Tooltips** only repeat a visible or accessible name; nothing is said only in a tooltip (E01 T1: Base UI tooltips are not announced).
- **The CSP:** `CSPProvider disableStyleElements` at the root. Every kit component appears on the patterns gallery, and `primitives.spec` opens it with the CSP fixture and axe.

## 4. Form validation (Rules §6)
- TanStack Form (`@tanstack/react-form`, already a dependency).
- Validation:
  - runs on submit;
  - then runs again on change for a field that already shows an error;
  - messages are short and ours ("Required.", "Between 5 and 480.").
- Focus moves to the first field with an error.
- No `required`, `pattern`, `min` / `max` or `type="email"` checks are left for the browser to show. `noValidate` goes on every `<form>`, and a lint rule checks it (§7).

## 5. The sweep
Each native `<select>` becomes:
- **Select:** the options are fixed and there are about 10 or fewer (statuses, outcomes, periods, languages);
- **Combobox:** the list is the organisation's own data or can grow (memo types, workflows, roles, units, positions, versions, committees, time zones, people). `docs/design/web-ui/tools/combobox.py` lists the 17 boards' long lists;
- **RadioGroup:** 2–4 choices that should stay visible (Rules §1).

The sweep also does these:
- Every `type="date"` becomes a DatePicker.
- Every list using `DataTable` paging gets Show more.
- Every form not yet on TanStack Form moves to it as it is touched. Forms in dialogs go through `FormDialog`; page forms go through `FormPage`, kept and moved onto TanStack Form.
- The 310 page-level height overrides listed in E01's log (mostly `min-h-11` on committee pages) become `size="room"` or the default, and the tests that matched them are updated.

The sweep is split by area so three builders can work in parallel:
- **T6a:** memo, inbox, search, dashboard, notifications, me, auth, org, health, home.
- **T6b:** admin, access, memo-types, workflows, imports, platform, terms.
- **T6c:** forums, meetings, minutes, resolutions, decisions, decision-register, actions, analytics, forum-types.

## 6. Performance budget
- First-route JS stays within NFR P5 (≤ 250 KB gzip; 199 KB after E01).
- Select, Combobox and DatePicker go in a shared chunk loaded by the routes that use them, not the first route.
- Each task records the figure in the log.
- Radix's removal at the end should give some of it back.

## 7. Tests and guards
- **Component tests** for each kit component: keyboard, focus, Escape, field errors and the alert, Show more, and the phone card mode.
- **The patterns gallery** shows every component. `primitives.spec` covers each with the CSP fixture and axe in light, dark and Arabic; `density.spec` checks sizes.
- **Lint guards** (ESLint `no-restricted-imports` and `no-restricted-syntax`), added in the last task:
  - no import of `@/components/ui/form-controls`, `radix-ui` or `@/components/ui/base/*`;
  - no `<select>` element;
  - no `<input type="date">`;
  - no `<form>` without `noValidate`.
- **E2E journeys:** they choose options through roles (`combobox` / `option`), so specs that used `selectOption()` on native selects are updated with the page that changes. The sweep tasks run the smoke journeys for their area against the local stack.
- **Visual baselines** are re-rendered at the close (T7).
