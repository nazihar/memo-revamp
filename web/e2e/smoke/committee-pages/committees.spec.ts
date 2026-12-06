import { as, at, expectLongForm, isPhone, WIDTHS } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { committeeId, MeetingApi } from '../../meetings'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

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
