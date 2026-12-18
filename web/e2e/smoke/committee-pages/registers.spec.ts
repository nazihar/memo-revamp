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

      test('analytics: a row or a card per committee, bars in the first series colour, the way back above the title', async ({
        app,
        page,
      }) => {
        await app.visit('/analytics/committees')
        // The CommitteeAnalytics boards (2026-12-17): the kit table, a committee a row; cards on a phone.
        const list = isPhone(width)
          ? page.getByRole('list', { name: 'Committee analytics' })
          : page.getByRole('table', { name: 'Committee analytics' })
        await expect(list).toBeVisible()
        const fill = list.locator('[data-bar] .memo-bar').first()
        if ((await fill.count()) > 0) await expect(fill).toHaveCSS('background-color', await seriesOne(page))

        await list.getByRole('link', { name: 'Management Credit Committee' }).click()
        // The detail is one larger read over the period: give it the time a loaded stack takes.
        const heading = page.getByRole('heading', { level: 1, name: 'Management Credit Committee' })
        await expect(heading).toBeVisible({ timeout: 20_000 })
        await expectAbove(page.getByRole('link', { name: 'Back to Committee analytics' }), heading)
        await expect(page.getByRole('tab', { name: 'Attendance' })).toHaveAttribute('aria-selected', 'true')
        const caption = 'Management Credit Committee — attendance'
        await expect(page.getByRole(isPhone(width) ? 'list' : 'table', { name: caption })).toBeVisible()
        await app.checkA11y()

        await page.getByRole('tab', { name: 'Meetings' }).click()
        await expect(page).toHaveURL(/tab=meetings/)
        await expect(page.getByRole(isPhone(width) ? 'list' : 'table', { name: 'Papers on time' })).toBeVisible()
        await app.checkA11y()
      })

      test('the decisions register has Export in its header; a resolution has its one way back above the title', async ({
        app,
        page,
      }) => {
        await app.visit('/decisions')
        const exportButton = page.getByRole('button', { name: 'Export', exact: true })
        await expect(exportButton).toBeVisible()
        await expectAbove(exportButton, page.getByRole('search', { name: 'Search and filter decisions' }))
        await expect(page.getByText(/^(No decisions|(More than )?[\d,]+ decisions?) · /)).toBeVisible()

        const resolution = page.locator('a[href^="/resolutions/"]').first()
        await expect(resolution).toBeVisible()
        const href = await resolution.getAttribute('href')
        await app.visit(href ?? '/decisions')
        // The Resolution board (2026-12-17): the item's title, the banner, the resolution as a card.
        const title = page.getByRole('heading', { level: 1 })
        await expect(title).toBeVisible()
        const back = page.getByRole('link', { name: /^Back to / })
        if ((await back.count()) > 0) await expectAbove(back, title)
        await expect(page.getByRole('region', { name: 'Where the resolution stands' })).toBeVisible()
        await expect(page.getByRole('region', { name: 'The resolution', exact: true })).toBeVisible()
      })
    })

    test.describe('as the organisation administrator', () => {
      test.use({ role: as.admin })

      test('the declarations register: the list kit, cards titled by the item on phones, a table on desktop', async ({
        app,
        page,
      }) => {
        await app.visit('/declarations')
        await expect(
          page.getByRole('heading', { level: 1, name: 'Register of declarations of interest' }),
        ).toBeVisible()
        // The list kit (the Declarations board, 2026-12-16): filters with no search box, and Export.
        const toolbar = page.getByRole('search', { name: 'Filter the register' })
        await expect(toolbar).toBeVisible()
        await expect(toolbar.getByRole('searchbox')).toHaveCount(0)
        await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeVisible()
        const caption = 'Declarations of interest, newest first'
        const empty = page.getByText('No declarations match these filters.')
        if (isPhone(width)) {
          const list = page.getByRole('list', { name: caption })
          await expect(list.or(empty).first()).toBeVisible()
          await expect(page.getByRole('table')).toHaveCount(0)
          if ((await list.count()) > 0) {
            await expect(list.locator('[data-row-title]').first()).toHaveText(/^\S+ .+$/)
            await expect(list.getByRole('listitem').first()).toContainText(
              /Leaving the room|Waiting for a decision|Taking part|Withdrawn/,
            )
          }
        } else {
          await expect(page.getByRole('table', { name: caption }).or(empty).first()).toBeVisible()
        }
      })
    })
  })
}
