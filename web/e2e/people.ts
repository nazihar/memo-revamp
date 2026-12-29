import type { Browser, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret, enterCode, latestMailText } from './auth'
import { expect } from './fixtures'

/**
 * People of a journey's own, so nothing it does shows on the pages of the demo organisation's people (the journeys share
 * one stack). Links in invitations are read ten times an hour at most from one address: make as few as the journey needs.
 */

/** Someone new, signed in on [page]. */
export interface NewPerson {
  name: string
  email: string
  page: Page
}

/** Invites [name] as the administrator signed in on [admin]; they accept by email and set up two-step sign-in. */
export async function newPerson(browser: Browser, admin: Page, name: string, email: string): Promise<NewPerson> {
  await admin.goto('/admin/users')
  await admin.getByRole('button', { name: 'Invite user' }).first().click()
  const invite = admin.getByRole('dialog', { name: 'Invite a user' })
  await invite.getByLabel('Work email').fill(email)
  await invite.getByLabel('Full name').fill(name)
  await invite.getByRole('button', { name: 'Send invitation' }).click()
  const sent = admin.getByText(`Invitation sent to ${email}.`)
  await confirmIfAsked(admin, demoSecret('MEMO_DEMO_TOTP_SECRET'), sent)
  await expect(sent.first()).toBeVisible()
  const token = /\/invitation#([A-Za-z0-9_-]{20,})/.exec(await latestMailText(admin.request, email))?.[1]
  expect(token, 'the link in the invitation').toBeTruthy()

  // Their own browser: a new context would otherwise start with the test's session.
  // And an address of their own (from the range for tests, RFC 2544), as people have: links in invitations are read ten
  // times an hour from one address, and a run on one stack invites more people than that allows (nightly, 2026-12-27).
  const part = () => String(1 + Math.floor(Math.random() * 254))
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    extraHTTPHeaders: { 'X-Forwarded-For': `198.18.${part()}.${part()}` },
  })
  const page = await context.newPage()
  await page.goto(`/invitation#${token ?? ''}`)
  // A fixed phrase: the breached-password filter also refuses about one unknown password in a thousand (ADR-0023), so
  // one made from the time fails now and then.
  await page.getByLabel('Password', { exact: true }).fill('violet harbour lantern')
  await page.getByRole('button', { name: 'Set password and continue' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Set up two-step sign-in' })).toBeVisible()
  const key = (await page.locator('code').innerText()).replace(/\s/g, '')
  await enterCode(page, key, 'Code from the app', 'Turn on two-step sign-in')
  await page.getByRole('checkbox', { name: 'I have saved my recovery codes' }).check()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible()
  return { name, email, page }
}
