import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from '@playwright/test'
import { demoSecret, enterCode, withLock } from './auth'
import { newTrackedPage } from './settled'
import { expect, test } from './fixtures'

/**
 * Helpers of the operator console's specs (`smoke/platform/`, redesign E08): the console's host, the operator's sign-in
 * and the session the blocks share across workers and spec files ([operatorPage]).
 *
 * Hosts are `<label>.localhost` beside the base URL: Chromium and Firefox resolve them to the loopback address, WebKit
 * on Linux does not (its nightly run skips the journey).
 */
export const OPERATOR_EMAIL = 'operator@demo.example'

export function originFor(baseURL: string, label: string): string {
  const url = new URL(baseURL)
  return `${url.protocol}//${label}.${url.hostname}${url.port ? `:${url.port}` : ''}`
}

export async function freshPage(browser: Browser, origin: string): Promise<Page> {
  // Explicitly empty: a new organisation's host has no cookies anyway, but no role's state may leak in.
  const context = await browser.newContext({ baseURL: origin, storageState: { cookies: [], origins: [] } })
  return newTrackedPage(context)
}

/** The operator signs in on the console's host: the password, then the code; Organisations opens (redesign E08 T1). */
export async function signInOperator(operator: Page): Promise<void> {
  await operator.goto('/platform/login')
  await operator.getByLabel('Email').fill(OPERATOR_EMAIL)
  await operator.getByLabel('Password').fill(demoSecret('MEMO_DEMO_PASSWORD'))
  await operator.getByRole('button', { name: 'Sign in' }).click()
  await enterCode(operator, demoSecret('MEMO_DEMO_TOTP_SECRET'), 'Code', 'Continue', OPERATOR_EMAIL)
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()
}

/**
 * A page on the console's host signed in as the demo operator, with this project's operator session (redesign E08 T5).
 * The operator may sign in 10 times in 15 minutes and type 5 codes a minute, and the nightly runs this file in two
 * browsers, so the blocks after the journey share one session per project, whatever the worker, shard or spec file, in
 * `e2e/.auth/<project>/operator.json` (git-ignored). It is checked before each use and signed in again only when it has
 * gone, one worker at a time ([withLock]): the others wait and take the session it saves. None of these blocks confirms
 * a step-up (which would move the session to a new id) or signs out, so sharing it across workers is safe.
 */
export async function operatorPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const origin = originFor(baseURL ?? 'http://localhost:4173', 'admin')
  const { project } = test.info()
  const file = fileURLToPath(new URL(`./.auth/${project.name}/operator.json`, import.meta.url))
  // A sign-in may wait for the operator's next code step (`enterCode`), up to one step, and for another worker's.
  test.setTimeout(test.info().timeout + 60_000)
  return withLock(`operator-session-${project.name}`, async () => {
    // Checked in the browser (Node does not resolve `*.localhost` everywhere): signed in, the console opens Organisations.
    if (existsSync(file)) {
      const context = await browser.newContext({ baseURL: origin, storageState: file })
      const page = await newTrackedPage(context)
      await page.goto('/platform')
      const heading = page.getByRole('heading', { level: 1, name: /^(Organisations|Operator sign-in)$/ })
      if ((await heading.textContent()) === 'Organisations') return page
      await context.close()
    }
    const operator = await freshPage(browser, origin)
    await signInOperator(operator)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(`${file}.tmp`, JSON.stringify(await operator.context().storageState()))
    renameSync(`${file}.tmp`, file)
    return operator
  })
}

/** The browser's CSP reports on [page] (the `cspViolations` fixture covers only the test's own page). */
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
