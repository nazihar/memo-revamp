import type { Locator } from '@playwright/test'

/**
 * Picks [option] in a directory picker (people, positions or units; redesign E02 T3): a click on its [trigger] (the
 * combobox the field's label names) opens the popup, [search] goes into the popup's search field, and the option is
 * chosen. The popup is inside the open dialog, or in the page when the picker is.
 */
export async function pickInDirectory(trigger: Locator, search: string, option: string | RegExp): Promise<void> {
  const page = trigger.page()
  await trigger.click()
  // The open popup's field: the one of a picker chosen from a moment ago can still be leaving (its exit transition).
  await page
    .getByRole('combobox', { name: /^Search (people|positions|units)$/ })
    .and(page.locator('[aria-expanded="true"]'))
    .fill(search)
  await page.getByRole('option', { name: option }).click()
}
