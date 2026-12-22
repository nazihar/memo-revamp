import { createHmac } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

/**
 * Real sign-ins for e2e (TESTING_STRATEGY §4, Phase 0 Q5): the demo users of the demo organisation, with the password
 * and TOTP secret generated into the git-ignored `deploy/compose/.env` (scripts/dev.mjs). Nothing here bypasses
 * authentication; the codes are computed exactly like an authenticator app does.
 */
export const DEMO_USERS = {
  tenantAdmin: 'admin@demo.example',
  reviewer: 'reviewer@demo.example',
  orgAdmin: 'orgadmin@demo.example',
  branchAdmin: 'branchadmin@demo.example',
  auditor: 'auditor@demo.example',
  user: 'user@demo.example',
  headCredit: 'head.credit@demo.example',
  director: 'director@demo.example',
  headFinance: 'head.finance@demo.example',
  // The company secretary of every demo committee (Phase 4 E01 T6), who triages their papers (E02 T4).
  secretary: 'secretary@demo.example',
  // An independent director who sits only on committees (BRC and BAC chair): director mode by default (Phase 5 E08).
  boardMember: 'board.member@demo.example',
} as const

const envFile = fileURLToPath(new URL('../../deploy/compose/.env', import.meta.url))

function fromEnvFile(name: string): string | undefined {
  if (!existsSync(envFile)) return undefined
  const line = readFileSync(envFile, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${name}=`))
  return line?.slice(name.length + 1).trim()
}

export function demoSecret(name: 'MEMO_DEMO_PASSWORD' | 'MEMO_DEMO_TOTP_SECRET'): string {
  const value = process.env[name] ?? fromEnvFile(name)
  if (!value) throw new Error(`${name} is not set (run pnpm stack:up, which generates deploy/compose/.env)`)
  return value
}

export const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:8025'

function base32Decode(value: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let acc = 0
  const out: number[] = []
  for (const char of value.replace(/[\s=]/g, '').toUpperCase()) {
    const index = alphabet.indexOf(char)
    if (index < 0) throw new Error('not Base32')
    acc = (acc << 5) | index
    bits += 5
    if (bits >= 8) {
      out.push((acc >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

/**
 * The server's clock less this machine's, from the `Date` header of the last answer to a sign-in or a code check (whole
 * seconds, so the middle of that second is taken). Codes belong to the server's 30-second steps. Against a deployment
 * whose clock differs from the runner's, a code of the step the runner took for the next one was two steps ahead for
 * the server, and refused: dev's clock was 13.5 s behind the runner's on 2026-12-07, and a second sign-in of
 * `orgadmin@` failed ("second step of … failed", E11 T9).
 */
let serverSkewMs = 0

/** Now on the server's clock, as far as the last answer told. */
function serverNow(): number {
  return Date.now() + serverSkewMs
}

function noteServerClock(date: string | undefined): void {
  const at = date ? Date.parse(date) : Number.NaN
  if (!Number.isNaN(at)) serverSkewMs = at + 500 - Date.now()
}

/** RFC 6238 (HMAC-SHA1, 6 digits, 30 s); [stepOffset] picks a neighbouring step inside the server's ±1 window. */
export function totp(secretBase32: string, stepOffset = 0, now = serverNow()): string {
  const step = Math.floor(now / 1000 / 30) + stepOffset
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hash = createHmac('sha1', base32Decode(secretBase32)).update(counter).digest()
  const offset = (hash[hash.length - 1] ?? 0) & 0x0f
  const binary = hash.readUInt32BE(offset) & 0x7fffffff
  return String(binary % 1_000_000).padStart(6, '0')
}

async function csrf(request: APIRequestContext, baseURL: string): Promise<string> {
  await request.get('/api/v1/auth/csrf')
  const state = await request.storageState()
  const token = state.cookies.find((c) => c.name === 'XSRF-TOKEN' && baseURL.includes(c.domain.replace(/^\./, '')))
  return decodeURIComponent(token?.value ?? state.cookies.find((c) => c.name === 'XSRF-TOKEN')?.value ?? '')
}

/**
 * Tries TOTP codes of [secretBase32] with [attempt] until one is taken. The server takes each 30-second step once per
 * user and accepts the steps next to the current one, so when another sign-in or step-up of the same user has just used
 * the current step, the next step's code works; when both are used, the step after that does once the clock moves on.
 */
async function withTotp(secretBase32: string, attempt: (code: string) => Promise<boolean>): Promise<boolean> {
  for (const offset of [0, 1]) {
    if (await attempt(totp(secretBase32, offset))) return true
  }
  const nextStep = (Math.floor(serverNow() / 30_000) + 1) * 30_000
  await new Promise((resolve) => setTimeout(resolve, nextStep - serverNow() + 1_000))
  return attempt(totp(secretBase32, 1))
}

/**
 * Signs [email] in through the API: the password, then a TOTP code, typed one worker at a time for that person
 * ([withOrderedTotp]). Workers that sign one person in at once guessed steps on their own and refused each other's codes:
 * "second step of orgadmin@demo.example failed" against dev with two workers (E10 T5).
 */
export async function apiSignIn(request: APIRequestContext, baseURL: string, email: string): Promise<void> {
  const login = await request.post('/api/v1/auth/login', {
    headers: { 'X-XSRF-TOKEN': await csrf(request, baseURL) },
    data: { email, password: demoSecret('MEMO_DEMO_PASSWORD') },
  })
  if (!login.ok()) throw new Error(`sign-in of ${email} failed: ${String(login.status())} ${await login.text()}`)
  noteServerClock(login.headers().date)
  const taken = await withOrderedTotp(email, demoSecret('MEMO_DEMO_TOTP_SECRET'), async (code) => {
    const mfa = await request.post('/api/v1/auth/mfa', {
      headers: { 'X-XSRF-TOKEN': await csrf(request, baseURL) },
      data: { code },
    })
    return mfa.ok()
  })
  if (!taken) throw new Error(`second step of ${email} failed`)
}

/**
 * Confirms it is [email] through the API (a step-up with a TOTP code, typed one worker at a time for that person), for a
 * journey's set-up calls that ask for a fresh code, such as a ballot. The session moves to a new id, which the context
 * saves ([keepSession]).
 */
export async function apiStepUp(request: APIRequestContext, baseURL: string, email: string): Promise<void> {
  const taken = await withOrderedTotp(email, demoSecret('MEMO_DEMO_TOTP_SECRET'), async (code) => {
    const answer = await request.post('/api/v1/auth/step-up', {
      headers: { 'X-XSRF-TOKEN': await csrf(request, baseURL) },
      data: { code },
    })
    noteServerClock(answer.headers().date)
    return answer.ok()
  })
  if (!taken) throw new Error(`step-up of ${email} failed`)
}

/** The calls that check a TOTP code: sign-in, MFA enrolment and step-up, for users and operators. */
const CODE_CHECK = /\/auth\/(mfa|mfa\/enrolment\/confirm|step-up)$/

const STEP_MS = 30_000
/** Cross-worker locks and step records (git-ignored, like the sessions beside them). */
const LOCKS = fileURLToPath(new URL('./.auth/locks/', import.meta.url))

/**
 * Runs [fn] holding the lock [name] across workers, projects and spec files (an exclusive `mkdir` in `e2e/.auth/locks`).
 * A lock left by a worker that died is taken over after 90 s, longer than any holder needs.
 */
export async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  mkdirSync(LOCKS, { recursive: true })
  const lock = `${LOCKS}${name}.lock`
  const deadline = Date.now() + 180_000
  for (;;) {
    try {
      mkdirSync(lock)
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    try {
      if (Date.now() - statSync(lock).mtimeMs > 90_000) rmSync(lock, { recursive: true, force: true })
    } catch {
      // released meanwhile
    }
    if (Date.now() > deadline) throw new Error(`lock ${name} not released in 3 minutes`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  try {
    return await fn()
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
}

/**
 * Types [person]'s codes one worker at a time, each of a step later than the last one typed. The server takes only a
 * step later than the person's last (replay protection) within ±1 step of now, and answers 429 after 5 codes a minute
 * (`OTP_PER_USER`). Parallel sign-ins of one person that guessed steps on their own refused each other's codes and spent
 * that budget: the third got 429 (#374, shard 4, the operator). In turn, each code is taken first time. The step after
 * the last is typed once the clock reaches the step before it; the following one once more if the server still refuses
 * (a run this folder did not see used the step).
 */
async function withOrderedTotp(
  person: string,
  secretBase32: string,
  attempt: (code: string) => Promise<boolean>,
): Promise<boolean> {
  return withLock(`totp-${person}`, async () => {
    const record = `${LOCKS}totp-${person}.last`
    const last = (existsSync(record) ? Number(readFileSync(record, 'utf8')) : 0) || 0
    let step = Math.max(Math.floor(serverNow() / STEP_MS), last + 1)
    for (const final of [false, true]) {
      const usable = (step - 1) * STEP_MS
      // A second past the server's step boundary: the clock is known to the second (`noteServerClock`).
      if (usable > serverNow()) await new Promise((resolve) => setTimeout(resolve, usable - serverNow() + 1_000))
      const taken = await attempt(totp(secretBase32, 0, step * STEP_MS))
      writeFileSync(record, String(step))
      if (taken || final) return taken
      step += 1
    }
    return false
  })
}

/**
 * Enters a TOTP code where [scope] (a page, or a dialog in it) asks for one, and judges it by the server's answer to the
 * code check. With [person], that person's codes are typed one worker at a time ([withOrderedTotp]); without, it
 * falls back to other steps' codes ([withTotp]).
 */
export async function enterCode(
  scope: Page | Locator,
  secretBase32: string,
  field: string,
  submit: string,
  person?: string,
): Promise<void> {
  const page = 'goto' in scope ? scope : scope.page()
  const typeCode = async (code: string): Promise<boolean> => {
    await scope.getByLabel(field).fill(code)
    const answer = page.waitForResponse(
      (r) => r.request().method() === 'POST' && CODE_CHECK.test(new URL(r.url()).pathname),
    )
    await scope.getByRole('button', { name: submit }).click()
    const response = await answer
    noteServerClock(response.headers().date)
    return response.ok()
  }
  const taken = person ? await withOrderedTotp(person, secretBase32, typeCode) : await withTotp(secretBase32, typeCode)
  if (!taken) throw new Error('no TOTP code was accepted')
}

/** The newest message to [to] in Mailpit, polled while delivery (a db-scheduler task) catches up. */
export async function latestMailText(request: APIRequestContext, to: string, timeoutMs = 45_000): Promise<string> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const search = await request.get(`${MAILPIT_URL}/api/v1/search`, { params: { query: `to:"${to}"` } })
    if (search.ok()) {
      const body = (await search.json()) as { messages?: { ID: string }[] }
      const id = body.messages?.[0]?.ID
      if (id) {
        const message = await request.get(`${MAILPIT_URL}/api/v1/message/${id}`)
        return ((await message.json()) as { Text: string }).Text
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
  throw new Error(`no mail to ${to} within ${String(timeoutMs)} ms`)
}

/** The step-up dialog's name, code field and button, in the page's language. */
export interface StepUpNames {
  dialog: string
  field: string
  submit: string
}

export const STEP_UP_EN: StepUpNames = { dialog: 'Confirm it is you', field: 'Code', submit: 'Confirm' }
export const STEP_UP_AR: StepUpNames = { dialog: 'أكّد هويتك', field: 'الرمز', submit: 'تأكيد' }

/**
 * Sensitive actions ask to confirm with a code once the session's last code is older than the organisation's window
 * (ADR-0024), which a long run reaches and a short one may not. Call it right after the action with [done], what the page
 * shows once the action is through (a locator that becomes visible, or a check): it waits for that or for the "Confirm it
 * is you" dialog, so it never looks before the answer has come, and enters the demo code in the dialog's own field.
 */
export async function confirmIfAsked(
  page: Page,
  secret: string,
  done: Locator | (() => Promise<boolean>),
  names: StepUpNames = STEP_UP_EN,
): Promise<void> {
  const dialog = page.getByRole('dialog', { name: names.dialog })
  const finished = typeof done === 'function' ? done : () => done.first().isVisible()
  await expect
    .poll(async () => (await dialog.isVisible()) || (await finished()), {
      message: 'the action is done or asks to confirm',
    })
    .toBe(true)
  if (await dialog.isVisible()) await enterCode(dialog, secret, names.field, names.submit)
}
