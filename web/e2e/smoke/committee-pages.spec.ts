import type { Browser, Locator, Page } from '@playwright/test'
import { dhaka } from '../actions'
import { as, at, isPhone, WIDTHS } from '../committee-pages'
import { expect, test } from '../fixtures'
import { pdf } from '../legacy'
import { committeeId, dayFromNow, MeetingApi, myId, type Draft } from '../meetings'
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

// E09 T8: the agenda builder (design §4.5), for the MCC secretary, on a draft meeting four weeks ahead made through the
// API with the committee's standard agenda and one item. Desktop: a drag handle and a ⋯ menu per row. Phones: one
// column, no drag, every move in the ⋯ menu as a bottom sheet titled by the row. The item sheet's Who can see this has
// no "from the next release" line (E09-D15).
for (const width of WIDTHS) {
  test.describe(`the agenda builder at ${String(width)} px`, () => {
    test.use({ role: as.secretary, ...at(width) })

    test('the way back above the title, the status box, the rows with their menus, and the item sheet', async ({
      app,
      page,
    }) => {
      const item = `E2E agenda builder ${String(width)} ${String(Date.now())}`
      const api = new MeetingApi(page)
      const mcc = await committeeId(api, 'MCC')
      const meeting = await api.send<{ id: string }>(`/forums/${mcc}/meetings`, {
        kind: 'ORDINARY',
        title: `E2E agenda builder ${String(width)}`,
        startsAt: dhaka(28 * 24 * 60),
        endsAt: dhaka(28 * 24 * 60 + 90),
        timeZone: 'Asia/Dhaka',
        mode: 'IN_PERSON',
        location: 'Credit Committee Room, Level 9',
      })
      const draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
      const section = draft.sections.find((s) => s.title === 'For decision')?.id
      if (!section) throw new Error('no section For decision')
      await api.send<Draft>(
        `/meetings/${meeting.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section, title: item, purpose: 'DECISION', minutes: 20 },
        { version: draft.version },
      )

      await app.visit(`/meetings/${meeting.id}/agenda`)
      const back = page.getByRole('link', { name: 'Back to the meeting' })
      const title = page.getByRole('heading', { level: 1 })
      await expect(title).toHaveText(/^Agenda: /)
      // Above the title (E03, Rules §5).
      expect((await back.boundingBox())?.y ?? 0).toBeLessThan((await title.boundingBox())?.y ?? 0)
      await expect(page.getByText('Draft · not published yet')).toBeVisible()
      const row = page.getByRole('list', { name: 'For decision' }).getByRole('listitem').filter({ hasText: item })
      await expect(row).toContainText('20 min')
      // The page never scrolls sideways.
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBe(0)

      const drag = page.getByRole('button', { name: `Drag to move: ${item}` })
      const actions = page.getByRole('button', { name: `Actions for ${item}` })
      if (isPhone(width)) {
        await expect(drag).toHaveCount(0)
        await expect(page.getByRole('button', { name: /^Drag to move: / })).toHaveCount(0)
      } else {
        await expect(drag).toBeVisible()
      }
      await actions.click()
      const menu = isPhone(width)
        ? page.getByRole('dialog', { name: `Actions for ${item}` })
        : page.getByRole('menu', { name: `Actions for ${item}` })
      await expect(menu).toBeVisible()
      const command = isPhone(width) ? 'button' : 'menuitem'
      for (const name of ['Move up', 'Move to position…']) await expect(menu.getByRole(command, { name })).toBeVisible()
      await app.checkA11y()
      await menu.getByRole(command, { name: 'Who can see this…' }).click()

      const sheet = page.getByRole('dialog', { name: `· ${item}` })
      await expect(sheet.getByRole('radio', { name: 'Only these people' })).toBeVisible()
      await expect(sheet.getByText(/from the next release/)).toHaveCount(0)
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
    })
  })
}

// E09 T10: an action and the action taken report (design §4.6). A direct action of the Board Risk Committee for Demo
// Director, sent through the API by the company secretary, as `committee-actions.spec` does.
interface SentAction {
  id: string
  version: number
}

/** A new direct action of BRC owned by Demo Director, sent to them; [secretary] is the company secretary's page. */
async function sentAction(secretary: Page, ownerId: string, title: string): Promise<string> {
  const api = new MeetingApi(secretary)
  const brc = await committeeId(api, 'BRC')
  const draft = await api.send<SentAction>(`/forums/${brc}/actions`, {
    title,
    sourceNote: 'Chair’s instruction (end-to-end test)',
    owner: { kind: 'PERSON', userId: ownerId },
    dueDate: dayFromNow(30),
  })
  await api.send<SentAction>(`/actions/${draft.id}/issue`, undefined, { version: draft.version })
  return draft.id
}

/** A long form: a side sheet at the end on desktop (the right in English), a tall bottom sheet on phones. */
async function expectLongForm(sheet: Locator, width: number) {
  await expect(sheet).toBeVisible()
  const box = await sheet.boundingBox()
  if (isPhone(width)) {
    expect(box?.width).toBeCloseTo(width, 0)
  } else {
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeCloseTo(width, 0)
    expect(box?.width).toBeLessThan(width)
  }
}

for (const width of WIDTHS) {
  test.describe(`an action and the action taken report at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as its owner', () => {
      test.use({ role: as.chair })

      test('“What you can do” heads the owner’s buttons; Post an update and Mark as done are long forms', async ({
        app,
        page,
        browser,
      }) => {
        test.setTimeout(120_000)
        const title = `E2E action page ${String(width)} ${String(Date.now())}`
        const secretary = await pageAs(browser, as.secretary)
        const id = await sentAction(secretary, await myId(page), title)
        await secretary.context().close()

        await app.visit(`/actions/${id}`)
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
        await expect(page.getByText(/^BRC A\d+\/\d{4} · Board Risk Committee$/)).toBeVisible()
        const next = page.getByRole('region', { name: 'What you can do' })
        await expect(next.getByRole('heading', { level: 2, name: 'What you can do' })).toBeVisible()
        await expect(page.getByRole('heading', { level: 2, name: 'Timeline' })).toBeVisible()

        for (const name of ['Post an update', 'Mark as done']) {
          const opener = next.getByRole('button', { name })
          await opener.click()
          const sheet = page.getByRole('dialog', { name })
          await expectLongForm(sheet, width)
          await app.checkA11y()
          await page.keyboard.press('Escape')
          await expect(sheet).toBeHidden()
          await expect(opener).toBeFocused()
        }
      })
    })

    test.describe('as the committee’s secretary', () => {
      test.use({ role: as.secretary })

      test('Record an update is a long form; the report has the way back, its sections in words and the key', async ({
        app,
        page,
        browser,
      }) => {
        test.setTimeout(120_000)
        const title = `E2E action officer ${String(width)} ${String(Date.now())}`
        const owner = await pageAs(browser, as.chair)
        const ownerId = await myId(owner)
        await owner.context().close()
        const id = await sentAction(page, ownerId, title)

        await app.visit(`/actions/${id}`)
        const officer = page.getByRole('region', { name: 'For the committee’s officers' })
        const record = officer.getByRole('button', { name: 'Record an update for the owner' })
        await record.click()
        const sheet = page.getByRole('dialog', { name: /^Record an update for / })
        await expectLongForm(sheet, width)
        await app.checkA11y()
        await page.keyboard.press('Escape')
        await expect(sheet).toBeHidden()
        // Change the owner stays a centred dialog (one person and a reason).
        await officer.getByRole('button', { name: 'Change the owner' }).click()
        const changeOwner = page.getByRole('dialog', { name: 'Change the owner' })
        await expect(changeOwner).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(changeOwner).toBeHidden()

        // The demo's quarterly risk review: the report reads in words, the way back above its title.
        const api = new MeetingApi(page)
        const brc = await committeeId(api, 'BRC')
        const meetings = await api.get<{ items: { id: string; title: string }[] } | { id: string; title: string }[]>(
          `/forums/${brc}/meetings`,
        )
        const review = (Array.isArray(meetings) ? meetings : meetings.items).find(
          (m) => m.title === 'Quarterly risk review',
        )
        if (!review) throw new Error('no quarterly risk review')
        await app.visit(`/meetings/${review.id}/action-report`)
        const heading = page.getByRole('heading', { level: 1, name: /^Action taken report — / })
        await expect(heading).toBeVisible()
        const back = page.getByRole('link', { name: 'Back to the meeting' })
        await expect(back).toHaveAttribute('href', `/meetings/${review.id}`)
        const [backBox, headingBox] = [await back.boundingBox(), await heading.boundingBox()]
        expect(backBox?.y ?? 0).toBeLessThan(headingBox?.y ?? 0)
        await expect(page.getByRole('heading', { level: 2, name: /^1\. / })).toBeVisible()
        const key = page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: 'Key' }) })
        await expect(key.getByText('Overdue or off track')).toBeVisible()
        await expect(page.locator('[data-rag]').first()).toHaveText(/\S/)
      })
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
  await api.send<unknown>(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
  await api.send<Draft>(`/meetings/${meeting.id}/agenda/publish`, {}, { version: draft.version })
  // Scheduling numbers the meeting ("MCC 13/2026"); the meeting itself says so.
  const scheduled = await api.get<{ label: string | null }>(`/meetings/${meeting.id}`)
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

// E09 T9: the minutes. A meeting of the Management Credit Committee that has minutes (the demo's "Monthly credit
// review", approved by circulation, on a fresh stack; another held one on an older stack), as its secretary and as a
// member.
async function heldMeetingOfMcc(api: MeetingApi): Promise<string> {
  const mcc = await committeeId(api, 'MCC')
  const page = await api.get<{ items: { id: string; title?: string | null; status: string }[] }>(
    `/forums/${mcc}/meetings?status=MINUTES_APPROVED&status=HELD`,
  )
  const meeting = page.items.find((m) => m.title === 'Monthly credit review') ?? page.items[0]
  if (!meeting) throw new Error('no held meeting of MCC')
  return meeting.id
}

for (const width of WIDTHS) {
  test.describe(`the minutes at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as the secretary', () => {
      test.use({ role: as.secretary })

      test('Back above the title, the steps and the parts as cards at the room size', async ({ app, page }) => {
        const meetingId = await heldMeetingOfMcc(new MeetingApi(page))
        await app.visit(`/meetings/${meetingId}/minutes`)
        const title = page.getByRole('heading', { level: 1, name: /^Minutes — Management Credit Committee/ })
        await expect(title).toBeVisible()
        const back = page.getByRole('link', { name: 'Back to the meeting' })
        await expect(back).toHaveAttribute('href', `/meetings/${meetingId}`)
        const [backBox, titleBox] = [await back.boundingBox(), await title.boundingBox()]
        expect(backBox?.y ?? 0).toBeLessThan(titleBox?.y ?? 0)
        // The steps: a row on desktop, one under another on phones.
        const steps = page.getByRole('navigation', { name: 'Steps' }).getByRole('listitem')
        await expect(steps).toHaveCount(5)
        const [first, second] = [await steps.nth(0).boundingBox(), await steps.nth(1).boundingBox()]
        if (isPhone(width)) expect(second?.y ?? 0).toBeGreaterThan(first?.y ?? 0)
        else expect(second?.y).toBe(first?.y)
        // 17 px from 640 px, 16 on phones; the room's buttons are 44 px.
        await expect(title.locator('xpath=ancestor::section[1]')).toHaveCSS(
          'font-size',
          isPhone(width) ? '16px' : '17px',
        )
        for (const button of await page.getByRole('main').getByRole('button').all()) {
          expect((await button.boundingBox())?.height ?? 44).toBeGreaterThanOrEqual(44)
        }
        await app.checkA11y()
      })
    })

    test.describe('as a member', () => {
      test.use({ role: as.member })

      test('the minutes to read, or the title and the meeting’s state with the sentence under them', async ({
        app,
        page,
      }) => {
        const meetingId = await heldMeetingOfMcc(new MeetingApi(page))
        await app.visit(`/meetings/${meetingId}/minutes`)
        await expect(
          page.getByRole('heading', { level: 1, name: /^Minutes — Management Credit Committee/ }),
        ).toBeVisible()
        await expect(
          page.getByRole('navigation', { name: 'Steps' }).or(page.getByText('This copy is not available to you.')),
        ).toBeVisible()
        await app.checkA11y()
      })
    })
  })
}

// E09 T4: Committees, a committee, a paper and My committees (design §4.1). The demo's Management Credit Committee.
for (const width of WIDTHS) {
  test.describe(`committees, a committee, a paper and My committees at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as the administrator', () => {
      test.use({ role: as.admin })

      test('Committees as a table or cards; New committee a long form; the committee’s ⋯ menu', async ({
        app,
        page,
      }) => {
        await app.visit('/committees')
        await expect(page.getByRole('heading', { level: 1, name: 'Committees' })).toBeVisible()
        if (isPhone(width)) {
          const card = page
            .getByRole('list', { name: 'Committees you may see' })
            .getByRole('listitem')
            .filter({ has: page.getByRole('link', { name: 'Management Credit Committee', exact: true }) })
          await expect(card.locator('[data-phone-line="1"] > *').first()).toHaveText('MCC')
          await expect(card.locator('[data-phone-line="2"] > *').first()).toHaveText(/^Chair: /)
          await expect(card.locator('[data-phone-line="2"] > *').nth(1)).toHaveText(/ members?$/)
        } else {
          const table = page.getByRole('table', { name: 'Committees you may see' })
          await expect(table.getByRole('columnheader')).toHaveText([
            'Name',
            'Code',
            'Type',
            'Chair',
            'Members',
            'Status',
          ])
        }

        const add = page.getByRole('button', { name: 'New committee' })
        await add.click()
        const sheet = page.getByRole('dialog', { name: 'New committee' })
        await expectLongForm(sheet, width)
        await app.checkA11y()
        await page.keyboard.press('Escape')
        await expect(sheet).toBeHidden()
        await expect(add).toBeFocused()

        await page.getByRole('link', { name: 'Management Credit Committee', exact: true }).click()
        const heading = page.getByRole('heading', { level: 1, name: 'Management Credit Committee (MCC)' })
        await expect(heading).toBeVisible()
        const back = page.getByRole('link', { name: 'Back to Committees' })
        const [backBox, headingBox] = [await back.boundingBox(), await heading.boundingBox()]
        expect(backBox?.y ?? 0).toBeLessThan(headingBox?.y ?? 0)
        await expect(page.getByRole('tablist', { name: 'Parts of the committee page' })).toHaveAttribute(
          'data-look',
          isPhone(width) ? 'pills' : 'underline',
        )
        await page.getByRole('button', { name: 'More actions' }).click()
        const menu = isPhone(width)
          ? page.getByRole('dialog', { name: 'More actions' })
          : page.getByRole('menu', { name: 'More actions' })
        await expect(menu).toBeVisible()
        await expect(menu.getByText('Dissolve')).toBeVisible()
        await app.checkA11y()
        await page.keyboard.press('Escape')
        await expect(menu).toBeHidden()
      })
    })

    test.describe('as the committee’s secretary', () => {
      test.use({ role: as.secretary })

      test('members as cards on phones, the papers with their Triage menu, a paper’s page and the meetings', async ({
        app,
        page,
      }) => {
        test.setTimeout(120_000)
        const api = new MeetingApi(page)
        const mcc = await committeeId(api, 'MCC')
        await app.visit(`/committees/${mcc}`)
        await expect(page.getByRole('heading', { level: 1, name: 'Management Credit Committee (MCC)' })).toBeVisible()
        if (isPhone(width)) {
          const members = page.getByRole('list', { name: /^Members on / })
          await expect(members.locator('[data-phone-line="1"]').first()).toBeVisible()
        } else {
          await expect(page.getByRole('table', { name: /^Members on / })).toBeVisible()
        }

        await page.getByRole('tab', { name: /^Submissions/ }).click()
        await expect(page).toHaveURL(/[?&]tab=submissions\b/)
        await expect(page.getByRole('button', { name: /^Waiting/, pressed: true })).toBeVisible()
        await app.checkA11y()
        const triage = page.getByRole('button', { name: /^Triage / }).first()
        if (await triage.isVisible()) {
          await expect(triage).toHaveText('Triage')
          await triage.click()
          const name = (await triage.getAttribute('aria-label')) ?? ''
          const menu = isPhone(width) ? page.getByRole('dialog', { name }) : page.getByRole('menu', { name })
          await expect(menu).toBeVisible()
          await app.checkA11y()
          await page.keyboard.press('Escape')
          await expect(menu).toBeHidden()
        }

        // A paper of the committee: the way back above the title, its timeline.
        const papers = await api.get<{ id: string }[]>(`/forums/${mcc}/submissions`)
        const first = papers[0]
        if (first) {
          await app.visit(`/committees/${mcc}/submissions/${first.id}`)
          const title = page.getByRole('heading', { level: 1, name: 'Paper for Management Credit Committee' })
          await expect(title).toBeVisible()
          const back = page.getByRole('link', { name: 'Back to Management Credit Committee' })
          const [backBox, titleBox] = [await back.boundingBox(), await title.boundingBox()]
          expect(backBox?.y ?? 0).toBeLessThan(titleBox?.y ?? 0)
          await expect(page.getByRole('list', { name: 'What has happened to the paper' })).toBeVisible()
          await app.checkA11y()
          await back.click()
          await expect(page.getByRole('tab', { name: /^Submissions/, selected: true })).toBeVisible()
        }

        await page.getByRole('tab', { name: 'Meetings' }).click()
        const lists = page.getByRole('tablist', { name: 'Which meetings' })
        await expect(lists.getByRole('tab')).toHaveText(['Upcoming', 'Past', 'Cancelled'])
        await expect(page.getByRole('button', { name: 'Schedule a meeting' })).toBeVisible()
        await app.checkA11y()
      })
    })

    test.describe('as a member', () => {
      test.use({ role: as.member })

      test('My committees: a card per membership, opening the committee', async ({ app, page }) => {
        await app.visit('/me/committees')
        await expect(page.getByRole('heading', { level: 1, name: 'My committees' })).toBeVisible()
        const card = page.getByRole('article', { name: 'Management Credit Committee' })
        await expect(card).toBeVisible()
        await expect(card.getByText(/· (votes|does not vote)/)).toBeVisible()
        await expect(card.getByRole('link', { name: 'Open Management Credit Committee' })).toBeVisible()
      })
    })
  })
}
