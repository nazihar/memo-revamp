import { request } from '@playwright/test'
import { apiSignIn, DEMO_USERS } from '../../auth'
import { expect, test } from '../../fixtures'

/**
 * The user topic (E07 T3, API level, no screen yet): a signed-in page holds its stream with EventSource, as the live
 * client will (T4). The same person then signs in from another browser (a request context with a user agent of its own),
 * which leaves a "new sign-in" notice in their bell; the page's stream gets `user.notifications` with an empty body: the
 * hint says only that the bell changed, never what the notice says.
 */
interface LiveWindow {
  liveBell?: Promise<string>
}

test.describe('as a user', () => {
  test.use({ role: 'user' })

  test("a notification for the user reaches their page's stream as an empty user hint", async ({ app, page }) => {
    test.setTimeout(90_000)
    await app.visit('/')
    const topics = await page.evaluate(
      () =>
        new Promise<string[]>((resolve, reject) => {
          const w = window as unknown as LiveWindow
          const source = new EventSource('/api/v1/live')
          w.liveBell = new Promise<string>((done, fail) => {
            const timer = setTimeout(() => {
              source.close()
              fail(new Error('no user.notifications within 30 s'))
            }, 30_000)
            source.addEventListener('user.notifications', (event) => {
              clearTimeout(timer)
              source.close()
              done((event as MessageEvent<string>).data)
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
    )
    expect(topics).toEqual(['user'])

    const baseURL = test.info().project.use.baseURL ?? 'http://localhost:4173'
    const elsewhere = await request.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
      extraHTTPHeaders: { 'User-Agent': `e2e-live-bell ${String(Date.now())}` },
    })
    try {
      await apiSignIn(elsewhere, baseURL, DEMO_USERS.user)
      const bell = await page.evaluate(() => (window as unknown as LiveWindow).liveBell)
      expect(bell).toBe('{}')
    } finally {
      const state = await elsewhere.storageState()
      const csrf = state.cookies.find((c) => c.name === 'XSRF-TOKEN')?.value ?? ''
      await elsewhere.post('/api/v1/auth/logout', { headers: { 'X-XSRF-TOKEN': decodeURIComponent(csrf) } })
      await elsewhere.dispose()
    }
  })
})
