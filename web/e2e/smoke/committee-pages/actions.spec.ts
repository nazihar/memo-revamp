import type { Page } from '@playwright/test'
import { as, at, expectLongForm, pressAction, WIDTHS } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { committeeId, dayFromNow, MeetingApi, myId } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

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

for (const width of WIDTHS) {
  test.describe(`an action and the action taken report at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as its owner', () => {
      test.use({ role: as.chair })

      test('the owner’s actions are in the header’s toolbar; Post an update and Mark as done are long forms', async ({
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
        await expect(page.getByText(/^BRC A\d+\/\d{4}$/).first()).toBeVisible()
        await expect(page.getByRole('link', { name: 'Back to my actions' })).toBeVisible()
        await expect(page.getByRole('region', { name: 'Where the action stands' })).toContainText(/^Due on /)
        await expect(page.getByRole('heading', { level: 2, name: 'Timeline' })).toBeVisible()
        await expect(page.getByRole('heading', { level: 2, name: 'About this action' })).toBeVisible()
        const bar = page.getByRole('toolbar', { name: 'Action’s actions' })
        if (width < 640) await expect(bar).toHaveAttribute('data-slot', 'decision-bar')

        for (const name of ['Post an update', 'Mark as done']) {
          const opener = bar.getByRole('button', { name, exact: true })
          const inBar = (await opener.count()) > 0
          await pressAction(page, name)
          const sheet = page.getByRole('dialog', { name })
          await expectLongForm(sheet, width)
          await app.checkA11y()
          await page.keyboard.press('Escape')
          await expect(sheet).toBeHidden()
          if (inBar) await expect(opener).toBeFocused()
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
        await expect(page.getByRole('link', { name: 'Back to Board Risk Committee' })).toBeVisible()
        await pressAction(page, 'Record an update for the owner')
        const sheet = page.getByRole('dialog', { name: /^Record an update for / })
        await expectLongForm(sheet, width)
        await app.checkA11y()
        await page.keyboard.press('Escape')
        await expect(sheet).toBeHidden()
        // Change the owner stays a centred dialog (one person and a reason).
        await pressAction(page, 'Change the owner')
        const changeOwner = page.getByRole('dialog', { name: 'Change the owner' })
        await expect(changeOwner).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(changeOwner).toBeHidden()

        // The demo's quarterly risk review: the report reads in words, the way back to the meeting above its title.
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
        const heading = page.getByRole('heading', { level: 1, name: /^Action taken report for / })
        await expect(heading).toBeVisible()
        const back = page.getByRole('link', { name: /^Back to BRC / })
        await expect(back).toHaveAttribute('href', `/meetings/${review.id}`)
        const [backBox, headingBox] = [await back.boundingBox(), await heading.boundingBox()]
        expect(backBox?.y ?? 0).toBeLessThan(headingBox?.y ?? 0)
        await expect(page.getByRole('heading', { level: 2, name: /^1\. / })).toBeVisible()
        const key = page.getByRole('region', { name: 'Key' })
        await expect(key.getByText('Overdue or off track')).toBeVisible()
        await expect(page.locator('[data-rag]').first()).toHaveText(/\S/)
      })
    })
  })
}
