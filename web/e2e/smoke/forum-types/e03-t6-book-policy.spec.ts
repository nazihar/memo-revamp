import type { Page } from '@playwright/test'
import { boardDraft, boardType, publishAsReviewer, type TypeVersion, withBoardReadOnly } from '../../board-type'
import { expect, test } from '../../fixtures'
import { MeetingApi } from '../../meetings'

/**
 * Phase 5 E03 T6: the committee type's Board book section (board B6, design E03 §1.1). On a draft of the demo's Board
 * type (held read only for members by `withBoardReadOnly`, which puts back the policy it found when the journey ends),
 * the administrator chooses Print and download and other idle minutes on the Meetings tab: the section says it in words
 * and with an example, and Changes lists both lines; a number out of range is named under the field and in "Fix these
 * before saving:". Back to Read only, only the minutes line is left; the administrator submits it and the second
 * administrator, who opens it on Changes, publishes it with a step-up. The published version reads the new policy, and
 * members of the Board stay read only. At 1440 and 390 px, under axe and the CSP fixture.
 */

/** The Board book section of the Meetings tab. */
const section = (page: Page) => page.getByRole('group', { name: 'Board book' })

/** The Changes tab's row for [what], as the editor's table lists it. */
const changeLine = (page: Page, what: string) =>
  page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: what, exact: true }) })

test.describe('the committee type’s Board book section (E03 T6)', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1440, height: 900 } })

  test('chooses what members may do and the idle minutes, listed among the changes, reviewed and published', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(480_000)
    await withBoardReadOnly(browser, async () => {
      const api = new MeetingApi(page)
      const type = await boardType(api)
      const published = await api.get<TypeVersion>(
        `/admin/forum-types/${type.id}/versions/${String(type.publishedVersion)}`,
      )
      // Another number than the published one, so the minutes line is always among the changes.
      const minutes = published.book.idleMinutes === 10 ? 12 : 10
      const draft = await boardDraft(api, browser)
      const url = `/admin/committee-types/${type.id}?version=${String(draft.number)}`

      await app.visit(url)
      await page.getByRole('tab', { name: 'Meetings', exact: true }).click()
      const book = section(page)
      await expect(book).toBeVisible()
      const members = book.getByRole('group', { name: 'What members may do with their copy' })
      await members.getByRole('radio', { name: 'Print and download' }).click()
      const idle = book.getByRole('spinbutton', { name: /Close the book after/ })
      await idle.fill(String(minutes))
      await expect(book).toContainText(
        `Members may read their copy, print pages of it and download it; each print and download is recorded. The book closes after ${String(minutes)} minutes without use.`,
      )
      await expect(book).toContainText(
        `A member opens the book at 14:00 and leaves the desk at 14:05: the book closes at 14:${String(5 + minutes)}.`,
      )
      await expect(book.getByText('What these settings do, and do not do')).toBeVisible()
      await app.checkA11y()
      await page.setViewportSize({ width: 390, height: 844 })
      await expect(book).toBeVisible()
      await app.checkA11y()
      await page.setViewportSize({ width: 1440, height: 900 })

      // Out of range: named under the field and in the list, nothing sent.
      await idle.fill('61')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.getByRole('alert').filter({ hasText: 'Fix these before saving:' })).toContainText(
        'Board book, Close the book after: Between 5 and 60.',
      )
      await expect(idle).toHaveAttribute('aria-invalid', 'true')
      await idle.fill(String(minutes))
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.getByText('Saved.', { exact: true })).toBeVisible()

      await page.getByRole('tab', { name: /^Changes/ }).click()
      await expect(changeLine(page, 'Board book: what members may do with their copy')).toContainText(
        'Print and download',
      )
      await expect(changeLine(page, 'Board book: close the book after')).toContainText(
        `${String(minutes)} minutes without use`,
      )
      await app.checkA11y()

      // Back to read only: the members line goes, the minutes line stays; then submitted for review.
      await page.getByRole('tab', { name: 'Meetings', exact: true }).click()
      await members.getByRole('radio', { name: 'Read only' }).click()
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.getByText('Saved.', { exact: true })).toBeVisible()
      await page.getByRole('tab', { name: /^Changes/ }).click()
      await expect(changeLine(page, 'Board book: what members may do with their copy')).toHaveCount(0)
      await expect(changeLine(page, 'Board book: close the book after')).toBeVisible()
      await page.getByRole('button', { name: 'Submit for review' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click()
      await expect(page.getByText('Submitted for review.')).toBeVisible()

      // The second administrator opens it on Changes, reads the line, and publishes it.
      await publishAsReviewer(browser, type.id, draft.number, async (reviewer) => {
        await expect(reviewer.getByRole('tab', { name: /^Changes/ })).toHaveAttribute('aria-selected', 'true')
        await expect(changeLine(reviewer, 'Board book: close the book after')).toContainText(
          `${String(minutes)} minutes without use`,
        )
        await reviewer.getByRole('tab', { name: 'Meetings', exact: true }).click()
        await expect(section(reviewer).getByRole('radio', { name: 'Read only' })).toBeChecked()
      })
      const now = await api.get<TypeVersion>(`/admin/forum-types/${type.id}/versions/${String(draft.number)}`)
      expect(now.state).toBe('PUBLISHED')
      expect(now.book).toEqual({ members: 'READ_ONLY', idleMinutes: minutes })
    })
  })
})
