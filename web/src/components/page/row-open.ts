import type { MouseEvent } from 'react'

/** Clicks on these, inside a row, are theirs: they never open the row (Rules §6: checkboxes and ⋯ do not). */
const OWN_CLICKS =
  'a,button,input,select,textarea,label,summary,details,dialog,[role=checkbox],[role=button],[role=menu],[role=menuitem],[role=dialog],[role=alertdialog],[data-row-ignore]'

/**
 * The whole row opens the item (Rules §6): a click on the row's background is passed to the row's own link or
 * button, the element marked `data-row-open` or else the first link or button in the title column. Keyboard and screen
 * reader users reach that link itself; the row adds nothing for them, so no row is a fake button.
 */
export function openRow(event: MouseEvent<HTMLElement>) {
  if (event.defaultPrevented || event.button !== 0) return
  const row = event.currentTarget
  const target = event.target
  // React passes clicks in a portal (a row's menu) up its tree: only clicks on the row itself count.
  if (!(target instanceof Element) || !row.contains(target)) return
  const own = target.closest(OWN_CLICKS)
  if (own && row.contains(own)) return
  if (window.getSelection()?.toString()) return
  const opener =
    row.querySelector<HTMLElement>('[data-row-open]') ??
    row.querySelector<HTMLElement>('[data-row-title] a[href], [data-row-title] button')
  opener?.click()
}
