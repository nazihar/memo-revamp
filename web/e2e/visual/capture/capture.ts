import { writeFileSync } from 'node:fs'
import { expect, test, type Page, type Response } from '@playwright/test'
import { bigPdf } from '../../committee-pages'
import { committeeId, MeetingApi, type Draft } from '../../meetings'
import { boardType } from '../../board-type'
import { pageAs } from '../../roles'

/**
 * The Phase 5 visual capture (E10 T4, C14), run by hand (`playwright.config.ts` beside it) against the local stack with
 * its demo seed and the document server. It makes the states the visual suite could not reach and records what the API
 * answers each person on those pages, by path and query, into `../phase5.json`:
 * - a Management Credit Committee meeting in progress (`E2E visual {stamp}`): published with its book and the readers'
 *   copies (its paper late, agreed by the chair), started, the three members in the room, its item in progress and an open-ballot vote open on it. Demo
 *   Director (its chair) has a note on page 2 of his copy;
 * - Demo Director: the meeting page (the item in progress, his vote card) and his copy in the viewer (`?copy=mine`, the
 *   book following the meeting); the seeded held MCC minutes waiting for his signature (`DemoSigningSeeder`);
 * - a member (Demo Head of Finance): the meeting page (his book's card) and his copy;
 * - the secretary: the meeting page and its Decisions tab (the vote panel);
 * - the administrator: the Board committee type's published version (its Board book section).
 * The copies' PDF bytes are not kept: the specs serve a generated PDF of the copy's page count in ranges.
 */
test.describe.configure({ mode: 'serial' })

const ITEM = 'Liquidity plan'
const MOTION = 'That the committee approves the liquidity plan for 2027.'
const NOTE = 'Ask treasury about the stress case'

interface LateRequests {
  version: number
  requests: { itemId: string; paperId?: string | null }[]
}

type Answers = Record<string, unknown>

interface Captured {
  at: string
  meetingId: string
  itemId: string
  voteId: string
  copyId: string
  copyPages: number
  signMeetingId: string
  typeId: string
  typeVersion: number
  answers: Record<string, Answers>
}

const out: Captured = {
  at: '',
  meetingId: '',
  itemId: '',
  voteId: '',
  copyId: '',
  copyPages: 0,
  signMeetingId: '',
  typeId: '',
  typeVersion: 0,
  answers: {},
}

/** A local date-time [minutes] from now in Asia/Dhaka (UTC+06:00 all year). */
function dhaka(minutes: number): string {
  return new Date(Date.now() + (6 * 60 + minutes) * 60_000).toISOString().slice(0, 16) + ':00'
}

/** Records the JSON answers to [page]'s GETs while [visit] runs and a moment after, into [role]'s answers. */
async function record(page: Page, role: string, visit: () => Promise<void>): Promise<void> {
  const answers = (out.answers[role] ??= {})
  const pending: Promise<void>[] = []
  const seen = (response: Response) => {
    const request = response.request()
    const url = new URL(response.url())
    if (request.method() !== 'GET' || !url.pathname.startsWith('/api/v1/')) return
    if (url.pathname === '/api/v1/live' || url.pathname.endsWith('/content')) return
    if (response.status() !== 200 || !(response.headers()['content-type'] ?? '').includes('json')) return
    pending.push(
      response
        .json()
        .then((json: unknown) => {
          answers[url.pathname.replace(/^\/api\/v1/, '') + url.search] = json
        })
        .catch(() => undefined),
    )
  }
  page.on('response', seen)
  await visit()
  await page.waitForTimeout(3_000)
  page.off('response', seen)
  await Promise.all(pending)
}

