import { screen } from '@testing-library/react'

/** The version an editor shows, its number from the picker and its state from the badge beside the title: "Version 2 · Draft". */
export async function versionShown(): Promise<string> {
  const picker = await screen.findByRole('combobox', { name: 'Version' })
  const state = document.querySelector('[data-slot="version-state"]')
  return `${picker.textContent} · ${state?.textContent ?? ''}`
}
