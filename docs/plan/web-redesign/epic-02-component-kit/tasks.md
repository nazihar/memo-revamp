# E02 The component kit and the sweep — tasks

| # | Task | Size | Depends |
|---|---|---|---|
| T1 | **The kit's base.**<br>• `aliases.ui` back to `@/components/ui`.<br>• Merge the shadcn Base UI Button with ours (sizes, `room`, `ButtonSizeContext`, `touch:`) and drop the Radix Slot (Base UI `render` instead).<br>• Input, Textarea, Label / Field, Checkbox, Switch, RadioGroup, Badge with the Rules' variants and the action pill, Card, Alert, Skeleton, Separator, Table, Tabs (underline, segmented, pills), Tooltip, ScrollArea.<br>• The old `form-controls` exports become thin re-exports of the new ones where the API matches, so pages keep building until the sweep.<br>• The patterns gallery shows each.<br>• This plan | L | — |
| T2 | **Overlays and toasts.**<br>• `Dialog`, `AlertDialog` and `Sheet` on Base UI with today's props, a bottom Drawer below 640 px, `side` with `start` / `end`; `ModalLayer` kept.<br>• `ResponsiveMenu` (a DropdownMenu that becomes a bottom sheet on phones); DropdownMenu on Base UI.<br>• Toast on Base UI behind the same `useToast()`.<br>• The `<dialog>` surfaces and their scroll-lock class removed | L | T1 |
| T3 | **Choosing.**<br>• Select; Combobox (field in the popup, a Drawer on phones); the directory Combobox replacing `PeoplePicker` (same props); InputOTP on OTPField in the step-up, sign-in and enrolment code fields; DatePicker.<br>• Shared chunk for the heavier ones | L | T1 |
| T4 | **Forms.**<br>• `ui/form-dialog.tsx` on TanStack Form, replacing the forums and org copies (same props).<br>• `FormPage` moved onto TanStack Form; field errors, the "Not done" alert, focus to the first error, `noValidate` | M | T1, T2 |
| T5 | **Lists.**<br>• `DataTable` with Show more (50 / 25) and the phone card mode (columns declare title, meta and hidden-on-phone); `TableScroll` kept for hand-written tables | M | T1 |
| T6a | **Sweep: memos and everyday pages.** memo, inbox, search, dashboard, notifications, me, auth, org, health, home: selects, dates, checkboxes, tabs, forms, lists, height overrides; their journeys | L | T2–T5 |
| T6b | **Sweep: administration and the console.** admin, access, memo-types, workflows, imports, platform, terms | L | T2–T5 |
| T6c | **Sweep: committees.** forums, meetings, minutes, resolutions, decisions, decision-register, actions, analytics, forum-types; the `min-h-11` overrides become `size="room"` | L | T2–T5 |
| T7 | **Close.**<br>• Remove `form-controls`, `misc` Tabs, the old toast and `radix-ui`.<br>• The lint guards.<br>• Visual baselines re-rendered; the full e2e suite green; bundle within P5.<br>• `docs/dependencies.md`, `components/README.md`, the log | M | T6a–T6c |

**Parallel:**
- T2, T3 and T5 start together once T1 is merged; T4 follows T2.
- T6a, T6b and T6c run together, each in its own worktree, once T2–T5 are merged. Shared files (`ar.json`, the message catalogues) merge often, and `ar.json` is merged by unioning keys.

## Acceptance criteria
- **T1:**
  - **Given** the patterns gallery, **then** every kit component shows in light and dark, English and Arabic, with no CSP or axe failure (`primitives.spec`) and the E01 sizes (`density.spec`).
  - **Given** a page still importing `form-controls`, **then** it builds and behaves as before.
- **T2:**
  - **Given** a 390 px window, **when** any `Dialog` opens, **then** it is a bottom sheet with the primary button first.
  - **Given** a desktop window, **then** it is centred at 460 or 560 px.
  - **Given** an open dialog, **then** focus stays inside, Escape closes it and focus returns to its opener (the Safari opener rule kept).
  - **Given** a menu inside a dialog, **then** it opens inside the dialog.
  - **Given** a toast, **then** screen readers hear it.
- **T3:**
  - **Given** a Combobox over a long list, **when** the person types, **then** the options filter and Enter chooses.
  - **Given** the directory picker, **when** the person types, **then** the directory is searched after a pause and earlier requests are cancelled.
  - **Given** a code field, **when** six digits are pasted, **then** they fill the boxes, and the phone's one-time-code autofill works (`autocomplete="one-time-code"`).
  - **Given** a DatePicker, **then** the value is ISO and a typed date is accepted.
- **T4:**
  - **Given** a form with two missing fields, **when** it is submitted, **then** both show "Required.", focus is on the first, and the button stays enabled.
  - **Given** a server refusal with a field error, **then** it shows under that field; otherwise it shows in the "Not done" alert, and what was typed is kept.
- **T5:**
  - **Given** more rows than a batch, **when** Show more is pressed, **then** the next cursor batch is appended and focus moves to its first row.
  - **Given** a 390 px window, **then** rows are a list, not a table.
- **T6a–c:**
  - **Given** the area's pages, **then** none uses a native select, a native date input or the old dialogs.
  - The area's journeys pass against the local stack.
- **T7:**
  - The lint guards are on with zero exceptions.
  - The full e2e suite is green.
  - The first route is within 250 KB gzip.
  - `radix-ui` is gone from `package.json`.