test('set up the meeting in progress with its vote open', async ({ browser }) => {
  const secretary = await pageAs(browser, 'secretary')
  try {
    await secretary.goto('/')
    const api = new MeetingApi(secretary)
    const mcc = await committeeId(api, 'MCC')
    const created = await api.send<{ id: string; version: number }>(`/forums/${mcc}/meetings`, {
      kind: 'ORDINARY',
      title: `E2E visual ${String(Date.now())}`,
      startsAt: dhaka(-10),
      endsAt: dhaka(170),
      timeZone: 'Asia/Dhaka',
      mode: 'IN_PERSON',
      location: 'Credit Committee Room, Level 9',
    })
    out.meetingId = created.id
    let draft = await api.send<Draft & { version: number }>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
    const section = draft.sections.find((s) => s.title === 'For decision')
    if (!section) throw new Error('no section For decision')
    draft = await api.send(
      `/meetings/${created.id}/agenda/items`,
      { kind: 'ITEM', sectionId: section.id, title: ITEM, purpose: 'DECISION', minutes: 30 },
      { version: draft.version },
    )
    const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === ITEM)
    if (!item) throw new Error('no item')
    out.itemId = item.id
    const paper = await api.upload(created.id, 'liquidity-plan.pdf', bigPdf(12, 2_000))
    draft = await api.send(
      `/meetings/${created.id}/agenda/items/${item.id}/papers`,
      { fileId: paper },
      { version: draft.version },
    )
    // The meeting began ten minutes ago, so its paper is late: its chair (Demo Director) agrees to it, and it is in the book.
    const chair = await pageAs(browser, 'director')
    try {
      const chairApi = new MeetingApi(chair)
      const late = await chairApi.get<LateRequests>(`/meetings/${created.id}/agenda/late-requests`)
      let version = late.version
      for (const request of late.requests) {
        const answered = await chairApi.send<LateRequests>(
          `/meetings/${created.id}/agenda/late-requests/decisions`,
          { agree: true, itemId: request.itemId, paperId: request.paperId ?? null },
          { version },
        )
        version = answered.version
      }
    } finally {
      await chair.context().close()
    }
    draft = await api.get(`/meetings/${created.id}/agenda/draft`)
    draft = await api.send(
      `/meetings/${created.id}/agenda/chair-agreement`,
      { onBehalf: true, note: 'In person' },
      { version: draft.version },
    )
    let meeting = await api.get<{ version: number }>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/schedule`, {}, { version: meeting.version })
    draft = await api.get(`/meetings/${created.id}/agenda/draft`)
    await api.send(`/meetings/${created.id}/agenda/publish`, {}, { version: draft.version })

    // The book compiled and every reader's copy made.
    await expect
      .poll(async () => (await api.get<{ copiesState?: string }>(`/meetings/${created.id}/book`)).copiesState, {
        timeout: 300_000,
        intervals: [3_000],
      })
      .toBe('READY')

    meeting = await api.get<{ version: number }>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/start`, {}, { version: meeting.version })
    const members = await api.get<{ person?: { id: string; name: string } | null; role: string }[]>(
      `/forums/${mcc}/members`,
    )
    const ids = members
      .filter((m) => ['Demo Director', 'Demo Head of Credit', 'Demo Head of Finance'].includes(m.person?.name ?? ''))
      .map((m) => m.person?.id)
    await api.send(`/meetings/${created.id}/attendance/arrivals`, { userIds: ids, mode: 'IN_PERSON' })
    await api.send(`/meetings/${created.id}/progress`, { itemId: item.id })
    const vote = await api.send<{ id: string; version: number }>(`/meetings/${created.id}/items/${item.id}/votes`, {
      motionText: MOTION,
      carriedOutcome: 'APPROVED',
    })
    out.voteId = vote.id
    await api.send(`/votes/${vote.id}/open`, {}, { version: vote.version })
  } finally {
    await secretary.context().close()
  }
})

