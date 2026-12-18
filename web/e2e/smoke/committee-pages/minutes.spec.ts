import { as, at, heldMeetingOfMcc, isPhone, WIDTHS } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { MeetingApi } from '../../meetings'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

// E09 T9: the minutes. A meeting of the Management Credit Committee that has minutes (the demo's "Monthly credit
// review", approved by circulation, on a fresh stack; another held one on an older stack), as its secretary and as a
// member.
for (const width of WIDTHS) {
  test.describe(`the minutes at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as the secretary', () => {
      test.use({ role: as.secretary })

      test('Back above the title, the steps and the parts as cards at the room size', async ({ app, page }) => {
        const meetingId = await heldMeetingOfMcc(new MeetingApi(page))
        await app.visit(`/meetings/${meetingId}/minutes`)
        const title = page.getByRole('heading', { level: 1, name: /^Minutes of / })
        await expect(title).toBeVisible()
        const back = page.getByRole('link', { name: /^Back to / })
        await expect(back).toHaveAttribute('href', `/meetings/${meetingId}`)
        const [backBox, titleBox] = [await back.boundingBox(), await title.boundingBox()]
        expect(backBox?.y ?? 0).toBeLessThan(titleBox?.y ?? 0)
        // The steps, one under another in their card beside the minutes (the Minutes board, 2026-12-17).
        const steps = page.getByRole('region', { name: 'Steps' }).getByRole('listitem')
        await expect(steps).toHaveCount(5)
        const [first, second] = [await steps.nth(0).boundingBox(), await steps.nth(1).boundingBox()]
        expect(second?.y ?? 0).toBeGreaterThan(first?.y ?? 0)
        // The actions: in the header on desktop; on phones a bar at the foot, its buttons 44 px.
        const actions = page.getByRole('toolbar', { name: 'Minutes actions' })
        if (isPhone(width)) {
          await expect(actions).toHaveAttribute('data-slot', 'decision-bar')
          for (const button of await actions.getByRole('button').all()) {
            expect((await button.boundingBox())?.height ?? 44).toBeGreaterThanOrEqual(44)
          }
        }
        await app.checkA11y()
      })
    })

    test.describe('as a member', () => {
      test.use({ role: as.member })

      test('the minutes to read, or the title and the meeting’s state with the sentence under them', async ({
        app,
        page,
      }) => {
        const meetingId = await heldMeetingOfMcc(new MeetingApi(page))
        await app.visit(`/meetings/${meetingId}/minutes`)
        await expect(page.getByRole('heading', { level: 1, name: /^Minutes( of |$)/ })).toBeVisible()
        await expect(
          page.getByRole('region', { name: 'Steps' }).or(page.getByText('These minutes are not open to you yet')),
        ).toBeVisible()
        await app.checkA11y()
      })
    })
  })
}
