import type { Page } from '@playwright/test'
import { openFromMyActions, said } from '../actions'
import { chooseOption } from '../choose'
import { expectNoSidewaysScroll } from '../director'
import { expect, test } from '../fixtures'
import { checkPageA11y, dayFromNow, MeetingApi, myId } from '../meetings'
import { newPerson } from '../people'
import { pickInDirectory } from '../picker'
import { pageAs } from '../roles'

/**
 * The end of a meeting without a committee (ADR-0087 and ADR-0088; the memo-meeting board 8), by a person of its own,
 * someone they invite and the committees' secretary. One meeting becomes a committee's before its invitation goes out. Another is held: its
 * organiser gives an action and hands the meeting over, the new organiser closes the action, and then it continues in a
 * committee meeting for which the secretary sets the date.
 */
const COMMITTEE = 'Asset-Liability Committee'

interface Meeting {
  id: string
  version: number
}

/** A meeting of [page]'s with [guest] invited and two items, a draft. */
async function drafted(page: Page, title: string, guest: string): Promise<Meeting> {
  const date = dayFromNow(45)
  return new MeetingApi(page).send<Meeting>('/meetings', {
    title,
    startsAt: `${date}T10:00:00`,
    endsAt: `${date}T11:00:00`,
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Room 5',
    people: [guest],
    items: [{ title: 'Sales in December' }, { title: 'Office move' }],
  })
}

/** Opens [action] from ⋯ on the meeting's page and chooses the committee. */
async function choose(page: Page, action: string) {
  await page.getByRole('button', { name: /^More actions for/ }).click()
  await page
    .getByRole('menuitem', { name: action, exact: true })
    .or(page.getByRole('dialog', { name: /^More actions for/ }).getByRole('button', { name: action, exact: true }))
    .click()
  const dialog = page.getByRole('dialog', { name: action })
  await chooseOption(dialog.getByRole('combobox', { name: /^Committee/ }), `${COMMITTEE} (ALCO)`)
  return dialog
}

async function checked(page: Page): Promise<void> {
  await checkPageA11y(page)
  await expectNoSidewaysScroll(page, new URL(page.url()).pathname)
}

