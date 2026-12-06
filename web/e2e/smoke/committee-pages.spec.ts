import type { Locator, Page } from '@playwright/test'
import { as, at, isPhone, WIDTHS } from '../committee-pages'
import { expect, test } from '../fixtures'
import { committeeId, dayFromNow, MeetingApi, myId } from '../meetings'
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
