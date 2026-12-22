import { defineConfig, devices } from '@playwright/test'

/**
 * The Phase 5 visual capture (E10 T4, C14): run by hand against the local stack with its demo seed, the document server
 * and the jobs on, never in CI. It writes `../phase5.json`, the answers the visual specs replay.
 *
 *   E2E_BASE_URL=http://localhost:4173 pnpm --filter web exec playwright test -c e2e/visual/capture/playwright.config.ts
 */
export default defineConfig({
  testDir: '.',
  testMatch: /capture\.ts$/,
  workers: 1,
  timeout: 900_000,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:4173',
    viewport: { width: 1280, height: 800 },
    actionTimeout: 30_000,
  },
  projects: [{ name: 'capture', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
})
