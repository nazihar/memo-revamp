import { request, type Page } from '@playwright/test'
import { apiSignIn, DEMO_USERS } from '../../auth'
import { expect, test } from '../../fixtures'
import { committeeId, MeetingApi, myId, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * The live client (E07 T4): the screens look as they did, and refresh as soon as something changes.
 * - A member (Demo Head of Finance) has the meeting page open in two tabs, one of which cannot reach `/api/v1/live` (as
 *   behind a proxy that refuses it). The secretary records the member's arrival through the API: the live tab's banner
 *   says so within 3 s; the other falls back to its 15-second poll and says so within 20 s.
 * - A user's bell counts a new notice within 3 s (its poll is a minute).
 */
interface Meeting {
  id: string
  version: number
}

/** A local date-time [minutes] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhaka(minutes: number): string {
  return new Date(Date.now() + (6 * 60 + minutes) * 60_000).toISOString().slice(0, 16) + ':00'
}

/** Waits for the page's live stream to open (its answer's headers come with `hello`), with [meetingId]'s topic if given. */
function streamOpened(page: Page, meetingId?: string) {
  return page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === '/api/v1/live' &&
      r.status() === 200 &&
      (meetingId === undefined || new URL(r.url()).searchParams.get('meeting') === meetingId),
  )
}

const EXPECTED = 'You are expected. The secretary records you when you arrive.'
const PRESENT = 'You are recorded as present (in person).'

test.describe('live updates on the meeting page', () => {
  test.use({ role: 'secretary' })

  test('an arrival shows within 3 s live, and within 20 s where the stream is blocked', async ({ page, browser }) => {
    test.setTimeout(120_000)
    const api = new MeetingApi(page)
    const mcc = await committeeId(api, 'MCC')
    const created = await api.send<Meeting>(`/forums/${mcc}/meetings`, {
      kind: 'ORDINARY',
      title: `E2E live updates ${String(Date.now())}`,
      startsAt: dhaka(-20),
      endsAt: dhaka(100),
      timeZone: 'Asia/Dhaka',
      mode: 'IN_PERSON',
      location: 'Credit Committee Room, Level 9',
    })
    let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
    const decisions = draft.sections.find((s) => s.title === 'For decision')?.id
    if (!decisions) throw new Error('no section For decision')
    draft = await api.send<Draft>(
      `/meetings/${created.id}/agenda/items`,
      { kind: 'ITEM', sectionId: decisions, title: 'Working capital limit', purpose: 'DECISION', minutes: 20 },
      { version: draft.version },
    )
    draft = await api.send<Draft>(
      `/meetings/${created.id}/agenda/chair-agreement`,
      { onBehalf: true, note: 'In person' },
      { version: draft.version },
    )
    let meeting = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/schedule`, {}, { version: meeting.version })
    await api.send<Draft>(`/meetings/${created.id}/agenda/publish`, {}, { version: draft.version })
    meeting = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/start`, {}, { version: meeting.version })

    const live = await pageAs(browser, 'headFinance')
    const opened = streamOpened(live, created.id)
    await live.goto(`/meetings/${created.id}`)
    await opened
    const member = await myId(live)

    const blocked = await pageAs(browser, 'headFinance')
    await blocked.route('**/api/v1/live**', (route) => route.abort())
    await blocked.goto(`/meetings/${created.id}`)

    await expect(live.getByText(EXPECTED)).toBeVisible()
    await expect(blocked.getByText(EXPECTED)).toBeVisible()

    await api.send(`/meetings/${created.id}/attendance/arrivals`, { userIds: [member], mode: 'IN_PERSON' })

    await expect(live.getByText(PRESENT)).toBeVisible({ timeout: 3_000 })
    await expect(blocked.getByText(PRESENT)).toBeVisible({ timeout: 20_000 })
    await live.context().close()
    await blocked.context().close()
  })
})

test.describe('the bell', () => {
  test.use({ role: 'user' })

  test('counts a new notice within 3 s', async ({ app, page }) => {
    test.setTimeout(60_000)
    const opened = streamOpened(page)
    await app.visit('/')
    await opened
    const bell = page.getByRole('button', { name: /^Notifications/ })
    const before = (await bell.getAttribute('aria-label')) ?? ''

    // A sign-in from another browser leaves a "new sign-in" notice in the user's bell.
    const baseURL = test.info().project.use.baseURL ?? 'http://localhost:4173'
    const elsewhere = await request.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
      extraHTTPHeaders: { 'User-Agent': `e2e-live-updates ${String(Date.now())}` },
    })
    try {
      await apiSignIn(elsewhere, baseURL, DEMO_USERS.user)
      await expect(bell).not.toHaveAttribute('aria-label', before, { timeout: 3_000 })
    } finally {
      const state = await elsewhere.storageState()
      const csrf = state.cookies.find((c) => c.name === 'XSRF-TOKEN')?.value ?? ''
      await elsewhere.post('/api/v1/auth/logout', { headers: { 'X-XSRF-TOKEN': decodeURIComponent(csrf) } })
      await elsewhere.dispose()
    }
  })
})
