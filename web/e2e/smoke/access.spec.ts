import { confirmIfAsked, demoSecret } from '../auth'
import { expect, test } from '../fixtures'

/** Access administration (E04 test plan T10): a role given and revoked behind step-up; the role and level screens. */
test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  /**
   * A seeded member of staff nobody signs in as (`DemoOrg.STAFF`, invited, no other spec uses them). Not Demo User: when
   * an organisation asks MFA of administrators only (dev's demo organisation does), gaining a privileged role ends the
   * person's sessions (`PrivilegeChanges`), and the specs running beside this one are signed in as Demo User (E10 T5:
   * `access-and-copies` signed out mid-test against dev).
   */
  const PERSON = 'Tariq Aziz'

  test('gives a member of staff the auditor role, then revokes it', async ({ app, page }) => {
    const secret = demoSecret('MEMO_DEMO_TOTP_SECRET')
    await app.visit('/admin/users')
    await page.getByRole('searchbox', { name: 'Search by name or email' }).fill(PERSON)
    await page.getByRole('link', { name: PERSON }).click()
    await expect(page.getByRole('heading', { level: 1, name: PERSON })).toBeVisible()

    await page.getByRole('button', { name: 'Give a role' }).click()
    const dialog = page.getByRole('dialog', { name: 'Give a role' })
    // Role is a Combobox (redesign E02 T6b): open it, then choose.
    await dialog.getByRole('combobox', { name: /^Role/ }).click()
    await page.getByRole('option', { name: 'Auditor', exact: true }).click()
    await dialog.getByRole('button', { name: 'Give a role' }).click()
    const grants = page.getByRole('table', { name: 'Roles given to this person' })
    await confirmIfAsked(page, secret, grants.getByRole('row', { name: /Auditor/ }))
    await expect(grants.getByRole('row', { name: /Auditor/ })).toBeVisible()
    await app.checkA11y()

    await grants
      .getByRole('row', { name: /Auditor/ })
      .getByRole('button', { name: 'Revoke' })
      .click()
    await page.getByRole('dialog', { name: 'Revoke this role?' }).getByRole('button', { name: 'Revoke' }).click()
    await confirmIfAsked(page, secret, async () => (await grants.getByRole('row', { name: /Auditor/ }).count()) === 0)
    await expect(grants.getByRole('row', { name: /Auditor/ })).toHaveCount(0)
  })

  test('the role and classification screens are accessible', async ({ app, page }) => {
    await app.visit('/admin/roles')
    await expect(page.getByRole('table', { name: 'Roles of the organisation' })).toContainText(
      'Organisation administrator',
    )
    await app.visit('/admin/classifications')
    await expect(page.getByRole('table', { name: 'Classification levels, least sensitive first' })).toContainText(
      'Strictly Confidential',
    )
  })
})
