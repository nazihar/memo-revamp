import type { Page } from '@playwright/test'
import type {
  MeetingResponse,
  MeetingSummaryResponse,
  MemberAgendaResponse,
  MyVoteLine,
} from '../../../src/api/generated/types.gen'
import { expect, test } from '../../fixtures'

/**
 * Feature updates, items 24 and 6: on Meetings, the coming meetings, the votes waiting and the minutes to read are
 * tables whose columns fit at every width: no cell runs over the next and none is cut off, with long names, a vote in
 * writing over several days and the reply's buttons. On Home the votes are a list, the most pressing first. The answers
 * are mocked, with long texts; the pages, the session and the content security policy are the real ones.
 */

const DAY = 86_400_000
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString()
const local = (days: number) => new Date(Date.now() + days * DAY + 6 * 3_600_000).toISOString().slice(0, 19)

const summary = (over: Partial<MeetingSummaryResponse> & { id: string }): MeetingSummaryResponse => ({
  forumId: 'f1',
  forumCode: 'BRMC',
  forumName: 'Board Risk Management Committee',
  kind: 'ORDINARY',
  label: 'BRMC 12/2026',
  startsAt: at(3),
  endsAt: at(3.1),
  localStartsAt: local(3),
  localEndsAt: local(3.1),
  timeZone: 'Asia/Dhaka',
  mode: 'HYBRID',
  location: 'Board Room, Level 14, Head Office, Dhaka',
  relation: 'MEMBER',
  status: 'SCHEDULED',
  ...over,
})

const LONG =
  'Approve the temporary increase of the working capital limit for three export customers before the year end'

const vote = summary({
  id: 'm2',
  kind: 'CIRCULATION',
  form: 'CIRCULAR_RESOLUTION',
  label: 'BRMC C3/2026',
  title: LONG,
  startsAt: at(-1),
  endsAt: at(4),
  localStartsAt: local(-1),
  localEndsAt: local(4),
  location: null,
  mode: 'ONLINE',
})

const running = summary({
  id: 'm3',
  title: 'Quarterly risk review',
  status: 'IN_PROGRESS',
  startsAt: at(-0.05),
  endsAt: at(0.1),
})

const meetings: MeetingSummaryResponse[] = [
  running,
  summary({
    id: 'm1',
    title: 'Extraordinary meeting on the revised liquidity contingency funding plan',
    joinUrl: 'https://meet.example.org/brmc',
    rsvp: { alternateAttends: false, canAnswer: true, capacity: 'MEMBER', stale: false },
  }),
  vote,
  summary({
    id: 'm4',
    title: 'Annual review of the credit risk appetite statement',
    status: 'HELD',
    startsAt: at(-6),
    endsAt: at(-5.9),
    localStartsAt: local(-6),
    localEndsAt: local(-5.9),
    minutes: { state: 'WITH_CHAIR', myAction: 'COMMENT' },
  }),
]

const full = (m: MeetingSummaryResponse): MeetingResponse => ({
  ...m,
  canManage: false,
  classificationId: 'c1',
  guests: [],
  typeVersion: 1,
  version: 1,
})

const line = (voteId: string, over: Partial<MyVoteLine>): MyVoteLine => ({
  voteId,
  meetingId: 'm2',
  itemId: `i-${voteId}`,
  forumId: 'f1',
  kind: 'CIRCULATION',
  form: 'CIRCULAR_RESOLUTION',
  openedAt: at(-1),
  deadlineAt: at(4),
  ...over,
})

const votes = [
  line('v1', { kind: 'MEETING', meetingId: 'm3', itemId: 'i5', form: 'MOTION', deadlineAt: null }),
  line('v2', {}),
  line('v3', {}),
]

const agenda = {
  meetingId: 'm3',
  status: 'IN_PROGRESS',
  sections: [
    {
      id: 's1',
      kind: 'STANDARD',
      membersOnly: false,
      title: 'For decision',
      items: [{ id: 'i5', number: '5', title: 'Credit line renewal for Meghna Agro', subItems: [] }],
    },
  ],
} as unknown as MemberAgendaResponse

async function mock(page: Page): Promise<void> {
  await page.route('**/api/v1/me/meetings*', (route) => route.fulfill({ json: meetings }))
  await page.route('**/api/v1/me/votes*', (route) => route.fulfill({ json: { items: votes, nextCursor: null } }))
  for (const m of [vote, running])
    await page.route(`**/api/v1/meetings/${m.id}`, (route) => route.fulfill({ json: full(m) }))
  await page.route('**/api/v1/meetings/m3/agenda', (route) => route.fulfill({ json: agenda }))
}

/** The cells whose text runs out of them, and the tables that scroll sideways: none is expected. */
function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = []
    const main = document.querySelector('main')
    for (const cell of main?.querySelectorAll('th, td') ?? []) {
      const box = cell.getBoundingClientRect()
      for (const inner of cell.querySelectorAll('*')) {
        const r = inner.getBoundingClientRect()
        if (r.width > 1 && (r.left < box.left - 1 || r.right > box.right + 1))
          found.push(`${inner.tagName} "${inner.textContent.slice(0, 40)}"`)
      }
    }
    for (const table of main?.querySelectorAll('table') ?? []) {
      const scroller = table.parentElement
      if (scroller && scroller.scrollWidth > scroller.clientWidth + 1)
        found.push(`table "${table.caption?.textContent ?? ''}" scrolls`)
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push('the page scrolls')
    return found
  })
}

test.describe('items 24 and 6: meetings, votes and minutes as tables that fit', () => {
  test.use({ role: 'headFinance' })

  for (const width of [1920, 1440, 1280, 1024, 768, 390]) {
    test(`every column fits at ${String(width)} px`, async ({ app, page }) => {
      await page.setViewportSize({ width, height: 900 })
      await mock(page)
      await app.visit('/me/meetings')

      const waiting = page.getByRole('region', { name: 'Votes waiting for you' })
      await expect(waiting.getByRole('link', { name: LONG, exact: true })).toBeVisible()
      await expect(waiting).toContainText('2 motions')
      await expect(waiting.getByRole('link', { name: `Vote: ${LONG}` })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Minutes to read' })).toContainText('your comments are asked')
      // The opened vote says until when, not "Scheduled".
      await expect(page.getByText(/^Voting open, closes \d+ \w+$/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Yes, online' })).toBeVisible()
      expect(await overflowing(page)).toEqual([])
    })
  }

  test('Home lists the votes, the one open in a meeting first', async ({ app, page }) => {
    await mock(page)
    await app.visit('/#home-waiting')
    const votes = page
      .getByRole('region', { name: 'Waiting for you' })
      .getByRole('listitem')
      .filter({ hasText: /^Vote/ })
    await expect(votes).toHaveCount(2)
    await expect(votes.first()).toContainText('Credit line renewal for Meghna Agro')
    await expect(votes.first()).toContainText('Open now')
    await expect(votes.last()).toContainText(/Closes in \d+ days/)
    await page.setViewportSize({ width: 390, height: 844 })
    expect(await overflowing(page)).toEqual([])
    await app.checkA11y()
  })
})
