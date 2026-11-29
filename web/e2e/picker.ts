import type { Locator } from '@playwright/test'
import { openedPopup } from './choose'

/**
 * Picks [option] in a directory picker (people, positions or units; redesign E02 T3): a click on its [trigger] (the
 * combobox the field's label names) opens the popup, [search] goes into the popup's search field, and the option is
 * chosen. The popup is the trigger's own (`openedPopup`): a picker chosen from a moment ago can still be leaving, with
 * its field and options in the page.
 */
export async function pickInDirectory(trigger: Locator, search: string, option: string | RegExp): Promise<void> {
  await trigger.click()
  const popup = await openedPopup(trigger)
  await popup.getByRole('combobox', { name: /^Search (people|positions|units)$/ }).fill(search)
  await popup.getByRole('option', { name: option }).click()
}
