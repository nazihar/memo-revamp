import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret, latestMailText } from '../../auth'
import { chooseOption } from '../../choose'
import { expect, test } from '../../fixtures'

/**
 * The Administration group of the feature updates (docs/plan/feature-updates/administration, test plan), at desktop and
 * phone widths. One file per task.
 */

// T7 (item 23): a new person set up in one place, and their name and address corrected.
const secret = () => demoSecret('MEMO_DEMO_TOTP_SECRET')

const TOKENS = {
  invitation: /\/invitation#([A-Za-z0-9_-]{20,})/,
  'confirm-email': /\/confirm-email#([A-Za-z0-9_-]{20,})/,
}

/** The address of the link in the newest mail to [to], once one about [path] has come. */
async function linkTo(page: Page, to: string, path: keyof typeof TOKENS): Promise<string> {
  let token: string | undefined
  await expect
    .poll(
      async () => {
        token = TOKENS[path].exec(await latestMailText(page.request, to))?.[1]
        return token
      },
      { message: `the ${path} mail`, timeout: 60_000 },
    )
    .toBeTruthy()
  return `/${path}#${token ?? ''}`
}

async function changeAccount(page: Page, name: string, change: { name?: string; email?: string }) {
  await page.getByRole('button', { name: 'Edit name and email' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit name and email' })
  await expect(dialog.getByLabel('Full name')).toHaveValue(name)
  if (change.name) await dialog.getByLabel('Full name').fill(change.name)
  if (change.email) await dialog.getByLabel('Work email').fill(change.email)
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await confirmIfAsked(page, secret(), async () => (await dialog.count()) === 0)
  await expect(dialog).toHaveCount(0)
}

test.describe('setting up a person', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1440, height: 900 } })

  test('invited with a role and a clearance, sent again, renamed, and moved to an address they confirm', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(120_000)
    const stamp = String(Date.now())
    const first = `e2e.${stamp}@demo.example`
    const second = `e2e.${stamp}.new@demo.example`
    const name = `E2E Persn ${stamp}`
    const corrected = `E2E Person ${stamp}`

    await app.visit('/admin/users')
    await page.getByRole('button', { name: 'Invite user' }).first().click()
    const invite = page.getByRole('dialog', { name: 'Invite a user' })
    await invite.getByLabel('Work email').fill(first)
    await invite.getByLabel('Full name').fill(name)
    await chooseOption(invite.getByRole('combobox', { name: 'Role', exact: true }), 'Auditor')
    await chooseOption(invite.getByRole('combobox', { name: 'Clearance', exact: true }), 'Confidential')
    await app.checkA11y()
    await invite.getByRole('button', { name: 'Send invitation' }).click()
    await confirmIfAsked(page, secret(), page.getByText(`Invitation sent to ${first}.`))
    await expect(invite).toHaveCount(0)

    // Their page has what the invitation gave them.
    await page.getByRole('searchbox', { name: 'Search users' }).fill(first)
    await page.getByRole('link', { name, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    const personUrl = page.url()
    await expect(page.getByRole('table', { name: 'Roles given to this person' })).toContainText('Auditor')
    await expect(
      page
        .getByRole('main')
        .getByText(/^Confidential/)
        .first(),
    ).toBeVisible()

    // Sent again, with a new link. (That the earlier link stops working is `UserCorrectionsIT`'s: links are read ten times
    // an hour at most.)
    const oldLink = await linkTo(page, first, 'invitation')
    await page.getByRole('button', { name: 'Send invitation again' }).click()
    const again = page.getByRole('dialog', { name: `Send ${name} the invitation again?` })
    await again.getByRole('button', { name: 'Send invitation again' }).click()
    await confirmIfAsked(page, secret(), async () => (await again.count()) === 0)
    await expect.poll(() => linkTo(page, first, 'invitation'), { timeout: 60_000 }).not.toBe(oldLink)
    const newLink = await linkTo(page, first, 'invitation')

    // Their own browser: a new context would otherwise start with the administrator's session.
    const theirs = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const person = await theirs.newPage()
    await person.goto(newLink)
    // A fixed phrase: the breached-password filter also refuses about one unknown password in a thousand (ADR-0023), so
    // one made from the time fails now and then.
    await person.getByLabel('Password', { exact: true }).fill('A long enough phrase')
    await person.getByRole('button', { name: 'Set password and continue' }).click()
    await expect(person).not.toHaveURL(/invitation/)

    // An active account: the name changes at once, the address once they open the link.
    await page.goto(personUrl)
    await expect(page.getByText('Active', { exact: true }).first()).toBeVisible()
    await changeAccount(page, name, { name: corrected, email: second })
    await expect(page.getByRole('heading', { level: 1, name: corrected })).toBeVisible()
    await expect(page.getByText(`Waiting for ${second} to be confirmed`)).toBeVisible()
    await app.checkA11y()

    const confirmLink = await linkTo(page, second, 'confirm-email')
    await person.goto(confirmLink)
    await expect(person.getByRole('heading', { name: 'Confirm your new email address' })).toBeVisible()
    await person.getByRole('button', { name: 'Yes, use this address' }).click()
    await expect(person.getByRole('heading', { name: 'Your new address is confirmed' })).toBeVisible()
    await theirs.close()

    await page.reload()
    await expect(page.getByRole('main').getByText(second).first()).toBeVisible()
    await expect(page.getByText(/^Waiting for .* to be confirmed$/)).toHaveCount(0)
  })
})

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test.describe(`the role page at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('a role copied from a built-in one, changed and removed', async ({ app, page }) => {
      // Three changes may each ask for a code, and a code is taken once per 30 seconds.
      test.setTimeout(120_000)
      const name = `E2E role ${String(width)} ${String(Date.now())}`
      const menu = async (role: string, item: string) => {
        await page.getByRole('button', { name: `Actions for ${role}` }).click()
        await page
          .getByRole('menuitem', { name: item, exact: true })
          .or(page.getByRole('dialog').getByRole('button', { name: item, exact: true }))
          .click()
      }
      const roles = page.getByRole('heading', { level: 1, name: 'Roles' })
      await app.visit('/admin/roles')
      await menu('Auditor', 'View permissions')
      await expect(page.getByText('Built-in roles cannot change. Copy it to make your own.')).toBeVisible()
      await page.getByRole('link', { name: 'Copy to a new role' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'New role' })).toBeVisible()
      await expect(page.getByRole('checkbox', { name: 'Read the audit history' })).toBeChecked()
      await page.getByLabel('Name', { exact: true }).fill(name)
      await app.checkA11y()
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await confirmIfAsked(page, secret(), roles)

      await menu(name, 'Edit')
      await expect(page.getByRole('heading', { level: 1, name: `Edit ${name}` })).toBeVisible()
      await page.getByRole('checkbox', { name: 'Read the audit history' }).uncheck()
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await confirmIfAsked(page, secret(), roles)

      await menu(name, 'Remove')
      const ask = page.getByRole('dialog', { name: 'Remove this role?' })
      await ask.getByRole('button', { name: 'Remove', exact: true }).click()
      await confirmIfAsked(page, secret(), async () => (await page.getByText(name).count()) === 0)
      await expect(page.getByText(name)).toHaveCount(0)
    })
  })
}
