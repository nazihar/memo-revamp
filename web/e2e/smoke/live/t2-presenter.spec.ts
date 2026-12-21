import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures'
import { committeeId, MeetingApi, myId, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * The presenter and the meeting's topic (E07 T2, API level, no screen yet): the secretary prepares and starts a Management
 * Credit Committee meeting through the API and records the chair (Demo Director) present. A member (Demo Head of Finance)
 * holds the meeting's stream with EventSource; the chair moves the meeting to the first item with the number of moves seen
 * (`If-Match: "0"`), and the member's stream gets `meeting.progress` with the meeting, the item and the new number, and
 * nothing else. The member moving it is refused (403 `NOT_PRESENTER`).
 */
interface Meeting {
  id: string
  version: number
}

interface Progress {
  meetingId: string
  itemId: string
  seq: number
}

/** What the member's page keeps while its stream is open. */
interface LiveWindow {
  liveProgress?: Promise<Progress>
}

/** A local date-time [minutes] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhaka(minutes: number): string {
  return new Date(Date.now() + (6 * 60 + minutes) * 60_000).toISOString().slice(0, 16) + ':00'
}

/** Opens the meeting's stream on [page]; resolves once `hello` has come. */
async function listen(page: Page, meetingId: string): Promise<string[]> {
  return page.evaluate(
    (id) =>
      new Promise<string[]>((resolve, reject) => {
        const w = window as unknown as LiveWindow
        const source = new EventSource(`/api/v1/live?meeting=${id}`)
        w.liveProgress = new Promise<Progress>((done, fail) => {
          const timer = setTimeout(() => {
            source.close()
            fail(new Error('no meeting.progress within 15 s'))
          }, 15_000)
          source.addEventListener('meeting.progress', (event) => {
            clearTimeout(timer)
            source.close()
            done(JSON.parse((event as MessageEvent<string>).data) as Progress)
          })
        })
        const timer = setTimeout(() => {
          reject(new Error('no hello within 5 s'))
        }, 5_000)
        source.addEventListener('hello', (event) => {
          clearTimeout(timer)
          resolve((JSON.parse((event as MessageEvent<string>).data) as { topics: string[] }).topics)
        })
      }),
    meetingId,
  )
}

test.describe('the chair presiding moves the meeting on', () => {
  test.use({ role: 'secretary' })

  test("the chair present moves to an item, and a member's stream hears meeting.progress", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000)
    const api = new MeetingApi(page)
    const mcc = await committeeId(api, 'MCC')
    const created = await api.send<Meeting>(`/forums/${mcc}/meetings`, {
      kind: 'ORDINARY',
      title: `E2E live presenter ${String(Date.now())}`,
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
    const item = draft.sections
      .find((s) => s.id === decisions)
      ?.items.find((i) => i.title === 'Working capital limit')?.id
    if (!item) throw new Error('no item')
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

    const chair = await pageAs(browser, 'director')
    await chair.goto('/')
    await api.send(`/meetings/${created.id}/attendance/arrivals`, { userIds: [await myId(chair)], mode: 'IN_PERSON' })

    const member = await pageAs(browser, 'headFinance')
    await member.goto('/')
    expect(await listen(member, created.id)).toEqual(['user', 'meeting'])

    // A member does not move the meeting on.
    const refused = await member.request.post(`/api/v1/meetings/${created.id}/progress`, {
      headers: { 'X-XSRF-TOKEN': await csrf(member), 'Idempotency-Key': crypto.randomUUID() },
      data: { itemId: item },
    })
    expect(refused.status()).toBe(403)
    expect(((await refused.json()) as { reason?: string }).reason).toBe('NOT_PRESENTER')

    // The chair does, with the number of moves seen.
    const moved = await chair.request.post(`/api/v1/meetings/${created.id}/progress`, {
      headers: { 'X-XSRF-TOKEN': await csrf(chair), 'Idempotency-Key': crypto.randomUUID(), 'If-Match': '"0"' },
      data: { itemId: item },
    })
    expect(moved.status()).toBe(200)
    const answer = (await moved.json()) as { itemId: string; seq: number; by?: { role: string } }
    expect([answer.itemId, answer.seq, answer.by?.role]).toEqual([item, 1, 'CHAIR'])

    const heard = await member.evaluate(() => (window as unknown as LiveWindow).liveProgress)
    expect(heard).toEqual({ meetingId: created.id, itemId: item, seq: 1 })
    await member.context().close()
    await chair.context().close()
  })
})

/** The CSRF token of [page]'s session, as the SPA sends it. */
async function csrf(page: Page): Promise<string> {
  await page.request.get('/api/v1/auth/csrf')
  return decodeURIComponent((await page.context().cookies()).find((c) => c.name === 'XSRF-TOKEN')?.value ?? '')
}
