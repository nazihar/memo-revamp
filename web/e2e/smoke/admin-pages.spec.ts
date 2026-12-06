import type { Page } from '@playwright/test'
import { expectVisibleFocus, lookOf, LOOKS, sideways, stopsInMain } from '../focus'
import { memoTypeVersion } from '../memo-type'
import { expect, test } from '../fixtures'

/**
 * The administration pages at desktop and phone widths (redesign E07, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`). Each E07 screen task appends its pages;
 * don't reorder.
 */

// E07 T7: Workflows and the builder.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`workflows at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the list and the builder', async ({ app, page }) => {
      await app.visit('/admin/workflows')
      await expect(page.getByRole('heading', { level: 1, name: 'Workflows' })).toBeVisible()
      await expect(page.getByRole('tab', { name: /^Changes in progress/ })).toBeVisible()
      await page.getByRole('searchbox', { name: 'Filter by name or key' }).fill('credit')
      await expect(page.getByRole('link', { name: 'Credit facility' })).toBeVisible()
      await page.getByRole('button', { name: 'Actions for Credit facility' }).click()
      await app.checkA11y()
      await page.keyboard.press('Escape')

      await page.getByRole('link', { name: 'Credit facility' }).click()
      await expect(page.getByRole('combobox', { name: 'Version' })).toHaveText(/Version \d+ · /)
      if (width < 640) {
        // Phones: no diagram; the Steps view is the default, and Simulate opens as a sheet.
        await page.getByRole('tab', { name: 'Diagram' }).click()
        await expect(page.getByText(/^The diagram needs a wider screen/)).toBeVisible()
        await page.getByRole('tab', { name: 'Steps' }).click()
        await expect(page.getByRole('list', { name: 'Steps, in the order they are written' })).toBeVisible()
        await page.getByRole('button', { name: 'Simulate' }).click()
        await expect(page.getByRole('dialog', { name: 'Simulate' })).toBeVisible()
      } else {
        await page.getByRole('tab', { name: 'Diagram' }).click()
        await expect(page.getByRole('group', { name: 'Workflow diagram' })).toBeVisible()
        await page.getByRole('button', { name: 'Simulate' }).click()
        await expect(page.getByRole('region', { name: 'Simulate' })).toBeVisible()
      }
      await app.checkA11y()
    })
  })
}

// E07 T10: Settings and the Save bar.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`settings at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('security: the cards, what people will notice, and the Save bar while there are changes', async ({
      app,
      page,
    }) => {
      await app.visit('/admin/security')
      await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible()
      await expect(page.getByRole('complementary', { name: 'What people will notice' })).toBeVisible()
      const bar = page.getByRole('region', { name: 'Save the security settings' })
      await expect(bar).toBeHidden()
      const lock = page.getByLabel('Lock lasts (minutes)')
      const before = await lock.inputValue()
      await lock.fill(before === '45' ? '46' : '45')
      await expect(bar).toContainText('Unsaved changes.')
      await app.checkA11y()
      await bar.getByRole('button', { name: 'Discard changes' }).click()
      await expect(bar).toBeHidden()
      await expect(lock).toHaveValue(before)
    })

    test('email: the server, the Change dialog and the log’s tabs', async ({ app, page }) => {
      await app.visit('/admin/email')
      await expect(page.getByRole('heading', { level: 1, name: 'Email delivery' })).toBeVisible()
      await expect(page.getByRole('tab', { name: /^Failed/ })).toBeVisible()
      await expect(page.getByText(/^A failed email is tried again, up to 8 attempts/)).toBeVisible()
      await page.getByRole('button', { name: /^(Change|Use your own mail server)$/ }).click()
      const dialog = page.getByRole('dialog', { name: /mail server$/ })
      await expect(dialog.getByLabel('Mail server')).toBeVisible()
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toBeHidden()
    })

    test('branding: three checks per colour, the preview and the Save bar', async ({ app, page }) => {
      await app.visit('/admin/branding')
      await expect(page.getByRole('heading', { level: 1, name: 'Branding' })).toBeVisible()
      await expect(page.getByText('Light theme', { exact: true })).toBeVisible()
      await expect(page.getByText('Dark theme', { exact: true })).toBeVisible()
      const light = page.getByLabel('Colour, light theme')
      const before = await light.inputValue()
      await light.fill(before === '#1f4e8c' ? '#1f4e8d' : '#1f4e8c')
      await expect(page.getByText('Links on the page')).toBeVisible()
      const bar = page.getByRole('region', { name: 'Save the branding' })
      await expect(bar).toContainText('Unsaved changes.')
      await app.checkA11y()
      await bar.getByRole('button', { name: 'Discard changes' }).click()
      await expect(bar).toBeHidden()
    })

    test('language and terms: the defaults, the time zones and the terms by language', async ({ app, page }) => {
      await app.visit('/admin/language')
      await expect(page.getByRole('heading', { level: 1, name: 'Language and terms' })).toBeVisible()
      await page.getByRole('combobox', { name: 'Time zone' }).click()
      await expect(page.getByRole('combobox', { name: 'Search time zones' })).toBeFocused()
      await expect(page.getByRole('option', { name: /^Asia\/Dhaka \(GMT\+6\)$/ })).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await page.getByRole('tab', { name: 'العربية (Arabic)' }).click()
      await expect(page.getByRole('columnheader', { name: 'Grammatical gender' })).toBeVisible()
      await app.checkA11y()
    })
  })
}

