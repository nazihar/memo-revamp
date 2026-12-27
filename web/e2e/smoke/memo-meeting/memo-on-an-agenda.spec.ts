import type { Page } from '@playwright/test'
import { memoAction, memoStatus, routeTo, uploadDocument } from '../../cycle'
import { expectNoSidewaysScroll } from '../../director'
import { moreOptionsRow } from '../../draft'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { dayFromNow, MeetingApi } from '../../meetings'
import { newDraft, pdfFile } from '../../memo-updates'
import { newPerson } from '../../people'
import { pageAs } from '../../roles'

/**
 * A memo on the agenda of a meeting without a committee (ADR-0086; the memo boards 1 and 3 to 7). A colleague it is
 * shared with takes it to a meeting; its author is asked for the person invited who cannot read it; then it is
 * discussed and what was agreed shows on it, or it is withdrawn and the organiser keeps the item without it.
 */
test.describe('a memo taken to a meeting', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1440, height: 900 } })

  test('opens to the people there once its author agrees, and shows what was agreed @local-stack', async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now())
    const subject = `E2E office move ${stamp}`
    const organiser = await newPerson(browser, page, `E2E Host ${stamp}`, `e2e.host.${stamp}@demo.example`)
    const invited = await newPerson(browser, page, `E2E Guest ${stamp}`, `e2e.guest.${stamp}@demo.example`)
    const mine = organiser.page
    const theirs = invited.page
    const author = await pageAs(browser, 'user')
    const memo = await sharedMemo(author, mine, subject)

    // From the memo: no meeting of theirs yet, so a new one, with the memo and its people filled in.
    await mine.goto(memo)
    await mine.getByRole('button', { name: 'Take to a meeting', exact: true }).click()
    const take = mine.getByRole('dialog', { name: 'Take this memo to a meeting' })
    await expect(take.getByRole('radio', { name: 'A new meeting' })).toBeChecked()
    await expect(take.getByRole('radio', { name: 'A committee' })).toHaveCount(0)
    await checked(mine)
    await take.getByRole('button', { name: 'Continue', exact: true }).click()
    const form = mine.getByRole('region', { name: 'Schedule a meeting' })
    await expect(form.getByRole('textbox', { name: /^Title/ })).toHaveValue(subject)
    await expect(form.getByRole('button', { name: `Remove ${subject}`, exact: true })).toBeVisible()
    // Its author stays away this time.
    await form.getByRole('button', { name: 'Remove Demo User', exact: true }).click()
    await form.getByRole('combobox', { name: /^People to invite/ }).fill(invited.name)
    await mine.getByRole('option', { name: invited.name }).click()
    await form.getByLabel(/^Date/).fill(dayFromNow(30))
    await form.getByLabel(/^From/).fill('11:00')
    await form.getByLabel(/^To/).fill('12:00')
    await form.getByRole('textbox', { name: /^Where/ }).fill('Room 5')
    await checked(mine)
    await form.getByRole('button', { name: 'Save as draft', exact: true }).click()
    await expect(mine.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    const meeting = new URL(mine.url()).pathname

    // Only the papers ticked go there. The memo's Word file has no PDF on a stack without a document server.
    await openItem(mine, meeting, subject)
    await withoutTheMemo(mine)
    await expect(mine.getByRole('checkbox', { name: 'quotation.pdf' })).toBeChecked()
    await mine.getByRole('button', { name: 'Send invitation', exact: true }).click()
    await expect(mine.getByRole('button', { name: 'Send invitation', exact: true })).toHaveCount(0)

    // The person invited sees that there is a memo, and nothing of it.
    await theirs.goto(meeting)
    await expect(theirs.getByText('Its papers open for you when its author agrees.')).toBeVisible()
    await expect(theirs.getByRole('heading', { name: '1 A memo', exact: true })).toBeVisible()
    expect((await theirs.request.get(`/api/v1${new URL(memo).pathname}`)).status()).toBe(404)
    await checked(theirs)

    // The organiser sees who waits, in the agenda.
    await openItem(mine, meeting, subject)
    await expect(mine.getByText(`${invited.name} can’t read this memo yet.`)).toBeVisible()
    await checked(mine)

    // The author answers on a phone, for the person named.
    await author.setViewportSize({ width: 390, height: 844 })
    await author.goto(memo)
    const asked = author.getByRole('region', { name: 'Shall they see this memo?' })
    await expect(asked).toContainText(`${organiser.name} wants to discuss it at a meeting on`)
    await expect(asked).toContainText(invited.name)
    await checked(author)
    await asked.getByRole('button', { name: 'Allow', exact: true }).click()
    await expect(author.getByText('They can read its papers at the meeting.')).toBeVisible()
    await expect(asked).toHaveCount(0)

    // Its papers are open to them on the meeting, and the memo itself stays closed.
    await theirs.goto(meeting)
    await expect(theirs.getByText(subject).first()).toBeVisible()
    await expect(theirs.getByRole('link', { name: 'Open the memo' })).toHaveCount(0)
    expect((await theirs.request.get(`/api/v1${new URL(memo).pathname}`)).status()).toBe(404)
    await checked(theirs)

    // Discussed: the organiser writes what was agreed and lets the memo's readers see it.
    await mine.goto(meeting)
    await mine.getByRole('button', { name: 'Start the meeting', exact: true }).click()
    await mine.getByRole('dialog').getByRole('button', { name: 'Start the meeting', exact: true }).click()
    await expect(mine.getByRole('link', { name: 'Open the memo', exact: true })).toBeVisible()
    const agreed = mine.getByRole('textbox', { name: 'What was agreed' })
    await agreed.fill('Move in March.')
    await agreed.blur()
    await expect(mine.getByText('Written', { exact: true })).toBeVisible()
    const show = mine.getByRole('checkbox', { name: 'Show this on the memo' })
    await show.click()
    await expect(show).toBeChecked()
    await checked(mine)
    await mine.getByRole('button', { name: 'End the meeting', exact: true }).click()
    await mine.getByRole('dialog').getByRole('button', { name: 'End the meeting', exact: true }).click()
    await mine.getByRole('button', { name: 'Share what was agreed', exact: true }).click()
    await expect(mine.getByText('You shared what was agreed.')).toBeVisible()

    // The author was not there: they read what was agreed on the memo, which is no approval.
    await author.setViewportSize({ width: 1440, height: 900 })
    await author.goto(memo)
    const card = author.getByRole('region', { name: 'Meetings', exact: true })
    await expect(card).toContainText('Move in March.')
    await expect(card).toContainText('This is not an approval. The memo is still waiting for Demo Head of Credit.')
    await expect(card.getByRole('link', { name: 'Open the meeting' })).toHaveCount(0)
    await checked(author)
    await closeAll(mine, theirs, author)
  })

  test('goes from the agenda when its author withdraws it, and the item stays @local-stack', async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now())
    const subject = `E2E withdrawn move ${stamp}`
    const title = `E2E planning ${stamp}`
    const organiser = await newPerson(browser, page, `E2E Chair ${stamp}`, `e2e.chair.${stamp}@demo.example`)
    const mine = organiser.page
    const author = await pageAs(browser, 'user')
    const memo = await sharedMemo(author, mine, subject)
    const authorId = await idOf(author)
    const day = dayFromNow(30)
    const { id } = await new MeetingApi(mine).send<{ id: string }>('/meetings', {
      title,
      startsAt: `${day}T11:00:00`,
      endsAt: `${day}T12:00:00`,
      mode: 'IN_PERSON',
      location: 'Room 5',
      people: [authorId],
      items: [{ title: 'Training dates', purpose: 'DISCUSSION' }],
      send: true,
    })

    // Straight on the agenda of a meeting they organise: the author is the only one invited.
    await mine.goto(memo)
    await mine.getByRole('button', { name: 'Take to a meeting', exact: true }).click()
    const take = mine.getByRole('dialog', { name: 'Take this memo to a meeting' })
    await expect(take.getByRole('combobox', { name: 'Meeting' })).toContainText(title)
    await checked(mine)
    await take.getByRole('button', { name: 'Add to the agenda', exact: true }).click()
    await expect(mine.getByText(`It is on the agenda of ${title}.`)).toBeVisible()
    await expect(mine.getByRole('region', { name: 'Meetings', exact: true })).toContainText(title)
    await checked(mine)

    // The changes go out; then the author withdraws the memo.
    await openItem(mine, `/meetings/${id}`, subject)
    await expect(mine.getByText('Only ticked papers go to the meeting.')).toBeVisible()
    await checked(mine)
    await withoutTheMemo(mine)
    await sendChanges(mine, 'The office move is on the agenda.')
    await author.goto(`/meetings/${id}`)
    await expect(author.getByText(subject).first()).toBeVisible()
    await memoAction(author, memo, 'Withdraw')

    await author.goto(`/meetings/${id}`)
    await expect(author.getByText(/Its papers can no longer be opened from here\./)).toBeVisible()
    await checked(author)
    await mine.goto(`/meetings/${id}`)
    await expect(mine.getByText(/^The author withdrew this memo on/)).toBeVisible()
    await checked(mine)
    await mine.setViewportSize({ width: 390, height: 844 })
    await checked(mine)
    await mine.setViewportSize({ width: 1440, height: 900 })
    await mine.getByRole('button', { name: 'Keep as a plain item', exact: true }).click()
    await expect(mine.getByText('It is a plain item now.')).toBeVisible()
    await expect(mine).toHaveURL(`/meetings/${id}/agenda`)
    await expect(mine.getByRole('button', { name: subject, exact: true })).toBeVisible()
    await closeAll(mine, author)
  })
})

