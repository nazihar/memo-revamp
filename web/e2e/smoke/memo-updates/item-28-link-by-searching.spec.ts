import { pressAction } from '../../committee-pages'
import { moreOptionsRow } from '../../draft'
import { expect, test } from '../../fixtures'
import { checkPageA11y, committeeId, dayFromNow, MeetingApi, myId } from '../../meetings'
import { newDraft, submittedMemo } from '../../memo-updates'
import { pageAs } from '../../roles'

/** Linking a memo by searching (item 28): recent memos first, then by words; the same box on a committee action. */
test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('finds a memo by its subject and links it; it is not offered again', async ({ app, page }) => {
    test.setTimeout(120_000)
    const stamp = String(Date.now())
    const earlier = `E2E earlier memo ${stamp}`
    await submittedMemo(page, earlier)
    const memoUrl = await newDraft(page, `E2E linking memo ${stamp}`)

    const row = await moreOptionsRow(page, 'Add link', /^(Linked memos|Link a memo)$/)
    const dialog = page.getByRole('dialog', { name: 'Link a memo' })
    if (!(await dialog.isVisible())) await row.getByRole('button', { name: 'Link a memo' }).click()
    // Before typing: what was opened recently.
    const recent = dialog.getByRole('list', { name: 'Opened recently' })
    await expect(recent.getByRole('listitem').filter({ hasText: earlier })).toBeVisible()
    await dialog.getByRole('searchbox', { name: 'Find the memo' }).fill(`earlier memo ${stamp}`)
    const found = dialog.getByRole('list', { name: 'Memos found' }).getByRole('listitem')
    await expect(found).toHaveCount(1)
    await expect(found).toContainText('In review')
    await expect(found).toContainText('General memo · Demo User · ')
    await app.checkA11y()
    await found.getByRole('button', { name: /^Choose / }).click()
    await expect(dialog.getByText('Memo to link')).toBeVisible()
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Link', exact: true }).click()
    await expect(dialog).toBeHidden()

    await page.goto(memoUrl)
    await expect(page.getByRole('region', { name: /^More options/ })).toContainText('notes · Linked memos')
    await page.setViewportSize({ width: 390, height: 844 })
    const again = await moreOptionsRow(page, 'Add link', /^(Linked memos|Link a memo)$/)
    if (!(await dialog.isVisible())) await again.getByRole('button', { name: 'Link a memo' }).click()
    await dialog.getByRole('searchbox', { name: 'Find the memo' }).fill(`earlier memo ${stamp}`)
    await expect(dialog.getByText('No memo you can open matches.')).toBeVisible()
    await dialog.getByRole('searchbox', { name: 'Find the memo' }).fill('General')
    await expect(dialog.getByRole('listitem').first()).toBeVisible()
    await app.checkA11y()
  })

  test('the same box links a memo to a committee action', async ({ page, browser }) => {
    test.setTimeout(120_000)
    const stamp = String(Date.now())
    const earlier = `E2E memo for an action ${stamp}`
    await submittedMemo(page, earlier)
    const title = `E2E action to link ${stamp}`
    const secretary = await pageAs(browser, 'secretary')
    const api = new MeetingApi(secretary)
    const draft = await api.send<{ id: string; version: number }>(`/forums/${await committeeId(api, 'BRC')}/actions`, {
      title,
      sourceNote: 'Chair’s instruction (end-to-end test)',
      owner: { kind: 'PERSON', userId: await myId(page) },
      dueDate: dayFromNow(30),
    })
    await api.send(`/actions/${draft.id}/issue`, undefined, { version: draft.version })
    await secretary.context().close()

    await page.goto(`/actions/${draft.id}`)
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await pressAction(page, 'Link an existing memo')
    const dialog = page.getByRole('dialog', { name: 'Link an existing memo' })
    await dialog.getByRole('searchbox', { name: 'Find the memo' }).fill(earlier)
    const found = dialog.getByRole('list', { name: 'Memos found' }).getByRole('listitem')
    await expect(found).toHaveCount(1)
    await checkPageA11y(page)
    await found.getByRole('button', { name: /^Link / }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('region', { name: 'Follow-up memos' })).toContainText(earlier)
  })
})
