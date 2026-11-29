import { expect, type Locator } from '@playwright/test'

/**
 * The popup a kit Select or Combobox [trigger] has just opened, and only that one (redesign E03 T1).
 *
 * A list chosen from a moment ago can still be in the page while it leaves, with the same options in it, so a page-wide
 * `getByRole('option')` can find two (`builder.spec`, CI on #279 and #284). What Base UI 1.9.0 marks, checked in
 * Chromium on the gallery's Select and Combobox at 1280 and 390 px (2026-11-30):
 * - the open trigger has `aria-expanded="true"` and `aria-controls`: a Select's names its listbox (`…-list`, inside the
 *   `select-content` popup), a Combobox's names its popup (`…-popup`, the `combobox-content` dialog with the search
 *   field and the list); on phones the Combobox's popup is the same one, pinned to the bottom;
 * - a popup that is leaving has `data-ending-style`, then `data-closed` (a Select's stays in the page, closed); one
 *   opened again while it was leaving has `data-open` and `data-ending-style` together for a moment.
 * So the popup is found from the trigger's `aria-controls` and used once it is open and no longer leaving.
 */
export async function openedPopup(trigger: Locator): Promise<Locator> {
  const opened = trigger.first()
  await expect(opened).toHaveAttribute('aria-expanded', 'true')
  const id = await opened.getAttribute('aria-controls')
  if (!id) throw new Error('the trigger names no popup (aria-controls)')
  const ref = `[id="${id}"]`
  const popup = opened
    .page()
    .locator(
      `[data-slot="select-content"]:has(${ref}), [data-slot="combobox-content"]${ref}, [data-slot="combobox-content"]:has(${ref})`,
    )
  await expect(popup).toHaveCount(1)
  await expect(popup).toHaveAttribute('data-open', '')
  await expect(popup).not.toHaveAttribute('data-ending-style')
  return popup
}

/**
 * Chooses [option] in one of the kit's Select or Combobox fields (redesign E02 T3, replacing `selectOption()` on the
 * native selects): a click on the [trigger] (the combobox the field's label names) opens its list, which renders in the
 * open dialog or in the page, and the option is clicked in that trigger's own popup (`openedPopup`). A string matches
 * the option's whole name, `{ containing }` a part of it (agenda items carry their numbers), a RegExp what it matches.
 * [search] first types into a Combobox's search field, for long lists. It returns once the list has gone.
 */
export async function chooseOption(
  trigger: Locator,
  option: string | RegExp | { containing: string },
  search?: { label: string | RegExp; text: string },
): Promise<void> {
  const page = trigger.page()
  await trigger.click()
  const popup = await openedPopup(trigger)
  if (search) await popup.getByRole('combobox', { name: search.label }).fill(search.text)
  const name =
    typeof option === 'string'
      ? { name: option, exact: true }
      : option instanceof RegExp
        ? { name: option }
        : { name: option.containing }
  await popup.getByRole('option', name).first().click()
  // The list leaves after its exit transition, and the page behind it is hidden until then (an axe check would fail). A
  // Select keeps its list in the page, hidden, so wait for no visible list rather than none at all.
  await expect(trigger.first()).not.toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('listbox')).toHaveCount(0)
}
