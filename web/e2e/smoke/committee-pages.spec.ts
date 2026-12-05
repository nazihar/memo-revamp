import type { Browser, Page } from '@playwright/test'
import { as, at, isPhone, WIDTHS } from '../committee-pages'
import { expect, test } from '../fixtures'
import { pdf } from '../legacy'
import { committeeId, dayFromNow, MeetingApi, type Draft } from '../meetings'
import { pageAs } from '../roles'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task appends a block for its pages. Append, don't reorder.
 */

// E09 T1: the gallery's Committee room, the committee pages' shared look.
for (const width of WIDTHS) {
  test.describe(`the committee room in the gallery at ${String(width)} px`, () => {
    test.use(at(width))

    test('the room size, the quorum line, cards as lines, the Triage menu and a long form in a side sheet', async ({
      app,
      page,
    }) => {
      await app.visit('/patterns')
      const room = page.getByRole('region', { name: 'Committee room' })
      await room.scrollIntoViewIfNeeded()
      // 17 px from 640 px, 16 on phones; the quorum in words, not by colour alone.
      await expect(room.getByText(/^The committee is asked/)).toHaveCSS('font-size', isPhone(width) ? '16px' : '17px')
      await expect(room.getByText('Quorate — 5 of 7 present, 4 needed.')).toBeVisible()
      await expect(room.getByText('Due soon', { exact: true })).toBeVisible()

      if (isPhone(width)) {
        // A card's numbered lines: "ALCO · Management", then "Chair: Amina Rahman · 9 members".
        const card = room.getByRole('list', { name: 'Committees' }).getByRole('listitem').first()
        await expect(card.locator('[data-row-title]')).toHaveText('Asset Liability Committee')
        await expect(card.locator('[data-phone-line="1"] > *')).toHaveText(['ALCO', 'Management'])
        await expect(card.locator('[data-phone-line="2"] > *')).toHaveText(['Chair: Amina Rahman', '9 members'])
      } else {
        const table = room.getByRole('table', { name: 'Committees' })
        await expect(table.getByRole('columnheader')).toHaveText(['Committee', 'Code', 'Type', 'Chair', 'Members'])
      }

      // The menu from words: a menu named by its trigger on desktop, a bottom sheet titled by it on phones.
      const triage = room.getByRole('button', { name: 'Triage P-2026-014' })
      await expect(triage).toHaveText('Triage')
      await triage.click()
      const menu = isPhone(width)
        ? page.getByRole('dialog', { name: 'Triage P-2026-014' })
        : page.getByRole('menu', { name: 'Triage P-2026-014' })
      await expect(menu).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(triage).toBeFocused()

      // A long form: a side sheet at the end on desktop, a bottom sheet on phones.
      await room.getByRole('button', { name: 'Record a declaration' }).click()
      const sheet = page.getByRole('dialog', { name: 'Record a declaration' })
      await expect(sheet).toBeVisible()
      if (!isPhone(width)) {
        // At the end side: the right in English.
        const box = await sheet.boundingBox()
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeCloseTo(width, 0)
        expect(box?.width).toBeLessThan(width)
      }
      await app.checkA11y()
      await sheet.getByRole('textbox', { name: /The interest/ }).fill('Director of the borrower’s parent company')
      await sheet.getByRole('button', { name: 'Record' }).click()
      await expect(sheet).toBeHidden()
      await expect(page.getByText('Recorded.')).toBeVisible()
    })
  })
}

// E09 T5: the meeting page and My meetings (design §4.2). The company secretary sets up a Management Credit Committee
// meeting through the API (a published agenda with one item and its paper); Demo Head of Finance, a member, reads it.
/**
 * A scheduled MCC meeting [days] from now with a published agenda: one item with a paper. Its id, and its full name
 * ("Management Credit Committee — MCC 13/2026") once scheduling has numbered it.
 */
async function publishedMccMeeting(
  browser: Browser,
  title: string,
  days: number,
): Promise<{ id: string; name: string }> {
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
  const scheduled = await api.send<{ label: string | null }>(
    `/meetings/${meeting.id}/schedule`,
    {},
    {
      version: current.version,
    },
  )
  await api.send<Draft>(`/meetings/${meeting.id}/agenda/publish`, {}, { version: draft.version })
  await secretary.context().close()
  return { id: meeting.id, name: `Management Credit Committee — ${scheduled.label ?? title}` }
}

/** The meeting page's buttons smaller than 44 by 44 CSS pixels (Rules §11, decision 7; `smallTargets`). */
async function smallTargets(page: Page): Promise<string[]> {
  const small: string[] = []
  for (const target of await page.locator('main section').getByRole('button').all()) {
    if (!(await target.isVisible())) continue
    const box = await target.boundingBox()
    if (box && (box.height < 44 || box.width < 44)) {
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
      const heading = page.getByRole('heading', { level: 1, name: meeting.name })
      await expect(heading).toBeVisible()
      // "Back to the committee" above the title; one column at the room's size; no officer's tab for a member.
      const back = page.getByRole('link', { name: 'Back to Management Credit Committee' })
      expect((await back.boundingBox())?.y ?? 0).toBeLessThan((await heading.boundingBox())?.y ?? 0)
      await expect(page.getByText(/Dhaka time$/).first()).toHaveCSS('font-size', isPhone(width) ? '16px' : '17px')
      await expect(page.getByRole('region', { name: 'Will you attend?' })).toBeVisible()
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

      // My meetings: the meeting under Coming up, with the answer asked for.
      await app.visit('/me/meetings')
      const coming = page.getByRole('region', { name: 'Coming up' })
      const card = coming.getByRole('article', { name: `${meeting.name} · In person` })
      await expect(card).toBeVisible()
      await expect(card.getByRole('link', { name: /^Open the meeting / })).toBeVisible()
    })
  })
}

for (const width of WIDTHS) {
  test.describe(`the meeting page for its secretary at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.secretary })

    test('the officers’ tabs: underlined on desktop, pills on a phone; the ⋯ menu by state', async ({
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
      const menu = page.getByRole('button', { name: `Actions for ${meeting.name}` })
      await menu.click()
      const items = isPhone(width)
        ? page.getByRole('dialog', { name: `Actions for ${meeting.name}` })
        : page.getByRole('menu', { name: `Actions for ${meeting.name}` })
      await expect(items).toContainText('Start the meeting…')
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
    })
  })
}
