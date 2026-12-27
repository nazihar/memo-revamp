import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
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

/** Where a borderless button with words is right, and why. */
const BORDERLESS = new Set([
  // On the dark bars, whose buttons have their own look.
  'components/page/BulkBar.tsx',
  // Entries of a menu or a list, not buttons on a page.
  'components/ui/combobox.tsx',
  'components/ui/responsive-menu.tsx',
  'features/auth/AccountMenu.tsx',
  'features/auth/AccountMenuFull.tsx',
  // The head of a part that opens, across the whole of its own border.
  'features/decisions/DecisionForm.tsx',
  // Director mode keeps its own look.
  'features/director/DirectorFrame.tsx',
  // A link that moves to the choice on the same page.
  'features/notifications/NotificationPreferencesPage.tsx',
])

/** The Buttons in [file] that are borderless (`ghost` or `link`) and not icon-only: "line: attributes". */
function borderlessWithWords(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  if (!/ghost|"link"|'link'/.test(text)) return []
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: string[] = []
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText().endsWith('Button')
    ) {
      const given = (name: string) =>
        node.attributes.properties
          .filter(ts.isJsxAttribute)
          .find((a) => a.name.getText() === name)
          ?.initializer?.getText() ?? ''
      const borderless = /ghost|["']link/.test(given('variant'))
      // An icon-only button has the icon size, or says with `data-icon-tip` that its name is its tooltip.
      const iconOnly = given('size').includes('icon') || node.attributes.getText().includes('data-icon-tip')
      if (borderless && !iconOnly) found.push(String(source.getLineAndCharacterOfPosition(node.getStart()).line + 1))
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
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

  it('draw every button with words filled or outlined, never borderless (feature updates, item 9)', () => {
    const found = sources(src)
      .filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
      .map((file) => file.slice(src.length + 1).replaceAll('\\', '/'))
      .filter((file) => !BORDERLESS.has(file) && !file.startsWith('features/patterns/'))
      .flatMap((file) => borderlessWithWords(join(src, file)).map((line) => `${file}:${line}`))
    expect(found).toEqual([])
  })

  it('leave no Previous / Next paging in any list', () => {
    const paging = Object.entries(en).filter(([, text]) => /^(Previous|Next)( page)?$/.test(text))
    // Not lists: the document viewer's own pages, and the item being discussed in a meeting (one at a time).
    const ofOne = (id: string) => id.startsWith('memo.preview.') || id === 'openMeeting.items.previous'
    expect(paging.filter(([id]) => !ofOne(id)).map(([id]) => id)).toEqual([])
  })
})
