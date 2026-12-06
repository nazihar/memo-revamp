import type { Locator, Page } from '@playwright/test'
import { as, at, isPhone, WIDTHS } from '../../committee-pages'
import { expect, test } from '../../fixtures'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

// E09 T11: a resolution, the decisions and declarations registers, and committee analytics (design §4.6, §4.7), with
// the demo's held meetings and numbered resolutions.

/** The colour `--series-1` resolves to on this page (light or dark), as the browser writes a computed colour. */
async function seriesOne(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--series-1)'
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()
    return colour
  })
}

/** [above] is drawn higher on the page than [below]. */
async function expectAbove(above: Locator, below: Locator) {
  const [a, b] = [await above.boundingBox(), await below.boundingBox()]
  expect(a?.y ?? 0).toBeLessThan(b?.y ?? 0)
}

for (const width of WIDTHS) {
  test.describe(`the registers and committee analytics at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as the company secretary', () => {
      test.use({ role: as.secretary })

      test('analytics: cards on phones, bars in the first series colour, “All committee analytics” at the top', async ({
        app,
        page,
      }) => {
        await app.visit('/analytics/committees')
        const credit = page.getByRole('figure', { name: 'Management Credit Committee' })
        await expect(credit).toBeVisible()
        if (isPhone(width)) {
          await expect(credit.getByRole('table')).toHaveCount(0)
          const cards = credit.getByRole('list', { name: 'Management Credit Committee' }).getByRole('listitem')
          await expect(cards).toHaveCount(6)
          await expect(cards.first()).toContainText('Attendance')
        } else {
          await expect(credit.getByRole('table', { name: 'Management Credit Committee' })).toBeVisible()
        }
        const fill = credit.locator('[data-bar] .memo-bar').first()
        if ((await fill.count()) > 0) await expect(fill).toHaveCSS('background-color', await seriesOne(page))

        await credit.getByRole('link', { name: 'Committee detail' }).click()
        // The detail is one larger read over the period: give it the time a loaded stack takes.
        const heading = page.getByRole('heading', { level: 1, name: 'Management Credit Committee' })
        await expect(heading).toBeVisible({ timeout: 20_000 })
        await expect(page.getByRole('link', { name: 'All committee analytics' })).toBeVisible()
        await expect(page.getByRole('figure', { name: 'Papers on time' })).toBeVisible()
        await app.checkA11y()

        await page.getByRole('link', { name: 'Attendance per member' }).first().click()
        const caption = 'Management Credit Committee — attendance'
        await expect(page.getByRole('heading', { level: 1, name: caption })).toBeVisible()
        if (isPhone(width)) {
          await expect(page.getByRole('list', { name: caption })).toBeVisible()
          await expect(page.getByRole('combobox', { name: 'Order' })).toBeVisible()
        } else {
          await expect(page.getByRole('table', { name: caption })).toBeVisible()
        }
        await app.checkA11y()
      })

      test('the decisions register has Export in its header; a resolution has its one way back above the title', async ({
        app,
        page,
      }) => {
        await app.visit('/decisions')
        const exportButton = page.getByRole('button', { name: 'Export…' })
        await expect(exportButton).toBeVisible()
        await expectAbove(exportButton, page.getByRole('search', { name: 'Decisions' }))
        await expect(page.getByRole('heading', { level: 2, name: /^(Showing|No decisions)/ })).toBeVisible()

        const resolution = page.locator('a[href^="/resolutions/"]').first()
        await expect(resolution).toBeVisible()
        const href = await resolution.getAttribute('href')
        await app.visit(href ?? '/decisions')
        const title = page.getByRole('heading', { level: 1, name: /^Resolution / })
        await expect(title).toBeVisible()
        const back = page.getByRole('link', { name: 'Back to the meeting' })
        if ((await back.count()) > 0) await expectAbove(back, title)
        await expect(page.getByText(/^(Minutes|Memo)$/).first()).toBeVisible()
      })
    })

    test.describe('as the organisation administrator', () => {
      test.use({ role: as.admin })

      test('the declarations register: cards titled “{member} · {state}” on phones, a table on desktop', async ({
        app,
        page,
      }) => {
        await app.visit('/declarations')
        await expect(
          page.getByRole('heading', { level: 1, name: 'Register of declarations of interest' }),
        ).toBeVisible()
        await expect(
          page.getByRole('search', { name: 'Filters' }).getByRole('button', { name: 'Search', exact: true }),
        ).toBeVisible()
        const caption = 'Declarations of interest, newest first'
        const empty = page.getByText('No declarations match these filters.')
        if (isPhone(width)) {
          const list = page.getByRole('list', { name: caption })
          await expect(list.or(empty).first()).toBeVisible()
          await expect(page.getByRole('table')).toHaveCount(0)
          if ((await list.count()) > 0) {
            await expect(list.locator('[data-row-title]').first()).toHaveText(
              /^.+ · (Leaving the room|Waiting for a decision|Taking part|Withdrawn)$/,
            )
          }
        } else {
          await expect(page.getByRole('table', { name: caption }).or(empty).first()).toBeVisible()
        }
      })
    })
  })
}
