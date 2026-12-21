import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { focusWhenGone } from './focus'

/**
 * Where focus goes once a removed row has left the page (PR #404: on CI the server answered the removal before the
 * confirmation had finished closing, and focus was left on the page; then the sheet took it back a frame later).
 */
describe('focusWhenGone', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'] })
    document.body.innerHTML = `
      <div role="dialog" data-slot="sheet" id="sheet" tabindex="-1">
        <p id="lead" tabindex="-1">Papers</p>
        <button id="menu-1">Actions</button>
      </div>
      <div role="alertdialog" data-slot="alert-dialog"><button id="confirm">Remove</button></div>`
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  const byId = (id: string) => document.getElementById(id)!

  it('waits while focus is in the closing confirmation, then focuses the lead once it has gone', () => {
    byId('confirm').focus()
    byId('menu-1').remove()
    focusWhenGone('menu-1', [], 'lead')
    vi.advanceTimersByTime(200)
    expect(document.activeElement).toBe(byId('confirm'))

    // The confirmation goes and leaves focus nowhere (its opener went with the row).
    byId('confirm').closest('[role="alertdialog"]')?.remove()
    vi.advanceTimersByTime(100)
    expect(document.activeElement).toBe(byId('lead'))
  })

  it('focuses the lead at once when the row goes after the confirmation has closed', () => {
    byId('confirm').closest('[role="alertdialog"]')?.remove()
    byId('menu-1').focus()
    byId('menu-1').remove()
    focusWhenGone('menu-1', [], 'lead')
    vi.advanceTimersByTime(100)
    expect(document.activeElement).toBe(byId('lead'))
  })

  it('focuses the lead after the sheet has put focus on its popup at the next frame', () => {
    byId('confirm').closest('[role="alertdialog"]')?.remove()
    byId('menu-1').focus()
    focusWhenGone('menu-1', [], 'lead')
    // The row goes just before the builder looks again, and Base UI's sheet (restoreFocus "popup") puts focus on its
    // popup at once and again at the next frame, which comes after the builder has looked (frames every 16 ms).
    vi.advanceTimersByTime(49)
    byId('menu-1').remove()
    byId('sheet').focus()
    requestAnimationFrame(() => {
      byId('sheet').focus()
    })
    vi.advanceTimersByTime(30)
    expect(document.activeElement).toBe(byId('lead'))
  })

  it('leaves focus the person moved elsewhere, and does nothing when the row stays', () => {
    byId('confirm').closest('[role="alertdialog"]')?.remove()
    const elsewhere = document.createElement('button')
    document.body.append(elsewhere)
    elsewhere.focus()
    byId('menu-1').remove()
    focusWhenGone('menu-1', [], 'lead')
    vi.advanceTimersByTime(100)
    expect(document.activeElement).toBe(elsewhere)

    const kept = document.createElement('button')
    kept.id = 'menu-2'
    document.body.append(kept)
    document.body.focus()
    focusWhenGone('menu-2', [], 'lead')
    vi.advanceTimersByTime(5_000)
    expect(document.activeElement).not.toBe(byId('lead'))
  })
})