test.describe('making a meeting formal', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1440, height: 900 } })

  test('before the invitation it becomes a committee’s, after it a committee carries it on', async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now())
    const organiser = await newPerson(browser, page, `E2E Asker ${stamp}`, `e2e.asker.${stamp}@demo.example`)
    // One new person only: links in invitations are read ten times an hour at most (`people.ts`).
    const invited = { name: 'Demo Board Member', page: await pageAs(browser, 'boardMember') }
    const mine = organiser.page
    const theirs = invited.page
    const guest = await myId(theirs)
    const secretary = await pageAs(browser, 'secretary')

    // Before the invitation: asked, declined with a reason, asked again and accepted.
    const early = `E2E becomes formal ${stamp}`
    const first = await drafted(mine, early, guest)
    await mine.goto(`/meetings/${first.id}`)
    let dialog = await choose(mine, 'Make it a committee meeting')
    await expect(dialog.getByRole('note')).toContainText('The secretary runs the meeting.')
    await dialog.getByRole('textbox', { name: 'A word to the secretary' }).fill('We need a decision on this.')
    await checkPageA11y(mine)
    await dialog.getByRole('button', { name: 'Ask the secretary', exact: true }).click()
    await expect(mine.getByRole('region', { name: `${COMMITTEE} is asked to hold this meeting` })).toBeVisible()
    await checked(mine)

    await secretary.goto('/me/meetings')
    const card = secretary.getByRole('region', { name: `A meeting for ${COMMITTEE}` }).filter({ hasText: early })
    await expect(card).toContainText('We need a decision on this.')
    await expect(card).toContainText('2 items')
    await expect(card).toContainText(invited.name)
    await checked(secretary)
    await card.getByRole('button', { name: 'Decline', exact: true }).click()
    const declining = secretary.getByRole('dialog', { name: 'Decline this meeting?' })
    await declining.getByRole('textbox', { name: /^Reason/ }).fill('Add the figures first.')
    await declining.getByRole('button', { name: 'Decline', exact: true }).click()
    await expect(card).toHaveCount(0)

    await mine.reload()
    await expect(mine.getByRole('region', { name: `${COMMITTEE} declined to hold this meeting` })).toContainText(
      'Add the figures first.',
    )
    dialog = await choose(mine, 'Make it a committee meeting')
    await dialog.getByRole('button', { name: 'Ask the secretary', exact: true }).click()
    await expect(mine.getByRole('region', { name: `${COMMITTEE} is asked to hold this meeting` })).toBeVisible()
    await secretary.reload()
    await card.getByRole('button', { name: 'Accept', exact: true }).click()
    await secretary.waitForURL(`**/meetings/${first.id}`)
    await expect(secretary.getByText(COMMITTEE).first()).toBeVisible()
    await checked(secretary)

    // Held without a committee: an action given in it goes with the meeting to its new organiser, who closes it.
    const later = `E2E carried on ${stamp}`
    const action = `E2E book the movers ${stamp}`
    const second = await drafted(mine, later, guest)
    await mine.goto(`/meetings/${second.id}`)
    await mine.getByRole('button', { name: 'Send invitation', exact: true }).click()
    await mine.getByRole('button', { name: 'Start the meeting', exact: true }).click()
    await mine.getByRole('dialog').getByRole('button', { name: 'Start the meeting', exact: true }).click()
    await mine.getByRole('button', { name: 'Add an action', exact: true }).click()
    const giving = mine.getByRole('dialog', { name: 'New action' })
    await giving.getByRole('textbox', { name: 'What is to be done' }).fill(action)
    await pickInDirectory(giving.getByRole('combobox', { name: 'Owner' }), 'Head of Fin', /Demo Head of Finance/)
    await giving.getByRole('button', { name: 'In two weeks' }).click()
    await giving.getByRole('button', { name: 'Send to the owner', exact: true }).click()
    await expect(mine.getByRole('link', { name: action })).toBeVisible()
    await mine.getByRole('button', { name: 'End the meeting', exact: true }).click()
    await mine.getByRole('dialog').getByRole('button', { name: 'End the meeting', exact: true }).click()
    await mine.getByRole('button', { name: /^More actions for/ }).click()
    await mine.getByRole('menuitem', { name: 'Hand the meeting over', exact: true }).click()
    const handing = mine.getByRole('dialog', { name: 'Hand the meeting over' })
    await chooseOption(handing.getByRole('combobox', { name: /^New organiser/ }), invited.name)
    await handing.getByRole('button', { name: 'Hand over', exact: true }).click()
    await expect(mine.getByText(`Organised by ${invited.name}`)).toBeVisible()

    const owner = await pageAs(browser, 'headFinance')
    await openFromMyActions(owner, action)
    await owner.getByRole('button', { name: 'Mark as done', exact: true }).click()
    const done = owner.getByRole('dialog', { name: 'Mark as done' })
    await done.getByRole('textbox', { name: /What was done/ }).fill('Booked for Saturday.')
    await done.getByRole('button', { name: 'Mark as done', exact: true }).click()
    await expect(said(owner, /^Sent to .+ to verify\. You will be told when it is closed\.$/)).toBeVisible()
    await owner.context().close()
    await openFromMyActions(theirs, action)
    await theirs.getByRole('button', { name: 'Close the action', exact: true }).click()
    await expect(theirs.locator('[data-rag]').first()).toHaveText('Closed')

    // It continues in a committee meeting, asked for on a phone without one of its items.
    await theirs.setViewportSize({ width: 390, height: 844 })
    await theirs.goto(`/meetings/${second.id}`)
    dialog = await choose(theirs, 'Continue in a committee meeting')
    await dialog.getByRole('checkbox', { name: 'Office move' }).click()
    await expect(dialog.getByText('The secretary sets the date.')).toBeVisible()
    await checkPageA11y(theirs)
    await dialog.getByRole('button', { name: 'Ask the secretary', exact: true }).click()
    await expect(theirs.getByRole('region', { name: `${COMMITTEE} is asked to hold this meeting` })).toBeVisible()
    await checked(theirs)

    await secretary.goto('/me/meetings')
    const next = secretary.getByRole('region', { name: `A meeting for ${COMMITTEE}` }).filter({ hasText: later })
    await expect(next).toContainText('1 item')
    await next.getByRole('button', { name: 'Accept', exact: true }).click()
    const dating = secretary.getByRole('dialog', { name: 'Set the date' })
    await dating.getByLabel(/^Date/).fill(dayFromNow(60))
    await dating.getByLabel(/^From/).fill('10:00')
    await dating.getByLabel(/^To/).fill('11:00')
    await checkPageA11y(secretary)
    await dating.getByRole('button', { name: 'Accept', exact: true }).click()
    await expect(secretary).toHaveURL(/\/meetings\/[0-9a-f-]{36}/)
    expect(secretary.url()).not.toContain(second.id)
    const carried = new URL(secretary.url()).pathname
    await secretary.goto(`${carried}/agenda`)
    await expect(secretary.getByRole('button', { name: 'Sales in December', exact: true })).toBeVisible()
    await expect(secretary.getByRole('button', { name: 'Office move', exact: true })).toHaveCount(0)
    // The first meeting stays private: the committee's secretary was not invited to it.
    expect((await secretary.request.get(`/api/v1/meetings/${second.id}`)).status()).toBe(404)

    for (const p of [mine, theirs, secretary]) await p.context().close()
  })
})