// E07 T5: Memo types and the memo type editor.
for (const [width, height] of [
  [1280, 800],
  [390, 844],
] as const) {
  test.describe(`memo types at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the list, its switch-off confirmation and a type’s tabs', async ({ app, page }) => {
      await app.visit('/admin/memo-types')
      await expect(page.getByRole('heading', { level: 1, name: 'Memo types' })).toBeVisible()
      await page.getByRole('tab', { name: /^In use \d+$/ }).click()

      // The row menu's Switch off asks first; Keep leaves it as it was.
      await page.getByRole('button', { name: 'Actions for Credit proposal' }).click()
      await page
        .getByRole('menuitem', { name: 'Switch off' })
        .or(page.getByRole('button', { name: 'Switch off', exact: true }))
        .click()
      const confirm = page.getByRole('dialog', { name: 'Switch off Credit proposal?' })
      await expect(confirm.getByText(/Memos already written keep it/)).toBeVisible()
      await app.checkA11y()
      await confirm.getByRole('button', { name: 'Keep' }).click()
      await expect(confirm).toBeHidden()

      // Nothing matches: the box says so and clears the filter.
      await page.getByRole('searchbox', { name: 'Filter memo types' }).fill('no such memo type zz')
      await expect(page.getByText('No memo type matches.')).toBeVisible()
      await page.getByRole('button', { name: 'Clear the filter' }).click()

      await page.getByRole('link', { name: 'Credit proposal', exact: true }).click()
      await expect(memoTypeVersion(page)).toHaveText(/^Version \d+ · /)
      await expect(page.getByRole('link', { name: 'Back to Memo types' })).toBeVisible()
      for (const tab of [/^Settings$/, /^Form$/, /^Numbering$/, /^Changes/]) {
        await page.getByRole('tab', { name: tab }).click()
        await app.checkA11y()
      }
    })
  })
}

// E07 T4: People and access.
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })

async function openDemoUser(page: Page) {
  await page.getByRole('link', { name: 'Demo User', exact: true }).click()
  await expect(heading(page, 'Demo User')).toBeVisible()
}

for (const width of [1280, 390]) {
  test.describe(`people and access at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height: 800 } })

    test('Users and a user’s page', async ({ app, page }) => {
      await app.visit('/admin/users')
      await expect(heading(page, 'Users')).toBeVisible()
      await expect(page.getByRole('tablist', { name: 'Show users' })).toBeVisible()
      await expect(page.getByRole('searchbox', { name: 'Search by name or email' })).toBeVisible()
      await openDemoUser(page)
      await expect(page.getByRole('button', { name: 'Give a role' })).toBeVisible()
      await app.checkA11y()
    })

    test('Roles, a built-in role read-only', async ({ app, page }) => {
      await app.visit('/admin/roles')
      await expect(heading(page, 'Roles')).toBeVisible()
      await page.getByRole('button', { name: 'Actions for Organisation administrator' }).click()
      // A menu on wide screens, a sheet of buttons on phones.
      const view = page.getByRole(width > 860 ? 'menuitem' : 'button', { name: 'View permissions' })
      await view.click()
      const dialog = page.getByRole('dialog', { name: 'Organisation administrator' })
      await expect(dialog.getByText('Built-in roles cannot change. Copy it to make your own.')).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Copy to a new role' })).toBeVisible()
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Close' }).first().click()
      await expect(dialog).toHaveCount(0)
    })

    test('Classification', async ({ app, page }) => {
      await app.visit('/admin/classifications')
      await expect(heading(page, 'Classification')).toBeVisible()
      await expect(page.getByText('Strictly Confidential').first()).toBeVisible()
      if (width > 860) {
        // D3: the first level cannot be made less sensitive; each button shows its own arrow.
        const up = page.getByRole('button', { name: /^Make .+ less sensitive$/ }).first()
        await expect(up).toBeDisabled()
      }
    })
  })
}

