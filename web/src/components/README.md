# Building screens

Every screen is built from these parts; the patterns gallery (`/patterns`, development and e2e builds only) shows each one
with synthetic data. The look is the web redesign's (`docs/design/web-ui`, the Rules board): shadcn/ui on Base UI
(ADR-0071), the neutral tokens, Geist and compact density (ADR-0072).

## Where components come from

- **shadcn on Base UI.** Add a component with the shadcn CLI, run by hand in `web/` (`shadcn@4.23.1 add <name>`; never
  `init`, which rewrites `index.css` and `lib/utils.ts`). It is not a build step. `components.json` sets style
  `base-nova`, Base UI, neutral, CSS variables and `rtl`. The file is ours once added: keep its first-line comment
  naming the command, review it like code, and give it the `touch:` sizes below.
- **`ui/base/` for now.** `aliases.ui` points at `@/components/ui/base` until E02, so new files land there and no current
  screen changes. E02 replaces our own `ui/` files one by one, then moves `aliases.ui` back to `@/components/ui`.
- **Our own, until E02 replaces their uses:** `ui/dialog` (`Dialog`, `AlertDialog`, `Sheet` on the native `<dialog>`,
  ADR-0021), `ui/form-controls` (native `Input`, `Textarea`, `Select`, `Checkbox`), `ui/toast`, `ui/badge`, `ui/field`,
  and the Radix-based tabs (`ui/misc`), `ui/dropdown-menu` and `Button`'s `Slot`. Radix goes with its last use in E02.
- **Not allowed:** `input-otp` (it appends a `<style>`): use Base UI's OTP field (`ui/base/otp-field`). A Combobox with
  its search field on the page (fails axe `aria-hidden-focus`): put the field in the popup. Radix modal primitives,
  vaul, Sonner or anything else that injects `<style>`. A new package needs an exact pin and a row in
  `docs/dependencies.md`.

## The CSP

The CSP is `style-src 'self'` with no nonce (ADR-0021). The app root renders `<CSPProvider disableStyleElements>`
(`main.tsx`), so Base UI renders no `<style>`; the rules it would inject are at the end of `styles/index.css`. Base UI
locks scrolling through the element's style object, which the CSP allows. Every e2e test fails on a CSP violation, and
the gallery's Primitives section opens every Base UI surface under it (`e2e/smoke/primitives.spec.ts`).

## Building blocks

- **Frame:** routes render inside `AppShell` (redesign E03): the sidebar (`ui/sidebar`, shadcn's, adapted: 240 px, 56 px
  collapsed and remembered in `memo.sidebar`, a drawer below 860 px, the `shell:` breakpoint), the 48 px top bar whose
  parts (`search`, `menus`, `notifications`, `account`) come from `routes/_shell.tsx`, and `main` with a `notices` slot.
  Add a screen to the menu in `src/app/navigation.ts` (`enabled: true` when its epic ships). Give its route a name with
  `staticData: { crumb: messages.x }`: it titles the tab ("{page} · Memo & Meetings"); there are no breadcrumbs. A
  deeper page without a way back of its own declares `staticData.back: { to, label }` and the shell shows "Back to
  {label}" above it; a page that draws its own uses `page/BackLink`.
- **Page header:** `page/PageHeader` (one h1, description, actions).
- **Lists:** `page/DataTable` with `DataTableColumn<T>` columns, server-side sorting, optional selection (`rowLabel`),
  cursor pagination (`paging`) and the `state` prop for loading and errors. A hand-written `<table>` goes in
  `page/TableScroll`, so a wide table scrolls inside it at 320 px (WCAG 1.4.10; a unit test checks).
- **Forms:** `ui/form-dialog` (`FormDialog`) for a form in a dialog and `page/FormPage` (`FormPage`, in a `FormGrid`)
  for a page's form, both on TanStack Form through `ui/form` (`useAppForm`). See "How to write a form" below.
- **Trees:** `page/TreePanel` (WAI-ARIA tree keyboard pattern).
- **Modals and popups:** Base UI hides the page behind a modal, traps focus and returns it. Its tooltips are visual only:
  never put information in one that the trigger's name lacks. `Sheet`'s `side` is physical, so pass `left` in
  right-to-left.
- **Feedback:** `useToast()` for short confirmations; errors belong on the fields or in `ErrorState`.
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
  - `field.TextField` (the kit's `Input`; other input props such as `autoComplete`, `maxLength`, `inputMode` pass
    through) and `field.TextareaField` (`rows`), string values;
  - `field.SelectField` (`options`, `placeholder`: a fixed list of about ten or fewer) and `field.ComboboxField`
    (`options`, `searchLabel`, `emptyText`, `selected`, `search`, `clearable`, `onChoose`: the organisation's data or
    a longer list), string values with `''` for none (design §5 says which);
  - `field.DateField` (`min`, `max`), an ISO `YYYY-MM-DD` string, `''` for none;
  - `field.CheckboxField` (one box, a boolean) and `field.CheckboxGroupField` (`legend`, `options` with `detail`, a
    `string[]`);
  - `field.CustomField` for any other control (the directory `PeoplePicker`, a native control not swept yet): it is the
    kit's `Field` with the field's error; render the control from `field.state.value` and `field.handleChange`, with the
    `Field`'s props (`id`, `aria-describedby`, `aria-invalid`).
  - Every part takes `label`, `hint`, `required` (says so; the rule is the validator), `optionalLabel` and `className`
    (on the field's box, such as `md:col-span-2`).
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
  `getByRole('alert')` with "Not done". A Select or Combobox field is `getByRole('combobox', { name })` (see T3's notes in
  the E02 log).

## Tokens, fonts and density (ADR-0072)

- **Colours** only through the tokens in `styles/tokens.css` (the shadcn names plus `--hover`, `--chip`, `--text-1..3`,
  `--info-*`, `--series-*`), never a hex value in a component. `text-destructive` is the status red for text,
  `bg-destructive` the fill. Status is always text + icon (`Badge`). A tenant colour replaces `--primary` only at 4.5:1
  with its text (`lib/contrast`, `BrandingApplier`).
- **Fonts:** Geist for Latin, Geist Mono (`font-mono`) for references, hashes and codes, IBM Plex Sans Arabic under
  `:lang(ar)`; all served from the app's origin.
- **Sizes:** `Button` `default` 32 px, `sm` 28 (tables, footers, row menus), `lg` 36 (Approve/Return/Reject, dialogs),
  `icon` 32, `icon-sm` 28, `room` 44 with 16 px text (the main actions on the meeting, minutes and attendance pages).
  A Button with no `size` takes its surface's (`ButtonSizeContext`, `ui/button-size`): a `Dialog` footer gives `lg`.
  Inputs, selects and textareas 32 px; tabs 36; menu items 32; a checkbox is a 16 px box inside a label or 24 px of space.
- **Phones and touch screens:** the `touch:` variant (`index.css`: below 640 px or a coarse pointer) makes every button,
  tab and menu item at least 44 × 44 px and inputs 40 px with 16 px text. A new tappable element says `touch:min-h-11`
  in its own classes; `e2e/visual/density.spec.ts` checks the gallery at 390 px. Don't set heights on a page
  (`min-h-10`, `min-h-11`): pick the size.

## Rules

- Every string through react-intl, with Arabic in `ar.json` (`pnpm i18n`; the `pseudo` e2e project fails on any text that
  is not externalised).
- Logical CSS properties only (`ms-`, `pe-`, `start-`, `text-start`), so right-to-left works.
- Every e2e visit runs axe (WCAG 2.2 AA) in light and dark; component tests check focus for anything modal.
