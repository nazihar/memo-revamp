import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { client } from '@/api/generated/client.gen'
import { configureHttp } from '@/api/http'
import { BESIDE_QUERY, PHONE_QUERY, SHELL_DRAWER_QUERY, VIEWER_NARROW_QUERY, WIDE_QUERY } from '@/lib/use-media-query'
import { rememberOrgToday } from '@/lib/org-today'
import './prosemirror'
import { API_ORIGIN, server } from './msw'

configureHttp()

/**
 * The timers a test file leaves running end with it. A page's short waits (`focusWhenGone`, an announcement's 50 ms) can
 * outlast the last test, and one that fired after jsdom had gone failed the whole run with "document is not defined",
 * every test green (CI on 2026-12-22 and 24). Fake timers replace these two and put them back.
 */
const running = new Set<ReturnType<typeof setTimeout>>()
for (const name of ['setTimeout', 'setInterval'] as const) {
  const original = globalThis[name] as (...args: unknown[]) => ReturnType<typeof setTimeout>
  const tracked = (...args: unknown[]) => {
    const timer = original(...args)
    running.add(timer)
    return timer
  }
  Object.assign(globalThis, { [name]: Object.assign(tracked, original) })
}

// A busy CI runner or a laptop running Gradle beside the tests can take more than Testing Library's default second to
// render a page. The first page a test file renders loads every route's module, which took 5 to 7 s on a loaded 14-core
// machine (most of 61 failures in one local run, 2026-12-21), so a findBy waits up to 10 s; within the test's 15 s.
configure({ asyncUtilTimeout: 10_000 })

/**
 * jsdom has no matchMedia; tests can flip `prefersDark` to simulate the OS theme and `phone` a window below 640 px
 * (`usePhone`, lib/use-media-query), or `narrow` one below 860 px where the sidebar is a drawer (a phone is narrow too),
 * or `tablet` one where a viewer's buttons are icons only, set before rendering; `wide` a window of 1400 px or more (My
 * tasks' reading pane); `beside` one of 1280 px or more (the open item beside the agenda).
 */
export const media = { prefersDark: false, phone: false, narrow: false, tablet: false, wide: false, beside: false }

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('dark')
      ? media.prefersDark
      : query === PHONE_QUERY
        ? media.phone
        : query === SHELL_DRAWER_QUERY
          ? media.phone || media.narrow
          : query === VIEWER_NARROW_QUERY
            ? media.phone || media.narrow || media.tablet
            : query === WIDE_QUERY
              ? media.wide && !media.phone
              : query === BESIDE_QUERY
                ? media.beside && !media.phone
                : false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }))
})

beforeEach(() => {
  client.setConfig({ baseUrl: API_ORIGIN })
  localStorage.clear()
  // The organisation's today comes from the session each test serves; none is left from an earlier test.
  rememberOrgToday(undefined)
  media.prefersDark = false
  media.phone = false
  media.narrow = false
  media.tablet = false
  media.wide = false
  media.beside = false
  document.documentElement.className = ''
  document.documentElement.lang = 'en'
  document.documentElement.dir = 'ltr'
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
})

afterEach(() => {
  server.resetHandlers()
  cleanup()
})

afterAll(() => {
  server.close()
  // clearTimeout ends an interval too.
  for (const timer of running) clearTimeout(timer)
})
