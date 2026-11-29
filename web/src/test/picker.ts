import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

/**
 * Types [text] into a directory picker (`PeoplePicker`, redesign E02 T3): opens it from its [trigger] (the combobox the
 * field's label names) and types into the search field in its popup. The options then show in the popup, which is in
 * the open dialog or in the page, so find them with `screen` (or `within(dialog)`).
 */
export async function typeInPicker(user: UserEvent, trigger: HTMLElement, text: string): Promise<void> {
  await user.click(trigger)
  const search = await screen.findByRole('combobox', { name: /^Search (people|positions|units)$/ })
  await user.type(search, text)
}
