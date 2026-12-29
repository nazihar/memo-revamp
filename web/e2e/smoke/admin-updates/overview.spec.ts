import { expect, test } from '../../fixtures'
import { sideways } from '../../focus'

/**
 * The administration overview (feature updates, item 38): the figures and the lines of "Waiting for you" open their
 * lists already narrowed, and a phone keeps the settings closed until a group is tapped.
 */
test.describe('on a computer', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1280, height: 900 } })

  test('three figures, each opening its list, and every group of settings', async ({ app, page }) => {
    await app.visit('/admin')
    const figures = page.getByRole('list', { name: 'Your organisation in figures' })
    await expect(figures.getByRole('link')).toHaveCount(3)
    await expect(figures.getByRole('link', { name: /^People using memo [\d,]+ All can sign in/ })).toBeVisible()
    const groups = page.getByRole('region', { name: 'All settings' }).getByRole('heading', { level: 3 })
    await expect(groups).toHaveText([
      'People and access',
      'Memo types',
      'Workflows',
      'Settings',
      'Committee types',
      'Records',
    ])
    await app.checkA11y()

    await figures.getByRole('link', { name: /^Overdue tasks/ }).click()
    await expect(page.getByRole('tab', { name: /^Overdue/ })).toHaveAttribute('aria-selected', 'true')
    await app.visit('/admin')
    await figures.getByRole('link', { name: /^Invited, not joined yet/ }).click()
    await expect(page.getByRole('tab', { name: /^Invited/ })).toHaveAttribute('aria-selected', 'true')
  })
})

test.describe('on a phone', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 390, height: 844 } })

  test('what is waiting comes first, and a group opens when tapped', async ({ app, page }) => {
    await app.visit('/admin')
    const waiting = page.getByRole('region', { name: 'Waiting for you' })
    const figures = page.getByRole('list', { name: 'Your organisation in figures' })
    await expect(figures.getByRole('link')).toHaveCount(3)
    const top = async (of: typeof waiting) => (await of.boundingBox())?.y ?? 0
    expect(await top(waiting)).toBeLessThan(await top(figures))

    const main = page.getByRole('main')
    const group = main.getByRole('button', { name: 'People and access', exact: true })
    await expect(group).toHaveAttribute('aria-expanded', 'false')
    await expect(main.getByRole('link', { name: /^Roles/ })).toHaveCount(0)
    await group.click()
    await expect(group).toHaveAttribute('aria-expanded', 'true')
    expect(await sideways(page)).toBe(0)
    await app.checkA11y()

    await main.getByRole('link', { name: /^Roles/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Roles' })).toBeVisible()
  })
})