// E07 T3: the Overview and Open tasks; E07 T8: the delegation of authority.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`overview, open tasks and authority at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the overview and open tasks', async ({ app, page }) => {
      await app.visit('/admin')
      await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible()
      // What waits for the admin, or a line saying nothing does; then the sections with their entries.
      await expect(page.getByRole('region', { name: 'Waiting for you' })).toBeVisible()
      // The entry in the page, not the sidebar's link of the same name.
      const entry = page.getByRole('main').getByRole('link', { name: /^Open tasks/ })
      await expect(entry).toBeVisible()
      await app.checkA11y()

      await entry.click()
      await expect(page.getByRole('heading', { level: 1, name: 'Open tasks' })).toBeVisible()
      await expect(page.getByRole('tab', { name: /^All open tasks/ })).toHaveAttribute('aria-selected', 'true')
      // Phones list the tasks as cards, not a table (Rules §6).
      const tasks = page.getByRole(width < 640 ? 'list' : 'table', { name: 'Open workflow tasks' })
      await expect(tasks.or(page.getByText('No task is open.'))).toBeVisible()
      await app.checkA11y()
    })

    test('the delegation of authority', async ({ app, page }) => {
      await app.visit('/admin/workflow/doa')
      await expect(page.getByRole('heading', { level: 1, name: 'Delegation of authority' })).toBeVisible()
      if (width < 640) {
        // Phones: the kit's version picker in place of the versions table.
        await expect(page.getByRole('combobox', { name: 'Version', exact: true })).toHaveText(/Version \d+ · /)
        await expect(page.getByRole('table', { name: 'Versions, newest first' })).toHaveCount(0)
      } else {
        await expect(page.getByRole('table', { name: 'Versions, newest first' })).toBeVisible()
        await expect(page.getByRole('heading', { level: 2, name: /^Version \d+$/ })).toBeVisible()
      }
      await expect(page.getByRole('heading', { level: 2, name: 'Rules' })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Who approves this?' })).toBeVisible()
      await app.checkA11y()
    })
  })
}

