#!/usr/bin/env node
// ADR hygiene (ADR-0001): every docs/adr/NNNN-*.md is listed in docs/adr/README.md, numbers are unique and
// contiguous, every ADR has front matter with a status, and the index lists nothing that does not exist.
// Parallel lanes may reserve numbers whose ADRs are not on master yet, in one README comment:
//   <!-- reserved: 0075 0076 -->
// A reserved number counts as present for contiguity; a number may not be both reserved and a file.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'adr')
const files = readdirSync(dir).filter((f) => /^\d{4}-.+\.md$/.test(f)).sort()
const index = readFileSync(join(dir, 'README.md'), 'utf8')
const problems = []

const reserved = new Set(
  [...index.matchAll(/<!--\s*reserved:([^>]*)-->/g)].flatMap(([, list]) => list.match(/\d{4}/g) ?? []).map(Number),
)
const numbers = new Map()
files.forEach((file) => {
  const number = Number(file.slice(0, 4))
  if (numbers.has(number)) problems.push(`${file}: duplicate number (also ${numbers.get(number)})`)
  numbers.set(number, file)
  if (reserved.has(number)) problems.push(`${file}: ${file.slice(0, 4)} is still reserved in README.md; remove the reservation`)
  if (!index.includes(`(${file})`)) problems.push(`${file}: missing from docs/adr/README.md`)
  const text = readFileSync(join(dir, file), 'utf8')
  if (!/^---\n(?:[\s\S]*?\n)?status:\s*\S+[\s\S]*?\n---/.test(text.replace(/\r\n/g, '\n'))) {
    problems.push(`${file}: missing MADR front matter with a status`)
  }
})
const highest = Math.max(0, ...numbers.keys(), ...reserved)
for (let n = 1; n <= highest; n++) {
  if (!numbers.has(n) && !reserved.has(n)) {
    problems.push(`${String(n).padStart(4, '0')}: missing (no gaps; reserve it in README.md if a lane holds it)`)
  }
}
for (const [, linked] of index.matchAll(/\]\(([^)]+\.md)\)/g)) {
  if (linked !== 'template.md' && !files.includes(linked)) problems.push(`README.md links to missing ${linked}`)
}

if (problems.length > 0) {
  console.error(`ADR index check failed:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}
console.log(`ADR index OK (${files.length} ADRs${reserved.size ? `, ${reserved.size} reserved` : ''})`)