/** A memo in review of [author]'s, which the person signed in on [reader] may read; its address. */
async function sharedMemo(author: Page, reader: Page, subject: string): Promise<string> {
  const memo = await newDraft(author, subject)
  await uploadDocument(author, subject)
  await routeTo(author, 'Head of Cr', /Demo Head of Credit/)
  const attachments = await moreOptionsRow(author, 'Add file', 'Attachments')
  await attachments.getByLabel('Add attachments').setInputFiles(pdfFile('quotation.pdf'))
  await expect(attachments.getByRole('button', { name: 'Preview quotation.pdf' })).toBeVisible()
  await memoAction(author, memo, 'Submit')
  await expect(memoStatus(author, 'In review')).toBeVisible()
  const path = new URL(memo).pathname
  await new MeetingApi(author).send(`${path}/shares`, { userId: await idOf(reader), reason: 'To plan the move' })
  return memo
}

/** The agenda of the meeting at [path], with the item [title] open beside it. */
async function openItem(page: Page, path: string, title: string): Promise<void> {
  await page.goto(`${path}/agenda`)
  await page.getByRole('button', { name: title, exact: true }).click()
  await expect(page.getByText('Only ticked papers go to the meeting.')).toBeVisible()
}

/** Takes the memo's own document off the item: the box changes once it is saved. */
async function withoutTheMemo(page: Page): Promise<void> {
  const box = page.getByRole('checkbox', { name: 'The memo' })
  await box.click()
  await expect(box).not.toBeChecked()
}

/** Sends the agenda's changes with [note]. */
async function sendChanges(page: Page, note: string): Promise<void> {
  await page.getByRole('button', { name: 'Send the changes', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: /^Note to the people invited/ }).fill(note)
  await dialog.getByRole('button', { name: 'Send the changes', exact: true }).click()
  await expect(dialog).toHaveCount(0)
}

async function idOf(page: Page): Promise<string> {
  const session = await new MeetingApi(page).get<{ user?: { id: string } }>('/auth/session')
  expect(session.user?.id).toBeTruthy()
  return session.user?.id ?? ''
}

async function closeAll(...pages: Page[]): Promise<void> {
  for (const page of pages) await page.context().close()
}

/** axe, and nothing wider than the window. */
async function checked(page: Page): Promise<void> {
  await assertNoA11yViolations(page)
  await expectNoSidewaysScroll(page, new URL(page.url()).pathname)
}
