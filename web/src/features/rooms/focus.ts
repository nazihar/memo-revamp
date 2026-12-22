import { focusLost } from '@/components/ui/modal-layer'

/** How long, and how often, the room's page waits for the element to focus after a dialog (ms). */
const WAIT_FOR = 3_000
const WAIT_EVERY = 50

/** The page heading of a room (its title), focusable from script: where focus goes after a change of its state. */
export const ROOM_HEADING = 'meeting-title'

/** The id of the Change button of the reader's sign-off on [itemId]. */
export function changeId(itemId: string): string {
  return `room-change-${itemId}`
}

/** The id of the line saying where the reader's sign-off on [itemId] stands. */
export function signOffLineId(itemId: string): string {
  return `room-signoff-${itemId}`
}

/**
 * After a room's dialog (review S13): once the dialog has gone, puts focus on the first of [ids] on the page, unless
 * focus is somewhere already. The control that opened the dialog is often gone (Sign off became Change, Open the room
 * became Remind and Extend, ⋯ went with the close, the removed row), and focus would fall to the page. It waits for
 * the target to be drawn (the room read again) and for a closing surface to let go, at most [WAIT_FOR]; then a frame
 * more, after Base UI's own (as `focusWhenGone`).
 */
export function focusAfterDialog(ids: string[]): void {
  let waited = 0
  // The global timers, not window's: the wait can outlive its page (a test's document torn down under it).
  const timer = setInterval(() => {
    if (typeof document === 'undefined') {
      clearInterval(timer)
      return
    }
    waited += WAIT_EVERY
    const target = ids.map((id) => document.getElementById(id)).find((el) => el !== null)
    if ((!target || closing()) && waited < WAIT_FOR) return
    clearInterval(timer)
    requestAnimationFrame(() => {
      if (target?.isConnected && focusLost()) target.focus()
    })
  }, WAIT_EVERY)
}

/** Whether focus is in a surface that is closing (Base UI marks it `data-ending-style`). */
function closing(): boolean {
  const active = document.activeElement
  return active instanceof Element && active.closest('[data-ending-style]') !== null
}
