# Building screens

Every screen is built from one kit: `ui/` (controls, overlays, forms) and `page/` (page-level parts). The patterns
gallery (`/patterns`, development and e2e builds only) shows each part with synthetic data, in light and dark, English
and Arabic. The look is the web redesign's (`docs/design/web-ui`, the Rules board): shadcn/ui on Base UI (ADR-0071), the
neutral tokens, Geist and compact density (ADR-0072). The kit was built in redesign E02; its log
(`docs/plan/web-redesign/epic-02-component-kit/log.md`) has the decisions behind each part.

## Where components come from

- **shadcn on Base UI.** A kit file starts from the shadcn CLI (`shadcn@4.23.1 add <name>`, style `base-nova`), and its
  first line names the command. `components.json`'s `aliases.ui` points at `@/components/ui`, where our files of the
  same names live, so **run the CLI in a scratch copy** with a bare `package.json` (never in `web/`, and never `init`,
  which rewrites `index.css` and `lib/utils.ts`), then move the file in by hand. Once added the file is ours: review it
  like code and adapt it as the others are (below).
- **Adapting a shadcn file:** the global focus outline instead of shadcn's `outline-none` and 3 px ring; `--ring`
  borders where a control's edge is its only cue (3:1, WCAG 1.4.11); the `touch:` sizes; `className` as a string only
  (Base UI's function form is not exposed, so `cn()` and tailwind-merge keep working); every string through react-intl,
  overriding Base UI's English labels wherever it allows; logical properties only.
- **Not allowed** (ESLint fails the build, with no exceptions; `eslint.config.js`):
  - imports of `radix-ui` or `@radix-ui/*`, `@/components/ui/base/*`, and the parts E02 removed
    (`ui/form-controls`, `ui/misc`, `page/problem-details`);
  - a native `<select>`, `<input type="date">` (or `datetime-local`, `month`, `week`) or `type="time"`;
  - a `<form>` without `noValidate`;
  - Radix's `asChild` (pass Base UI's `render`).

  Also not allowed: `input-otp` (it appends a `<style>`), a Combobox with its search field on the page (axe
  `aria-hidden-focus`), vaul, Sonner or anything else that injects `<style>`. A new package needs an exact pin and a
  row in `docs/dependencies.md`.

## The CSP

The CSP is `style-src 'self'` with no nonce (ADR-0021). The app root renders `<CSPProvider disableStyleElements>`
(`main.tsx`), so Base UI renders no `<style>`; the rules it would inject are at the end of `styles/index.css`. Base UI
locks scrolling through the element's style object, which the CSP allows. Every e2e test fails on a CSP violation, and
the gallery's Primitives, Kit, Overlays and Choosing sections open every surface under it
(`e2e/smoke/primitives.spec.ts`).

## The kit (`ui/`)

