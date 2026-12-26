#!/usr/bin/env node
// Which e2e smoke specs a CI shard runs (ci.yml, `e2e-shard`), one path a line, relative to web/:
//   node ci/e2e-shard.mjs 2/6
// Playwright's own --shard gives every shard the same number of tests, and tests run from 1 to 150 seconds: one of four
// shards took 19 minutes, the others 9 to 12 (2026-12-24). Here whole spec files are spread longest first onto the least
// loaded shard, by their measured seconds (ci/e2e-seconds.json), as backend/build.gradle.kts spreads the backend's tests.
// The specs come from the disk, never from the JSON: every spec lands in exactly one shard, a new one with the median
// time until it is measured. Measure again when the shards drift apart by more than a couple of minutes:
//   node ci/e2e-shard.mjs --measure <log of each shard's job>... > ci/e2e-seconds.json
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const SMOKE = 'e2e/smoke'

/** Seconds per spec from Playwright's list reporter: "✓ 12 [smoke] › e2e/smoke/home.spec.ts:10:3 › … (4.2s)". */
function measure(logs) {
  const seconds = {}
  const line = /✓ +\d+ .*?› e2e\/smoke\/(\S+?\.spec\.ts):\d+.*\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/
  for (const text of logs.flatMap((log) => readFileSync(log, 'utf8').split('\n'))) {
    const m = line.exec(text)
    if (m) seconds[m[1]] = (seconds[m[1]] ?? 0) + Number(m[2]) * { ms: 0.001, s: 1, m: 60 }[m[3]]
  }
  return Object.fromEntries(
    Object.entries(seconds)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([spec, s]) => [spec, Math.max(1, Math.round(s))]),
  )
}

function split(shards) {
  const seconds = JSON.parse(readFileSync(join(here, 'e2e-seconds.json'), 'utf8'))
  const known = Object.values(seconds).sort((a, b) => a - b)
  const median = known[Math.floor(known.length / 2)] ?? 1
  const specs = readdirSync(join(here, '..', 'web', SMOKE), { recursive: true })
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => path.endsWith('.spec.ts'))
    .map((path) => ({ path, seconds: seconds[path] ?? median }))
    .sort((a, b) => b.seconds - a.seconds || (a.path < b.path ? -1 : 1))
  const bins = Array.from({ length: shards }, () => ({ load: 0, specs: [] }))
  for (const spec of specs) {
    const least = bins.reduce((a, b) => (b.load < a.load ? b : a))
    least.load += spec.seconds
    least.specs.push(`${SMOKE}/${spec.path}`)
  }
  return bins
}

const [arg, ...logs] = process.argv.slice(2)
if (arg === '--measure' && logs.length > 0) {
  console.log(JSON.stringify(measure(logs), null, 2))
} else {
  const [, shard, shards] = (/^(\d+)\/(\d+)$/.exec(arg ?? '') ?? []).map(Number)
  if (!shard || !shards || shard > shards) {
    console.error('usage: node ci/e2e-shard.mjs <i>/<n> | --measure <log>...')
    process.exit(2)
  }
  const { load, specs } = split(shards)[shard - 1]
  console.error(`shard ${shard}/${shards}: ${specs.length} specs, about ${Math.round(load / 60)} minutes of tests`)
  if (specs.length === 0) process.exit(1) // no arguments would make Playwright run every spec
  console.log(specs.sort().join('\n'))
}
