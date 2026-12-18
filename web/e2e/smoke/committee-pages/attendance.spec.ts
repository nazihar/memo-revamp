import type { Locator, Page } from '@playwright/test'
import { dhaka } from '../../actions'
import { as, at, isPhone, WIDTHS } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { committeeId, MeetingApi, type Draft } from '../../meetings'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

// E09 T6: attendance, invitations and the quorum on the meeting page, for its secretary.

/**
 * The buttons in [scope] smaller than 24 by 24 CSS pixels, or 44 by 44 below 640 px (Rules §11; the kit's sizes and
 * `touch:`, the larger "room" sizes retired on 2026-12-17).
 */
async function smallIn(scope: Locator): Promise<string[]> {
  const least = (scope.page().viewportSize()?.width ?? 1280) < 640 ? 44 : 24
  const small: string[] = []
  for (const target of await scope.getByRole('button').all()) {
    if (!(await target.isVisible())) continue
    const box = await target.boundingBox()
    // Firefox lays out in fractions of a pixel: 43.9999 is 44.
    if (box && (box.height + 0.01 < least || box.width + 0.01 < least)) {
      small.push(
        `${(await target.getAttribute('aria-label')) ?? (await target.innerText())}: ${String(box.width)}×${String(box.height)}`,
      )
    }
  }
  return small
}

/** An MCC meeting that began 20 minutes ago in Dhaka, with a published agenda, still scheduled; its id. */
async function mccMeetingNow(page: Page, title: string): Promise<{ id: string; version: number }> {
  const api = new MeetingApi(page)
  const mcc = await committeeId(api, 'MCC')
  const created = await api.send<{ id: string; version: number }>(`/forums/${mcc}/meetings`, {
    kind: 'ORDINARY',
    title,
    startsAt: dhaka(-20),
    endsAt: dhaka(100),
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Credit Committee Room, Level 9',
  })
  let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
  const section = draft.sections[0]
  if (!section) throw new Error('the MCC agenda has no section')
  draft = await api.send<Draft>(
    `/meetings/${created.id}/agenda/items`,
    { kind: 'ITEM', sectionId: section.id, title: 'Credit line renewal', purpose: 'DECISION', minutes: 30 },
    { version: draft.version },
  )
  draft = await api.send<Draft>(
    `/meetings/${created.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'In person' },
    { version: draft.version },
  )
  const current = await api.get<{ version: number }>(`/meetings/${created.id}`)
  await api.send<unknown>(`/meetings/${created.id}/schedule`, {}, { version: current.version })
  await api.send<Draft>(`/meetings/${created.id}/agenda/publish`, {}, { version: draft.version })
  return api.get<{ id: string; version: number }>(`/meetings/${created.id}`)
}

for (const width of WIDTHS) {
  test.describe(`attendance, invitations and the quorum at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.secretary })

    test('the replies and the register as a table or cards, one-press arrivals, the quorum banner, targets big enough', async ({
      app,
      page,
    }) => {
      test.setTimeout(240_000)
      const phone = isPhone(width)
      const meeting = await mccMeetingNow(page, `E2E attendance room ${String(width)} ${String(Date.now())}`)
      const member = 'Demo Head of Finance'

      // Invitations and replies: a table in a card on desktop, one card per person on a phone.
      await app.visit(`/meetings/${meeting.id}?tab=replies`)
      const replies = page.getByRole('tabpanel', { name: 'Invitations and replies' })
      await expect(replies.getByRole('group', { name: 'Replies so far' })).toBeVisible()
      if (phone) {
        await expect(replies.getByRole('list', { name: 'Invitations and replies' })).toBeVisible()
        await expect(replies.getByRole('table')).toHaveCount(0)
      } else {
        await expect(replies.getByRole('table', { name: 'Invitations and replies' })).toBeVisible()
      }
      expect(await smallIn(replies)).toEqual([])
      const actions = replies.getByRole('button', { name: `Actions for ${member}` })
      await actions.click()
      const sheet = phone
        ? page.getByRole('dialog', { name: `Actions for ${member}` })
        : page.getByRole('menu', { name: `Actions for ${member}` })
      await expect(sheet).toContainText('Record an answer')
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()

      // The meeting starts: the register is the tab the secretary lands on, with the live quorum above the tabs.
      await new MeetingApi(page).send<unknown>(`/meetings/${meeting.id}/start`, {}, { version: meeting.version })
      await app.visit(`/meetings/${meeting.id}`)
      await expect(page.getByRole('tab', { name: 'Attendance' })).toHaveAttribute('aria-selected', 'true')
      const register = page.getByRole('tabpanel', { name: 'Attendance' })
      await expect(register.getByRole('heading', { name: /^Attendance — MCC \d+\/\d{4}$/ })).toBeVisible()
      const banner = page.getByRole('region', { name: 'Where the meeting stands' })
      await expect(banner).toContainText('Not quorate — the meeting is waiting for quorum')
      await expect(banner).toContainText('No decision can be recorded until quorum is restored.')
      const members = phone
        ? register.getByRole('list', { name: 'Members' })
        : register.getByRole('table', { name: 'Members' })
      await expect(members).toBeVisible()
      if (phone) await expect(register.getByRole('table')).toHaveCount(0)

      // One press records an arrival; the person's buttons become Left.
      await members.getByRole('button', { name: `In person: ${member}` }).click()
      await expect(page.getByText(`${member} is present in person.`)).toBeAttached()
      await expect(members.getByRole('button', { name: `Left: ${member}` })).toBeVisible()
      await expect(members.getByText(/^In person since /).first()).toBeVisible()
      expect(await smallIn(banner)).toEqual([])
      expect(await smallIn(register)).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBe(0)
      await app.checkA11y()

      // The row's ⋯: a menu on desktop, a bottom sheet titled by it on a phone.
      const more = members.getByRole('button', { name: `More for ${member}` })
      await more.click()
      const menu = phone
        ? page.getByRole('dialog', { name: `More for ${member}` })
        : page.getByRole('menu', { name: `More for ${member}` })
      await expect(menu).toContainText('Left at another time')
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(more).toBeFocused()
    })
  })
}
