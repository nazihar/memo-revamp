import type { Browser, Page } from '@playwright/test'
import { as, at, isPhone, WIDTHS } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { pdf } from '../../legacy'
import { committeeId, dayFromNow, MeetingApi, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

// E09 T5: the meeting page and My meetings (design §4.2). The company secretary sets up a Management Credit Committee
// meeting through the API (a published agenda with one item and its paper); Demo Head of Finance, a member, reads it.
/**
 * A scheduled MCC meeting [days] from now with a published agenda: one item with a paper. Its id, its full name
 * ("Management Credit Committee — MCC 13/2026", as My meetings shows it) and its number ("MCC 13/2026", the meeting
 * page's title and its ⋯ menu's name since 2026-12-17) once scheduling has numbered it.
 */
async function publishedMccMeeting(
  browser: Browser,
  title: string,
  days: number,
): Promise<{ id: string; name: string; label: string }> {
  const secretary = await pageAs(browser, as.secretary)
  const api = new MeetingApi(secretary)
  const mcc = await committeeId(api, 'MCC')
  const day = dayFromNow(days)
  const meeting = await api.send<{ id: string; version: number }>(`/forums/${mcc}/meetings`, {
    kind: 'ORDINARY',
    title,
    startsAt: `${day}T09:00:00`,
    endsAt: `${day}T10:30:00`,
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Board room, 7th floor',
  })
  let draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
  const section = draft.sections[0]
  if (!section) throw new Error('the MCC agenda has no section')
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items`,
    { kind: 'ITEM', sectionId: section.id, title: 'Credit line renewal', purpose: 'DECISION', minutes: 30 },
    { version: draft.version },
  )
  const itemId = draft.sections.flatMap((s) => s.items).find((i) => i.title === 'Credit line renewal')?.id
  if (!itemId) throw new Error('no item')
  const paper = await api.upload(meeting.id, 'credit-line.pdf', pdf('Credit line renewal'))
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items/${itemId}/papers`,
    { fileId: paper },
    {
      version: draft.version,
    },
  )
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'By email' },
    { version: draft.version },
  )
  const current = await api.get<{ version: number }>(`/meetings/${meeting.id}`)
  await api.send<unknown>(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
  await api.send<Draft>(`/meetings/${meeting.id}/agenda/publish`, {}, { version: draft.version })
  // Scheduling numbers the meeting ("MCC 13/2026"); the meeting itself says so.
  const scheduled = await api.get<{ label: string | null }>(`/meetings/${meeting.id}`)
  await secretary.context().close()
  const label = scheduled.label ?? title
  return { id: meeting.id, name: `Management Credit Committee — ${label}`, label }
}

/**
 * The meeting page's buttons too small to press (Rules §11; `smallTargets`). The `Meeting` boards as redrawn on 2026-12-17: 44 by 44 CSS pixels on phones
 * (E09-D2, the room); the kit's sizes on a computer, at least 24 by 24 (WCAG 2.5.8), and 44 on a touch screen.
 */
async function smallTargets(page: Page): Promise<string[]> {
  const least = (page.viewportSize()?.width ?? 1280) < 640 ? 44 : 24
  const small: string[] = []
  for (const target of await page.locator('main section').getByRole('button').all()) {
    if (!(await target.isVisible())) continue
    const box = await target.boundingBox()
    if (box && (box.height < least || box.width < least)) {
      small.push(
        `${(await target.getAttribute('aria-label')) ?? (await target.innerText())}: ${String(box.width)}×${String(box.height)}`,
      )
    }
  }
  return small
}

for (const width of WIDTHS) {
  test.describe(`the meeting page and My meetings at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.member })

    test('a member reads one column: Will you attend, the agenda, a paper in the viewer; My meetings lists it', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(240_000)
      const title = `E2E room ${String(width)} ${String(Date.now())}`
      const meeting = await publishedMccMeeting(browser, title, 30)

      await app.visit(`/meetings/${meeting.id}`)
      const heading = page.getByRole('heading', { level: 1, name: meeting.label })
      await expect(heading).toBeVisible()
      // "Back to the committee" above the title; one column; no officer's tab for a member.
      const back = page.getByRole('link', { name: 'Back to Management Credit Committee' })
      expect((await back.boundingBox())?.y ?? 0).toBeLessThan((await heading.boundingBox())?.y ?? 0)
      await expect(
        page.getByRole('region', { name: 'Where the meeting stands' }).getByRole('group', { name: 'Will you attend?' }),
      ).toBeVisible()
      await expect(page.getByRole('heading', { level: 2, name: 'Agenda' })).toBeVisible()
      await expect(page.getByRole('tablist')).toHaveCount(0)
      await expect(page.getByRole('region', { name: 'About this meeting' })).toContainText('Ordinary')
      expect(await smallTargets(page)).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBe(0)

      // A paper opens the viewer with "Back to the agenda", and the paper is in the address.
      const paper = page.getByRole('button', { name: /^credit-line\.pdf/ })
      await paper.click()
      await expect(page).toHaveURL(/[?&]paper=/)
      const back2 = page.getByRole('button', { name: 'Back to the agenda' })
      await expect(back2).toBeVisible({ timeout: 30_000 })
      await app.checkA11y()
      await back2.click()
      await expect(page).not.toHaveURL(/[?&]paper=/)
      await expect(paper).toBeFocused()

      // Meetings: the meeting under Coming up, its name the link, with the answer asked for.
      await app.visit('/me/meetings')
      await expect(page.getByRole('tab', { name: /^Coming up/, selected: true })).toBeVisible()
      await expect(page.getByRole('link', { name: meeting.name })).toHaveAttribute('href', /\/meetings\//)
      await expect(page.getByRole('group', { name: `Will you attend? ${meeting.name}` })).toBeVisible()
    })
  })
}

for (const width of WIDTHS) {
  test.describe(`the meeting page for its secretary at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.secretary })

    test('the officers’ tabs: underlined on desktop, pills on a phone; the next step and the ⋯ menu by state', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(240_000)
      const title = `E2E room officers ${String(width)} ${String(Date.now())}`
      const meeting = await publishedMccMeeting(browser, title, 31)

      await app.visit(`/meetings/${meeting.id}`)
      const tabs = page.getByRole('tablist', { name: 'Parts of the meeting page' })
      await expect(tabs).toHaveAttribute('data-look', isPhone(width) ? 'pills' : 'underline')
      await expect(tabs.getByRole('tab')).toHaveText(['Agenda', 'Invitations and replies', 'Declarations'])
      expect(await smallTargets(page)).toEqual([])
      // The step that moves the meeting on is a button (in the bar at the foot on a phone); the rest are under ⋯.
      const tools = page.getByRole('toolbar', { name: 'Meeting actions' })
      await expect(tools.getByRole('button', { name: 'Start the meeting' })).toBeVisible()
      const menu = tools.getByRole('button', { name: `More actions for ${meeting.label}` })
      await menu.click()
      const items = isPhone(width)
        ? page.getByRole('dialog', { name: `More actions for ${meeting.label}` })
        : page.getByRole('menu', { name: `More actions for ${meeting.label}` })
      await expect(items).toContainText('Reschedule')
      await expect(items).toContainText(isPhone(width) ? 'Agenda builder' : 'Cancel the meeting')
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
    })
  })
}