| Need                                   | Part                                                                     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An action                              | `button` (`Button`)                                                      | Variants `default`, `outline`, `ghost`, `destructive` (red fill, only inside its confirm dialog), `link`. Sizes below. `render={<Link … />}` draws the button's look on a link, which keeps its own role; add `nativeButton={false}` to make a real button of another element. Never disabled for a mistake (Rules §6)                                                                                                                                   |
| Text                                   | `input` (`Input`), `textarea` (`Textarea`)                               | Native elements at the kit's density, so every prop, ref and event passes through                                                                                                                                                                                                                                                                                                                                                                        |
| A label, a hint, an error              | `field` (`Field`), `label` (`Label`)                                     | `Field` names its control (`<label for>`) and wires `aria-describedby` / `aria-invalid` through its render prop; `size="room"` (or a `large` FormDialog around it) makes it the committee room's size (`field-size.ts`)                                                                                                                                                                                                                                  |
| Yes or no                              | `checkbox` (`Checkbox`), `switch` (`Switch`)                             | Base UI: `checked` / `onCheckedChange(checked)`. Named by the label that wraps them. A disabled one is `aria-disabled` and ignores `<fieldset disabled>`: pass `disabled` to each                                                                                                                                                                                                                                                                        |
| 2–4 choices kept in view               | `radio-field` (`RadioField`), `radio-group`                              | `RadioField` is the labelled group (label or `aria-label`, hint, error, `inline`, `look="boxed"`, `size="room"`, `before` / `after` slots). In a form, `field.RadioField`                                                                                                                                                                                                                                                                                |
| A fixed list of about ten              | `select` (`SimpleSelect`)                                                | `value`, `onValueChange(value)`, `options`; an `''` option ("All") works like any other                                                                                                                                                                                                                                                                                                                                                                  |
| The organisation's data or a long list | `combobox` (`ComboboxSelect`)                                            | Search field in the popup (a bottom sheet on phones); `searchLabel`, `emptyText`, `selected`, `search` (a server search), `clearable`, `dir`, `ref` (the trigger). `''` is a value like any other. The directory (people, positions, units) is `features/org/PeoplePicker` on it                                                                                                                                                                         |
| A day                                  | `date-picker` (`DatePicker`)                                             | ISO `YYYY-MM-DD` (`''` for none), shown "28 Nov 2026"; typing accepted; the calendar loads on first open                                                                                                                                                                                                                                                                                                                                                 |
| A time of day                          | `time-input` (`TimeInput`)                                               | `HH:mm` on a 24-hour clock (`''` for none); typing accepted ("9.30", "0930", "2:30 pm", Arabic digits); "Not a time…" under it otherwise                                                                                                                                                                                                                                                                                                                 |
| A one-time code                        | `input-otp` (`InputOTP`)                                                 | Six boxes on Base UI's OTP field; `autocomplete="one-time-code"` on the first, which takes paste and autofill                                                                                                                                                                                                                                                                                                                                            |
| Status                                 | `badge` (`Badge`, `StatusPill`)                                          | Tones `neutral`, `warn`, `ok`, `danger`, `overdue` (solid red, overdue only), `muted`; the action pill (icon and word). Status is always text and icon                                                                                                                                                                                                                                                                                                   |
| Messages on the page                   | `alert` (`Alert`), `toast` (`useToast()` from `toast-context`)           | `Alert` is `role="alert"` unless told otherwise; a toast is a short confirmation ("Saved.", "Done."), read out through one polite live region. Errors belong on the fields or in `ErrorState`, never in a toast                                                                                                                                                                                                                                          |
| Surfaces                               | `card`, `separator`, `skeleton`, `scroll-area`, `tooltip`, `breadcrumbs` | Tooltips only repeat a visible or accessible name (Base UI's are not announced). `Breadcrumbs` is the Organisation unit path (the shell has none since E03 T1)                                                                                                                                                                                                                                                                                           |
| Sections                               | `tabs` (`Tabs`, `TabsList look`, `TabsTrigger`, `TabsContent`)           | Looks `underline` (sections), `segmented` (a list's main filter), `pills` (phones). Arrows choose (`activateOnFocus`); pass `activateOnFocus={false}` where each tab is an address                                                                                                                                                                                                                                                                       |
| A table                                | `table`                                                                  | The parts under `DataTable`; `TableRowHead` is a cell that names its row. A hand-written `<table>` goes in `page/TableScroll`                                                                                                                                                                                                                                                                                                                            |
| Dialogs                                | `dialog` (`Dialog`, `AlertDialog`, `Sheet`), `drawer`                    | `Dialog` `size` `form` 460 px, `list` 560, `preview` 900, `full`; `side="start" \| "end"` is a side sheet (a tall bottom sheet on phones); `form` makes the body and footer one `noValidate` form. Below 640 px a Dialog or AlertDialog is a bottom Drawer with the action first. `Sheet` `side` takes `start` / `end` by reading direction. Focus goes in, stays in, and returns to the opener; menus and pickers inside portal into it (`modal-layer`) |
| Menus                                  | `dropdown-menu`, `responsive-menu` (`ResponsiveMenu`)                    | `DropdownMenuTrigger render={<Button … />}`; an item's `onSelect` (with `preventDefault()` to keep it open). A row's ⋯ menu is `ResponsiveMenu`: a menu on desktop, a bottom sheet of buttons on phones                                                                                                                                                                                                                                                  |
| Forms                                  | `form` (`useAppForm`, field parts), `form-dialog` (`FormDialog`)         | See "How to write a form"                                                                                                                                                                                                                                                                                                                                                                                                                                |
| The frame                              | `sidebar`, `sidebar-tooltip`                                             | The shell's (E03 T1); see Frame below                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Other                                  | `popover`, `calendar`                                                    | The parts the pickers are built from                                                                                                                                                                                                                                                                                                                                                                                                                     |

## Page parts (`page/`)

- **Frame:** routes render inside `AppShell` (redesign E03): the sidebar (`ui/sidebar`, shadcn's, adapted: 240 px, 56 px
  collapsed and remembered in `memo.sidebar`, a drawer below 860 px, the `shell:` breakpoint), the 48 px top bar whose
  parts (`search`, `menus`, `notifications`, `account`) come from `routes/_shell.tsx`, and `main` with a `notices` slot.
  Add a screen to the menu in `src/app/navigation.ts` (`enabled: true` when its epic ships). Give its route a name with
  `staticData: { crumb: messages.x }`: it titles the tab ("{page} · Memo & Meetings"); there are no breadcrumbs. A
  deeper page without a way back of its own declares `staticData.back: { to, label }` and the shell shows "Back to
  {label}" above it; a page that draws its own uses `page/BackLink`.
- **Page header:** `PageHeader` (one h1, description, actions).
- **Lists:** `DataTable` with `DataTableColumn<T>` columns, server-side sorting, optional selection (`rowLabel`) and the
  `state` prop for loading and errors. A cursor list adds **Show more** through `useShowMore(options, page)`, 50 rows a
  batch (25 on phones); a list without it is one batch. Below 640 px the rows are cards: each column says its `phone`
  role (`title`, `meta`, `badge`, `actions`, `hidden`). `rowHeader: true` makes a column's cells row headers. The whole
  row opens the item through its own link. A hand-written `<table>` goes in `TableScroll`, so a wide table scrolls
  inside it at 320 px (WCAG 1.4.10).
- **The list kit** (redesign E04 T4; the gallery's "Lists" section), for lists with filters and bulk actions:
  - `FilterButton` (`label`, `value`: the chosen words, `onClear`, the picker as children, or `(close) => …` for a
    picker that closes once chosen): a dashed button, "Memo type: Credit proposal" once chosen (two values, then
    "+2"), opening a Popover with the picker (checkboxes, a `RadioField`, a `ComboboxSelect`) and Clear at its foot.
  - `SortButton` (`value`, `options` of `{ value, label }`, `onValueChange`): "Sort: Due first", a menu of radio items;
    on phones it shows only the order.
  - `BulkBar` (`count`, `onClear`, `status`) with `BulkBarAction` buttons: the dark bar, floating at the bottom of the
    content from 640 px and a full-width bar at the bottom of the screen on phones, a toolbar named "Bulk actions";
    `status` is the last action's outcome, said politely. Never a decision.
  - `DataTable`'s `selectMode` (phones: checkboxes only after "Select", "Done" clears), `selectRowLabel` and
    `selectAllLabel` (the checkboxes' names), `footer={{ total }}` ("{n} of {total} selected" while rows are selected,
    else the note) and `rowState` (`selected` or `muted` backgrounds).
  - Their words are the `listKit` catalogue part (`i18n/catalogue-parts.json`), loaded on `/inbox` and `/patterns`: a
    page elsewhere that uses one of them adds its route there.
  - The Inbox's tables wrap all of it in `features/inbox/InboxList` (with `SubjectCell` for the memo column).
- **Forms:** `FormPage` (with `FormGrid`, `FormActions`, `UnsavedBanner`, `UnsavedChangesGuard`) for a page's form.
- **Trees:** `TreePanel` (WAI-ARIA tree keyboard pattern).
  **Files:** `FileUpload`.
- **Page states** (`page/States`, redesign E03 T5; the gallery's "Page states"): `LoadingState` (`rows`, `rowHeight`:
  the list's real row height) and `PageSkeleton`, both saying "Still loading…" after 10 s; `EmptyState` (one action,
  or `onClearFilters`); `ErrorState` and, for one part of a page, `SectionError`, each with the reference
  (`correlationId`) and "Try again"; `MissingState` for one object (the same words whether it does not exist or may not
  be seen), `NotFoundState`, `NoAccessState`. For a failed read, `pageStateFor(query.error, { onRetry, missing })`
  picks the state from the status and carries the reference. An unknown address and an Administration page the viewer
  may not see get their state from the root and the shell (`app/page-access.ts`); pages need not check.

## How to write a form

Every form is TanStack Form through `ui/form`, in a `FormDialog` (`ui/form-dialog`) or a `FormPage` (`page/FormPage`).
Both are `noValidate` forms that check on submit, then again as the person types once they have submitted; they put
"Required." (or your message) under each field, move focus to the first field with an error, never disable the submit
button for a mistake, and show a refusal under its field or in a "Not done" alert above the buttons, keeping what was
typed (Rules §6, E02 design §4). The gallery's "Form page" and "Dialogs" sections are the working examples
(`features/patterns/PatternsPage.tsx`).

```tsx
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'

function NewUnitDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { name: '', code: '', parent: '', opens: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.newUnit)}
      submitLabel={intl.formatMessage(m.save)}
      saved={intl.formatMessage(m.saved)} // "Saved." as a toast, then close; leave it out to finish yourself
      problemMessage={(error) => orgProblemMessage(intl, error)} // a thrown API problem in words
      onSubmit={async (value) => {
        await createUnit({ body: value, throwOnError: true })
        // or return a refusal: 'A sentence.' or { fields: { code: 'This code is taken.' }, message: '…' }
      }}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(m.name)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField name="parent" validators={{ onDynamic: required }}>
        {(field) => (
          <field.ComboboxField label={…} required options={units} searchLabel={intl.formatMessage(m.searchUnits)} />
        )}
      </form.AppField>
      <form.AppField name="opens">{(field) => <field.DateField label={…} optionalLabel={…} />}</form.AppField>
    </FormDialog>
  )
}
```

- **The form:** `useAppForm({ defaultValues })` only. The submit is `FormDialog`'s or `FormPage`'s `onSubmit(value)`,
  which runs when every field is valid. It returns nothing when it worked, a sentence for the "Not done" alert, or
  `{ fields, message }`: errors by field name go under those fields (a name the form lacks goes to the alert). A thrown
  error goes through `problemMessage` (return a sentence or `{ fields }`); without one, an API problem's `errors` go on
  their fields and anything else reads "That did not work. Try again."
- **Fields:** inside `<form.AppField name="…" validators={{ onDynamic: … }}>{(field) => …}</form.AppField>`:
  - `field.TextField` (the kit's `Input`; other input props such as `autoComplete`, `maxLength`, `inputMode`, `dir`
    pass through to the control, and `controlClassName` styles it) and `field.TextareaField` (`rows`,
    `controlClassName`), string values;
  - `field.SelectField` (`options`, `placeholder`: a fixed list of about ten or fewer) and `field.ComboboxField`
    (`options`, `searchLabel`, `emptyText`, `selected`, `search`, `clearable`, `onChoose`: the organisation's data or
    a longer list, `dir`), string values with `''` for none unless `''` is an option itself ("All"); design §5 says
    which;
  - `field.DateField` (`min`, `max`), an ISO `YYYY-MM-DD` string, `''` for none;
  - `field.TimeField`, an `HH:mm` string, `''` for none;
  - `field.RadioField` (`options` with `detail`, `inline`, `look="boxed"`, `before` / `after`), the chosen value,
    `''` for none: 2–4 choices that stay in view;
  - `field.CheckboxField` (one box, a boolean) and `field.CheckboxGroupField` (`legend`, `options` with `detail`, a
    `string[]`);
  - `field.CustomField` for any other control (the directory `PeoplePicker`, a native control not swept yet): it is the
    kit's `Field` with the field's error; render the control from `field.state.value` and `field.handleChange`, with the
    `Field`'s props (`id`, `aria-describedby`, `aria-invalid`).
  - Every part takes `label`, `hint`, `required` (says so; the rule is the validator), `optionalLabel`, `className`
    (on the field's box, such as `md:col-span-2`) and `size` (`room`: 16 px text and 44 px controls; a `large`
    FormDialog gives it to every field inside).
- **Validators** are `onDynamic` (the kit's rhythm): `required` ("Required."), `between(5, 480)` ("Between 5 and
  480."), or your own `({ value, fieldApi }) => intl.formatMessage(m.x) | undefined`. Read another field with
  `fieldApi.form.getFieldValue('…')`. A value that depends on another field on screen:
  `useSelector(form.store, (s) => s.values.roleId)` (`@tanstack/react-form`).
- **FormDialog** also takes `description`, `cancelLabel`, `secondary` (`{ label, onSubmit }`, a second way to submit,
  validated the same way), `side` (a long form: a side sheet, a tall bottom sheet on phones), `size` (`form` 460 px
  or `list` 560 px), `destructive` and `large` (44 px buttons, 16 px text, for the committee pages). It is always open:
  render it while it should show and close it in `onClose`. Its buttons are the dialog's footer, action first on phones.
- **Old dialogs** that keep fields in `useState` can use `FormDialog` without `form`: `onSubmit` then gets `{}` and
  returns its refusal sentence, as with the forums copy it replaced. Move them onto `form` as you touch them.
- **FormPage** takes `form`, `onSubmit`, `submitLabel`, `problemMessage`, `actions` (more buttons, before Discard),
  `discard` (default on) and `guard` (asks before leaving with unsaved changes; default on). After a save the form starts
  again from the saved values. Show `UnsavedBanner` in the header with
  `<form.Subscribe selector={(s) => s.isDirty}>{(dirty) => <UnsavedBanner visible={dirty} />}</form.Subscribe>`.
- **Tests:** a missing field is `getByText('Required.')` and the control has `aria-invalid="true"`; the refusal is
  `getByRole('alert')` with "Not done".
  - A Select or Combobox is `getByRole('combobox', { name })`: click it, then `findByRole('option', { name })`. In e2e,
    `chooseOption` (`e2e/choose.ts`) and, for the directory, `pickInDirectory` (`e2e/picker.ts`); `selectOption()` does
    not work on them.
  - A DatePicker shows "9 Nov 2026", not the ISO value; fill it with ISO text (read as typed).
  - Base UI's checkbox renders a hidden input inside its label, so `getByLabelText` finds two: use
    `getByRole('checkbox', { name })`. A disabled Base UI control is `aria-disabled`, not `disabled`.
  - Base UI hides the page behind a modal: query it with `hidden: true` while a dialog is open; find menu items with
    `findByRole` (a menu opens on the next frame).

## Tokens, fonts and density (ADR-0072)

## Tokens, fonts and density (ADR-0072)

- **Colours** only through the tokens in `styles/tokens.css` (the shadcn names plus `--hover`, `--chip`, `--text-1..3`,
  `--info-*`, `--series-*`), never a hex value in a component. `text-destructive` is the status red for text,
  `bg-destructive` the fill and `bg-destructive-hover` its hover (a darker red: 6.5:1 under white, where shadcn's
  `bg-destructive/90` was 4.3:1). A selected table row is `bg-hover/60` (muted text stays above 4.5:1). Status is always
  text + icon (`Badge`). A tenant colour replaces `--primary` only at 4.5:1
  with its text (`lib/contrast`, `BrandingApplier`).
- **Fonts:** Geist for Latin, Geist Mono (`font-mono`) for references, hashes and codes, IBM Plex Sans Arabic under
  `:lang(ar)`; all served from the app's origin.
- **Sizes:** `Button` `default` 32 px, `sm` 28 (tables, footers, row menus), `lg` 36 (Approve/Return/Reject, dialogs),
  `icon` 32, `icon-sm` 28, `room` 44 with 16 px text (the main actions on the meeting, minutes and attendance pages).
  A Button with no `size` takes its surface's (`ButtonSizeContext`, `ui/button-size`): a `Dialog` footer gives `lg`.
  Inputs, selects and textareas 32 px; tabs 36; menu items 32; a checkbox is a 16 px box inside a label or 24 px of space.
  A field of size `room` (`Field size`, or a `large` FormDialog) has 16 px text and 44 px controls, as the room's
  buttons do.
- **Phones and touch screens:** the `touch:` variant (`index.css`: below 640 px or a coarse pointer) makes every button,
  tab and menu item at least 44 × 44 px and inputs 40 px with 16 px text. A new tappable element says `touch:min-h-11`
  in its own classes; `e2e/visual/density.spec.ts` checks the gallery at 390 px. Don't set heights on a page
  (`min-h-10`, `min-h-11`): pick the size.

## Rules

- Every string through react-intl, with Arabic in `ar.json` (`pnpm i18n`; the `pseudo` e2e project fails on any text that
  is not externalised).
- Logical CSS properties only (`ms-`, `pe-`, `start-`, `text-start`), so right-to-left works.
- Every e2e visit runs axe (WCAG 2.2 AA) in light and dark; component tests check focus for anything modal.
