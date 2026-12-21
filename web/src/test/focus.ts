import { waitFor } from '@testing-library/react'
import { expect } from 'vitest'

/**
 * Waits until [element] has the focus. Pages move focus in an effect after the render that shows what happened (the
 * words in a status line, a field's error), and on a busy machine findBy* can return between that render and the
 * effect: a focus check straight after it then fails at random (web unit tests on CI, PR #405).
 */
export async function expectFocused(element: HTMLElement | Promise<HTMLElement>): Promise<void> {
  const target = await element
  await waitFor(() => {
    expect(target).toHaveFocus()
  })
}
