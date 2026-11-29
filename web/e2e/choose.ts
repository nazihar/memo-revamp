import { expect, type Locator } from '@playwright/test'

/**
 * Chooses [option] in one of the kit's Select or Combobox fields (redesign E02 T3, replacing `selectOption()` on the
 * native selects): a click on the [trigger] (the combobox the field's label names) opens its list, which renders in the
 * open dialog or in the page, and the option is clicked. A string matches the option's whole name, `{ containing }` a
 * part of it (agenda items carry their numbers), a RegExp what it matches. [search] first types into a Combobox's
 * search field, for long lists. It returns once the list has gone.
 */
export async function chooseOption(
  trigger: Locator,
  option: string | RegExp | { containing: string },
  search?: { label: string | RegExp; text: string },
): Promise<void> {
  const page = trigger.page()
  await trigger.click()
  if (search) {
    await page
      .getByRole('combobox', { name: search.label })
      .and(page.locator('[aria-expanded="true"]'))
      .fill(search.text)
  }
  const name =
    typeof option === 'string'
      ? { name: option, exact: true }
      : option instanceof RegExp
        ? { name: option }
        : { name: option.containing }
  await page.getByRole('option', name).first().click()
  // The list leaves after its exit transition, and the page behind it is hidden until then (an axe check would fail). A
  // Select keeps its list in the page, hidden, so wait for no visible list rather than none at all.
  await expect(trigger.first()).not.toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('listbox')).toHaveCount(0)
}