// E09 T12: Committee types on the admin list, and a type on the versioned editor.
for (const [width, height] of [
  [1280, 800],
  [390, 844],
] as const) {
  test.describe(`committee types at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the list, its switch-off confirmation and a type’s tabs', async ({ app, page }) => {
      await app.visit('/admin/committee-types')
      await expect(page.getByRole('heading', { level: 1, name: 'Committee types' })).toBeVisible()
      await page.getByRole('tab', { name: /^In use \d+$/ }).click()

      // The row menu's Switch off asks first (decision 6); Keep leaves it as it was.
      const first = page.locator('main a[href^="/admin/committee-types/"]').first()
      const name = (await first.textContent()) ?? ''
      await page.getByRole('button', { name: `Actions for ${name}` }).click()
      // On phones the row menu is a bottom sheet of buttons (ResponsiveMenu); on desktop a menu.
      await page.getByRole(width < 860 ? 'button' : 'menuitem', { name: 'Switch off', exact: true }).click()
      const confirm = page.getByRole('dialog', { name: `Switch off ${name}?` })
      await expect(confirm.getByText('New committees cannot use this type. Those that do keep working.')).toBeVisible()
      await app.checkA11y()
      await confirm.getByRole('button', { name: 'Keep' }).click()
      await expect(confirm).toBeHidden()

      // Nothing matches: the box says so and clears the filter.
      await page.getByRole('searchbox', { name: 'Filter committee types' }).fill('no such committee type zz')
      await expect(page.getByText('No committee type matches.')).toBeVisible()
      await page.getByRole('button', { name: 'Clear the filter' }).click()

      await page.getByRole('link', { name, exact: true }).click()
      await expect(page.getByRole('combobox', { name: 'Version' })).toHaveText(/^Version \d+ · /)
      await expect(page.getByRole('link', { name: 'Back to Committee types' })).toBeVisible()
      for (const tab of [
        /^Policy$/,
        /^Quorum$/,
        /^Outcomes$/,
        /^Terms$/,
        /^Agenda$/,
        /^Meetings$/,
        /^Minutes$/,
        /^Actions$/,
        /^Changes/,
      ]) {
        await page.getByRole('tab', { name: tab }).click()
        await app.checkA11y()
      }
    })
  })
}

// E07 T6: Numbering and Distribution lists.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`numbering and distribution lists at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('numbering', async ({ app, page }) => {
      await app.visit('/admin/memo-numbering')
      await expect(page.getByRole('heading', { level: 1, name: 'Memo numbering' })).toBeVisible()
      // The first counter's register opens with the page.
      await expect(page.getByRole('heading', { name: /^Register of / })).toBeVisible()
      await app.checkA11y()
    })

    test('distribution lists', async ({ app, page }) => {
      await app.visit('/admin/distribution-lists')
      await expect(page.getByRole('heading', { level: 1, name: 'Distribution lists' })).toBeVisible()
      await page.getByRole('button', { name: 'Add list' }).first().click()
      const dialog = page.getByRole('dialog', { name: 'Add list' })
      await expect(dialog.getByRole('radiogroup', { name: 'Add a' })).toBeVisible()
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toHaveCount(0)
      await app.checkA11y()
    })
  })
}

// E07 T9: Queues, Substitutions and the Business calendar.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`queues, substitutions and the calendar at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('queues', async ({ app, page }) => {
      await app.visit('/admin/workflow/queues')
      await expect(page.getByRole('heading', { level: 1, name: 'Queues' })).toBeVisible()
      await app.checkA11y()
      await page.getByRole('button', { name: 'Add queue' }).first().click()
      const dialog = page.getByRole('dialog', { name: 'Add queue' })
      await dialog.getByRole('button', { name: 'Save' }).click()
      // Name and Key each say what is wrong under the field.
      await expect(dialog.getByText('Required.')).toHaveCount(2)
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
    })

    test('substitutions', async ({ app, page }) => {
      await app.visit('/admin/workflow/substitutions')
      await expect(page.getByRole('heading', { level: 1, name: 'Substitutions' })).toBeVisible()
      await expect(page.getByRole('tab', { name: /^In force/ })).toBeVisible()
      await app.checkA11y()
      await page.getByRole('button', { name: 'Add substitution' }).first().click()
      await expect(page.getByRole('dialog', { name: 'Add substitution' })).toBeVisible()
      await app.checkA11y()
    })

    test('the business calendar', async ({ app, page }) => {
      await app.visit('/admin/workflow/calendar')
      await expect(page.getByRole('heading', { level: 1, name: 'Business calendar' })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Working hours' })).toBeVisible()
      await expect(page.getByRole('table', { name: /\d{4}/ })).toBeVisible()
      await expect(page.getByText(/^For example, a task due in 3 working days from now is due .*\d/)).toBeVisible()
      await app.checkA11y()
    })
  })
}