test('the chair: a note on his copy, the meeting page, the viewer and the minutes to sign', async ({ browser }) => {
  const director = await pageAs(browser, 'director')
  try {
    const api = new MeetingApi(director)
    await director.goto('/')
    await api.send('/me/director-mode', { choice: 'OFF' }, { method: 'PUT' })

    // A note on page 2 of his copy, from the keyboard (as `board-cycle.spec` step 3).
    await director.goto(`/meetings/${out.meetingId}?copy=mine&page=2`)
    const viewer = director.getByRole('dialog', { name: /^Board book · / })
    await expect(viewer.getByRole('group', { name: /^Page 1 of \d+$/ })).toBeVisible({ timeout: 60_000 })
    await viewer
      .getByRole('group', { name: 'Mark the page' })
      .getByRole('button', { name: 'Note', exact: true })
      .click()
    await viewer.getByRole('button', { name: 'Add a note to this page' }).click()
    await director.keyboard.press('Enter')
    await director.keyboard.type(NOTE)
    await viewer.getByRole('button', { name: 'Save' }).click()
    await expect(viewer.getByRole('button', { name: new RegExp(`^Your note on page \\d+: ${NOTE}$`) })).toBeVisible()

    const mine = await api.get<{ copy?: { copyId: string; pages?: number } | null }>(
      `/meetings/${out.meetingId}/book/mine`,
    )
    out.copyId = mine.copy?.copyId ?? ''
    out.copyPages = mine.copy?.pages ?? 0
    out.at = new Date().toISOString()

    await record(director, 'director', async () => {
      await director.goto(`/meetings/${out.meetingId}`)
      await expect(director.getByRole('heading', { level: 1 })).toBeVisible()
    })
    await record(director, 'director', async () => {
      await director.goto(`/meetings/${out.meetingId}?copy=mine`)
      await expect(director.getByRole('dialog', { name: /^Board book · / })).toBeVisible()
    })
    await record(director, 'director', async () => {
      await director.goto(`/meetings/${out.meetingId}?tab=agenda`)
      await expect(director.getByRole('heading', { level: 1 })).toBeVisible()
    })

    // The seeded held MCC minutes waiting for his signature.
    const waiting = await api.get<{ items?: { meetingId?: string }[] }>('/me/signatures?state=WAITING')
    out.signMeetingId = waiting.items?.find((s) => s.meetingId)?.meetingId ?? ''
    if (out.signMeetingId) {
      await record(director, 'director', async () => {
        await director.goto(`/meetings/${out.signMeetingId}/minutes`)
        await expect(director.getByRole('region', { name: 'Signatures' })).toBeVisible()
      })
    }
    await api.send('/me/director-mode', { choice: 'AUTO' }, { method: 'PUT' })
  } finally {
    await director.context().close()
  }
})

test("a member: the meeting page with his book's card, and his copy", async ({ browser }) => {
  const member = await pageAs(browser, 'headFinance')
  try {
    await record(member, 'member', async () => {
      await member.goto(`/meetings/${out.meetingId}?tab=agenda`)
      await expect(member.getByRole('region', { name: 'Your board book' })).toBeVisible({ timeout: 30_000 })
    })
    await record(member, 'member', async () => {
      await member.goto(`/meetings/${out.meetingId}?copy=mine`)
      await expect(member.getByRole('dialog', { name: /^Board book · / })).toBeVisible()
    })
  } finally {
    await member.context().close()
  }
})

test('the secretary: the meeting page and its Decisions tab', async ({ browser }) => {
  const secretary = await pageAs(browser, 'secretary')
  try {
    await record(secretary, 'secretary', async () => {
      await secretary.goto(`/meetings/${out.meetingId}`)
      await expect(secretary.getByRole('heading', { level: 1 })).toBeVisible()
    })
    await record(secretary, 'secretary', async () => {
      await secretary.goto(`/meetings/${out.meetingId}?tab=decisions`)
      await secretary.getByRole('tab', { name: 'Decisions' }).click()
      await secretary.getByRole('navigation', { name: 'Agenda' }).getByRole('button', { name: ITEM }).click()
      await expect(secretary.getByRole('region', { name: /^Vote on item \d+$/ })).toContainText(MOTION)
    })
  } finally {
    await secretary.context().close()
  }
})

test('the administrator: the Board committee type with its Board book section', async ({ browser }) => {
  const admin = await pageAs(browser, 'tenantAdmin')
  try {
    await admin.goto('/')
    const api = new MeetingApi(admin)
    const board = await boardType(api)
    if (!board.publishedVersion) throw new Error('no published Board type')
    out.typeId = board.id
    out.typeVersion = board.publishedVersion
    await record(admin, 'tenantAdmin', async () => {
      await admin.goto(`/admin/committee-types/${board.id}?version=${String(board.publishedVersion)}`)
      await expect(admin.getByRole('heading', { level: 1 })).toBeVisible()
      await admin.getByRole('tab', { name: 'Meetings', exact: true }).click()
      await expect(admin.getByRole('group', { name: 'Board book' })).toBeVisible()
    })
  } finally {
    await admin.context().close()
  }
})

test.afterAll(() => {
  // Two-space JSON; `pnpm format:check` covers it, so run Prettier on it after a capture.
  writeFileSync(new URL('../phase5.json', import.meta.url), `${JSON.stringify(out, null, 2)}\n`)
})
