import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Exit criterion 2 of the redesign, "every control is a kit component" (E10 T2, `design.md §4`): the kit's ESLint
 * guards (`eslint.config.js`: native selects and date inputs, forms without `noValidate`, Radix, raw HTML) hold with no
 * inline exception anywhere in the app, and no list pages with Previous / Next (lists load more, Rules §6).
 */
// Vitest runs from web/ (its root).
const src = join(process.cwd(), 'src')
const en = JSON.parse(readFileSync(join(src, 'i18n', 'messages', 'en.json'), 'utf8')) as Record<string, string>

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}

describe('the kit’s guards (E10 T2)', () => {
  it('have no inline exceptions', () => {
    const exceptions = sources(src).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => /eslint-disable.*no-restricted-(syntax|imports)/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    )
    expect(exceptions).toEqual([])
  })

  it('leave no Previous / Next paging in any list', () => {
    const paging = Object.entries(en).filter(([, text]) => /^(Previous|Next)( page)?$/.test(text))
    // The document viewer's own pages are not a list.
    expect(paging.filter(([id]) => !id.startsWith('memo.preview.')).map(([id]) => id)).toEqual([])
  })
})