// E07 T11: Audit and Import.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
] as const) {
  test.describe(`audit and import at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('audit: the filters, an entry’s change and the Export dialog', async ({ app, page }) => {
      await app.visit('/admin/audit')
      await expect(page.getByRole('heading', { level: 1, name: 'Audit' })).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Records' })).toBeVisible()
      const filters = page.getByRole('search', { name: 'Filter the entries' })
      await expect(filters.getByLabel('Action starts with')).toBeVisible()
      await expect(page.getByText(/^Times are in .+\. Older entries load as you ask for them\.$/)).toBeVisible()
      const details = page.getByRole('button', { name: 'Details', exact: true }).first()
      await details.click()
      await expect(page.getByRole('table', { name: 'What changed' })).toBeVisible()
      await app.checkA11y()

      // With a filter, the dialog says the export cannot prove that nothing is missing.
      await filters.getByLabel('Action starts with').fill('identity.')
      await page.getByRole('button', { name: 'Export' }).click()
      const dialog = page.getByRole('dialog', { name: 'Export audit entries' })
      await expect(dialog.getByText(/^Filtered: Action starts with “identity\.”\./)).toBeVisible()
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toBeHidden()
    })

    test('import: the list, the New batch dialog and a batch’s step pills', async ({ app, page }) => {
      await app.visit('/admin/imports')
      await expect(page.getByRole('heading', { level: 1, name: 'Import legacy memos' })).toBeVisible()
      await page.getByTestId('imports-new').click()
      const dialog = page.getByRole('dialog', { name: 'New import batch' })
      await expect(dialog.getByText('You can change these until the import starts.')).toBeVisible()
      await expect(dialog.getByRole('combobox', { name: /Time zone of dates/ })).toContainText('(GMT')
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toBeHidden()

      // The newest batch (the demo tenant has its seeded one at least): a table on desktop, cards on phones.
      const caption = 'Import batches, newest first'
      const batches = page.getByRole('table', { name: caption }).or(page.getByRole('list', { name: caption }))
      const newest = batches.getByRole('link').first()
      const name = (await newest.textContent()) ?? ''
      await newest.click()
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Back to Import' })).toBeVisible()
      const steps = page.getByRole('navigation', { name: 'Steps of the import' })
      await expect(steps.locator('[aria-current="step"]')).toHaveCount(1)
      await app.checkA11y()
    })
  })
}

/**
 * The close of E07 (T12): every administration page at 390, 800, 1280 and 1440 px in light, dark and Arabic, with axe
 * and the CSP fixture on each visit and no sideways scroll (WCAG 1.4.10); the keyboard order through the pages with the
 * kit's parts (an admin list, the versioned editor, a Save bar, the calendar's week) in English and Arabic; and 400 %
 * zoom (1280 px at 400 % is 320 × 256 CSS px) on the same pages. Each focused control must show its outline and not sit
 * under the top bar, the version bar or the Save bar (WCAG 2.4.7, 2.4.11). Committee types are E09's.
 */
const ADMIN_PAGES = [
  '/admin',
  '/admin/users',
  '/admin/roles',
  '/admin/classifications',
  '/admin/memo-types',
  '/admin/memo-numbering',
  '/admin/distribution-lists',
  '/admin/workflows',
  '/admin/workflow/doa',
  '/admin/workflow/queues',
  '/admin/workflow/substitutions',
  '/admin/workflow/calendar',
  '/admin/workflow/tasks',
  '/admin/security',
  '/admin/email',
  '/admin/branding',
  '/admin/language',
  '/admin/audit',
  '/admin/imports',
] as const

/** The detail pages, opened from their lists by the demo's names (each list's first link otherwise varies). */
const DETAIL_PAGES = [
  { list: '/admin/users', link: 'Demo User' },
  { list: '/admin/memo-types', link: 'Credit proposal' },
  { list: '/admin/workflows', link: 'Credit facility' },
] as const

interface Look {
  name: string
  theme: string
  locale: string
}
const DARK_ARABIC: Look = { name: 'dark Arabic', theme: 'dark', locale: 'ar' }

async function expectLook(page: Page, look: Look, where: string) {
  await expect(page.locator('html')).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
  if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await sideways(page), `${where} scrolls sideways`).toBe(0)
}

/** Each combination runs as two tests, the pages from A to M and from N to Z, so the CI shards can balance them. */
const HALVES = [
  { name: 'pages A–M', has: (address: string) => (address.split('/')[2] ?? 'a') < 'n' },
  { name: 'pages N–Z', has: (address: string) => (address.split('/')[2] ?? 'a') >= 'n' },
] as const

function everyPage(width: number, look: Look) {
  for (const half of HALVES) {
    test(`${String(width)} px, ${look.name}, ${half.name}`, async ({ app, page }) => {
      test.setTimeout(240_000)
      await page.setViewportSize({ width, height: 900 })
      await lookOf(page, look.theme, look.locale)
      // Each visit runs axe and the CSP fixture once the page's reads have settled.
      for (const address of ADMIN_PAGES.filter(half.has)) {
        await app.visit(address)
        await expectLook(page, look, address)
      }
      for (const detail of DETAIL_PAGES.filter((d) => half.has(d.list))) {
        await app.visit(detail.list)
        // The names are the demo's own, in every language.
        await page.getByRole('main').getByRole('link', { name: detail.link, exact: true }).first().click()
        await expect(page.getByRole('heading', { level: 1, name: detail.link })).toBeVisible()
        await page.waitForLoadState('networkidle')
        await app.checkA11y()
        await expectLook(page, look, `${detail.list} › ${detail.link}`)
      }
    })
  }
}

// The PR stage runs three combinations (a phone in light English, a tablet in dark Arabic, a wide screen in light
// English); the full matrix, every width in every look, runs with E2E_FULL_MATRIX=1 (each combination takes about three
// minutes, too long for the PR shards).
const [LIGHT] = LOOKS
test.describe('every administration page, three combinations (T12)', () => {
  test.use({ role: 'tenantAdmin' })
  everyPage(390, LIGHT)
  everyPage(800, DARK_ARABIC)
  everyPage(1440, LIGHT)
})

test.describe('every administration page at every width in every look (T12, E2E_FULL_MATRIX=1)', () => {
  test.use({ role: 'tenantAdmin' })
  test.skip(!process.env.E2E_FULL_MATRIX, 'The full matrix runs with E2E_FULL_MATRIX=1.')
  for (const width of [390, 800, 1280, 1440]) {
    for (const look of [...LOOKS, DARK_ARABIC]) everyPage(width, look)
  }
})

/** The pages whose parts the keyboard pass covers: a list, the versioned editor, a Save bar, the calendar's week. */
const KEYBOARD_PAGES = [
  '/admin',
  '/admin/users',
  '/admin/memo-types',
  '/admin/workflow/doa',
  '/admin/workflow/calendar',
  '/admin/security',
  '/admin/language',
  '/admin/audit',
] as const

const words = {
  en: { version: 'Version', lock: 'Lock lasts (minutes)' },
  ar: { version: 'الإصدار', lock: 'مدة القفل (بالدقائق)' },
}

test.describe('the administration pages by keyboard (T12)', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1280, height: 800 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`each stop named, outlined and uncovered; the tabs one stop (${locale})`, async ({ app, page }) => {
      test.setTimeout(240_000)
      await lookOf(page, 'light', locale)
      for (const address of KEYBOARD_PAGES) {
        await app.visit(address)
        const stops = await stopsInMain(page, 80)
        expectVisibleFocus(stops, 2)
        // A tab list is one stop: the chosen tab (the arrows move along it).
        const lists = await page.getByRole('main').getByRole('tablist').count()
        expect(stops.filter((s) => s.role === 'tab').length, `${address}: one stop per tab list`).toBeLessThanOrEqual(
          lists,
        )
      }
      // The memo type editor: the version bar sticks to the bottom and never covers the focused field.
      await app.visit('/admin/memo-types')
      await page.getByRole('main').getByRole('link', { name: 'Credit proposal', exact: true }).click()
      await expect(page.getByRole('combobox', { name: words[locale].version, exact: true })).toBeVisible()
      await page.waitForLoadState('networkidle')
      expectVisibleFocus(await stopsInMain(page, 80))
      // Security with unsaved changes: the Save bar shows and never covers the focused field.
      await app.visit('/admin/security')
      const lock = page.getByLabel(words[locale].lock)
      const before = await lock.inputValue()
      await lock.fill(before === '45' ? '46' : '45')
      await expect(page.locator('[data-slot="save-bar"]')).toBeVisible()
      expectVisibleFocus(await stopsInMain(page, 80))
    })
  }
})

test.describe('the administration pages at 400 % zoom (T12)', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 320, height: 256 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`they reflow to 320 px, each control focusable in view (${locale})`, async ({ app, page }) => {
      test.setTimeout(300_000)
      await lookOf(page, 'light', locale)
      for (const address of KEYBOARD_PAGES) {
        await app.visit(address)
        expect(await sideways(page), `${address} scrolls sideways`).toBe(0)
        expectVisibleFocus(await stopsInMain(page, 80), 2)
        expect(await sideways(page), `${address} scrolls sideways once tabbed through`).toBe(0)
      }
    })
  }
})
