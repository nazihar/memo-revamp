import { expect, test } from '../../fixtures'

/**
 * The live channel through the app's own proxy chain (E07 T1, ADR-0079): a signed-in page opens `/api/v1/live` with
 * EventSource, as the live client will (T4), and gets `hello` within a second, so nothing on the way holds the stream back.
 * Nothing in the app opens the stream yet; the screens move to it in T4.
 */
interface Hello {
  topics: string[]
  heartbeatMs: number
  lifetimeMs: number
  elapsedMs: number
}

test.describe('as a user', () => {
  test.use({ role: 'user' })

  test('the page opens the live stream and gets hello within a second', async ({ app, page }) => {
    await app.visit('/')
    const hello = await page.evaluate(
      () =>
        new Promise<Hello>((resolve, reject) => {
          const started = performance.now()
          const source = new EventSource('/api/v1/live')
          const timer = setTimeout(() => {
            source.close()
            reject(new Error('no hello within 5 s'))
          }, 5_000)
          source.addEventListener('hello', (event) => {
            clearTimeout(timer)
            source.close()
            const data = JSON.parse((event as MessageEvent<string>).data) as Omit<Hello, 'elapsedMs'>
            resolve({ ...data, elapsedMs: performance.now() - started })
          })
        }),
    )
    expect(hello.topics).toEqual(['user'])
    expect(hello.heartbeatMs).toBe(20_000)
    expect(hello.lifetimeMs).toBe(300_000)
    expect(hello.elapsedMs).toBeLessThan(1_000)
  })
})

test.describe('signed out', () => {
  test('the live stream is refused before it opens', async ({ app, page }) => {
    await app.visit('/login')
    const status = await page.evaluate(async () => (await fetch('/api/v1/live')).status)
    expect(status).toBe(401)
  })
})
