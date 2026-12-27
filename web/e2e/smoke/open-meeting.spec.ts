import type { Locator, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { chooseOption } from '../choose'
import { expectNoSidewaysScroll } from '../director'
import { assertNoA11yViolations, expect, test } from '../fixtures'
import { dayFromNow } from '../meetings'
import { newPerson } from '../people'
import { pageAs } from '../roles'

/**
 * A meeting without a committee (ADR-0085; the memo-meeting boards 1 to 7), by people of its own: its organiser
 * schedules it with an agenda and sends the invitation, someone invited answers on a phone, someone not invited finds
 * nothing, the organiser starts it, writes what was agreed, ends it and shares it. Then the organiser's account is closed
 * and the administrator, who sees only the date and the people, passes the meeting on.
 */
test.describe('a meeting without a committee', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1440, height: 900 } })

  test('is scheduled, answered, held, shared and passed on by the people it is for @local-stack', async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now())
    const title = `E2E branch planning ${stamp}`
    const organiser = await newPerson(browser, page, `E2E Organiser ${stamp}`, `e2e.organiser.${stamp}@demo.example`)
    const invited = await newPerson(browser, page, `E2E Invited ${stamp}`, `e2e.invited.${stamp}@demo.example`)
    const mine = organiser.page
    const theirs = invited.page

    // Schedule: from the list, without a committee, with the first items.
    await mine.goto('/me/meetings')
    await mine.getByRole('link', { name: 'Schedule a meeting', exact: true }).click()
    const form = mine.getByRole('region', { name: 'Schedule a meeting' })
    await expect(form.getByRole('combobox', { name: 'Committee', exact: true })).toHaveText(/No committee/)
    await form.getByRole('textbox', { name: /^Title/ }).fill(title)
    await form.getByRole('combobox', { name: /^People to invite/ }).fill(invited.name)
    await mine.getByRole('option', { name: invited.name }).click()
    await form.getByLabel(/^Date/).fill(dayFromNow(30))
    await form.getByLabel(/^From/).fill('11:00')
    await form.getByLabel(/^To/).fill('12:00')
    await form.getByRole('textbox', { name: /^Where/ }).fill('Room 5')
    await form.getByRole('button', { name: 'Add an item', exact: true }).click()
    const item = form.getByRole('textbox', { name: 'Title of the item' })
    await item.fill('Moving the branches')
    await item.press('Enter')
    await item.fill('Training dates')
    await checked(mine)
    await form.getByRole('button', { name: 'Send invitation', exact: true }).click()
    await expect(mine.getByRole('heading', { level: 1, name: title })).toBeVisible()
    const address = new URL(mine.url()).pathname
    await expect(mine.getByRole('button', { name: 'Start the meeting', exact: true })).toBeVisible()
    await expect(people(mine)).toContainText('Has not replied')

    // Nobody else finds it: not a colleague, and not the administrator.
    const outsider = await pageAs(browser, 'user')
    for (const other of [outsider, page]) {
      expect((await other.request.get(`/api/v1${address}`)).status()).toBe(404)
      await other.goto(address)
      await expect(other.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(other.getByText(title)).toHaveCount(0)
    }
    await outsider.context().close()

    // Someone invited answers on a phone, from the list.
    await theirs.setViewportSize({ width: 390, height: 844 })
    await theirs.goto('/me/meetings')
    await theirs.getByRole('link', { name: title, exact: true }).click()
    const asked = theirs.getByRole('group', { name: 'Will you attend?' })
    await expect(asked).toBeVisible()
    await expect(theirs.getByText('Moving the branches')).toBeVisible()
    await checked(theirs)
    await asked.getByRole('button', { name: 'Attend', exact: true }).click()
    await expect(theirs.getByText('You are attending', { exact: true })).toBeVisible()

    // The agenda is edited without a committee's steps; the change goes out with the next sending.
    await mine.getByRole('link', { name: 'Edit the agenda', exact: true }).click()
    await expect(mine.getByRole('button', { name: 'Moving the branches', exact: true })).toBeVisible()
    await expect(mine.getByText(/chair/i)).toHaveCount(0)
    await checked(mine)
    await mine.goto(address)
    await expect(people(mine)).toContainText('Attending')

    // The meeting: what was agreed saves by itself, and only the organiser sees it.
    await mine.getByRole('button', { name: 'Start the meeting', exact: true }).click()
    await mine.getByRole('dialog').getByRole('button', { name: 'Start the meeting', exact: true }).click()
    const agreed = mine.getByRole('textbox', { name: 'What was agreed' })
    await agreed.fill('Khulna moves first.')
    await agreed.blur()
    await expect(mine.getByText('Written', { exact: true })).toBeVisible()
    await checked(mine)
    await theirs.goto(address)
    await expect(theirs.getByText('The meeting is in progress')).toBeVisible()
    await expect(theirs.getByText('Khulna moves first.')).toHaveCount(0)
    // On a phone one item fills the page, with Previous and Next at its foot.
    await mine.setViewportSize({ width: 390, height: 844 })
    await expect(mine.getByText(/^Item 1 of 2/)).toBeVisible()
    await mine.getByRole('button', { name: 'Next item', exact: true }).click()
    await expect(mine.getByRole('heading', { level: 2, name: '2. Training dates' })).toBeVisible()
    await checked(mine)
    await mine.setViewportSize({ width: 1440, height: 900 })
    await mine.getByRole('button', { name: 'End the meeting', exact: true }).click()
    await mine.getByRole('dialog').getByRole('button', { name: 'End the meeting', exact: true }).click()

    // Shared from the foot of a phone, the people invited read it.
    await mine.setViewportSize({ width: 390, height: 844 })
    await expect(mine.getByRole('button', { name: 'Edit', exact: true })).toBeVisible()
    await checked(mine)
    await mine.getByRole('button', { name: 'Share what was agreed', exact: true }).click()
    await expect(mine.getByText('You shared what was agreed.')).toBeVisible()
    await mine.setViewportSize({ width: 1440, height: 900 })
    await checked(mine)
    await theirs.goto(address)
    await expect(theirs.getByText('Khulna moves first.')).toBeVisible()
    await checked(theirs)

    // The organiser leaves: the administrator passes the meeting on, seeing the date and the people only.
    await page.goto('/admin/users')
    await page.getByRole('searchbox', { name: 'Search users' }).fill(organiser.email)
    await page.getByRole('link', { name: organiser.name, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: organiser.name })).toBeVisible()
    await expect(page.getByRole('region', { name: /^Meetings without an organiser/ })).toHaveCount(0)
    await deactivate(page, organiser)
    const left = page.getByRole('region', { name: 'Meetings without an organiser (1)' })
    await expect(left).toContainText(invited.name)
    await expect(page.getByText(title)).toHaveCount(0)
    await left.getByRole('button', { name: /^Pass it on: the meeting on / }).click()
    const passing = page.getByRole('dialog', { name: 'Pass the meeting on' })
    await chooseOption(passing.getByRole('combobox', { name: /^New organiser/ }), invited.name)
    await assertNoA11yViolations(page)
    await passing.getByRole('button', { name: 'Pass it on', exact: true }).click()
    await expect(left).toHaveCount(0)
    await theirs.goto(address)
    await expect(theirs.getByText('Organised by you')).toBeVisible()
    await organiser.page.context().close()
    await invited.page.context().close()
  })
})

const people = (page: Page): Locator => page.getByRole('region', { name: 'People (2)' })

/** axe, and nothing wider than the window. */
async function checked(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await assertNoA11yViolations(page)
  await expectNoSidewaysScroll(page, new URL(page.url()).pathname)
}

/** Closes [person]'s account from the list of users, then opens their page again. */
async function deactivate(page: Page, person: { name: string; email: string }): Promise<void> {
  const url = page.url()
  await page.goto('/admin/users')
  await page.getByRole('searchbox', { name: 'Search users' }).fill(person.email)
  await expect(page.getByText('1 shown', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: `Actions for ${person.name}` }).click()
  await page.getByRole('menuitem', { name: 'Deactivate' }).click()
  await page
    .getByRole('dialog', { name: `Deactivate ${person.name}?` })
    .getByRole('button', { name: 'Deactivate' })
    .click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), page.getByText('Done.'))
  await expect(page.getByText('Done.')).toBeVisible()
  await page.goto(url)
}
