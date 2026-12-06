import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { demoSecret, enterCode } from './auth'

/**
 * The operator console on its own host, for the app sweep (redesign E10 T2), as `smoke/platform.spec.ts` reaches it
 * (E08 T5): the host is `admin.<base host>` (`*.localhost` resolves to the loopback address in Chromium and Firefox,
 * not in WebKit on Linux), and the demo operator's session is kept per project and worker slot in
 * `e2e/.auth/<project>/operator.<slot>.json`, the file `platform.spec` keeps it in, so the two share it (the operator
 * may sign in 10 times in 15 minutes).
 */
const OPERATOR_EMAIL = 'operator@demo.example'

/** The console's origin beside [baseURL]. */
export function consoleOrigin(baseURL: string | undefined): string {
  const url = new URL(baseURL ?? 'http://localhost:4173')
  return `${url.protocol}//admin.${url.hostname}${url.port ? `:${url.port}` : ''}`
}

/** A page on the console's host with no session: the sign-in and the link page. */
export async function visitorPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({
    baseURL: consoleOrigin(baseURL),
    storageState: { cookies: [], origins: [] },
  })
  return context.newPage()
}

/** A page on the console's host, signed in as the demo operator, with this worker slot's operator session. */
export async function operatorPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const origin = consoleOrigin(baseURL)
  const { project, parallelIndex } = test.info()
  const file = fileURLToPath(new URL(`./.auth/${project.name}/operator.${String(parallelIndex)}.json`, import.meta.url))
  // Checked in the browser (Node does not resolve `*.localhost` everywhere): signed in, the console opens Organisations.
  if (existsSync(file)) {
    const context = await browser.newContext({ baseURL: origin, storageState: file })
    const page = await context.newPage()
    await page.goto('/platform')
    const heading = page.getByRole('heading', { level: 1, name: /^(Organisations|Operator sign-in)$/ })
    if ((await heading.textContent()) === 'Organisations') return page
    await context.close()
  }
  const page = await visitorPage(browser, baseURL)
  await page.goto('/platform/login')
  await page.getByLabel('Email').fill(OPERATOR_EMAIL)
  await page.getByLabel('Password').fill(demoSecret('MEMO_DEMO_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in' }).click()
  await enterCode(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), 'Code', 'Continue')
  await expect(page.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(`${file}.tmp`, JSON.stringify(await page.context().storageState()))
  renameSync(`${file}.tmp`, file)
  return page
}

/** The browser's CSP reports on [page], a page of its own context (the `cspViolations` fixture watches the test's). */
export async function watchCsp(page: Page): Promise<string[]> {
  const violations: string[] = []
  page.on('console', (msg) => {
    if (/Content[- ]Security[- ]Policy/i.test(msg.text())) violations.push(msg.text())
  })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`Content-Security-Policy violation: ${e.violatedDirective} ${e.blockedURI}`)
    })
  })
  return violations
}

/** A GET of the platform API from the console's page, in the browser (it resolves the console's host). */
export function consoleGet<T>(page: Page, path: string): Promise<T> {
  return page.evaluate(async (url) => {
    const response = await fetch(url, { credentials: 'same-origin' })
    if (!response.ok) throw new Error(`GET ${url}: ${String(response.status)}`)
    return (await response.json()) as T
  }, `/api/v1${path}`)
}
