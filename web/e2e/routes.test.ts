import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PAGES, ROUTES } from './routes'

/**
 * The app sweep's route list against the route files (redesign E10 T2): a page added under `src/routes/` without an
 * entry in `e2e/routes.ts` fails here, by name, so it cannot miss the sweep.
 */
// Vitest runs from web/ (its root).
const routesDir = join(process.cwd(), 'src', 'routes')

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? routeFiles(join(dir, entry.name))
      : /\.tsx?$/.test(entry.name)
        ? [relative(routesDir, join(dir, entry.name)).replaceAll('\\', '/')]
        : [],
  )
}

describe('the app sweep’s routes (E10 T2)', () => {
  const files = routeFiles(routesDir)
  const listed = ROUTES.map((r) => r.file)

  it('lists every route file under src/routes', () => {
    expect(files.filter((f) => !listed.includes(f))).toEqual([])
  })

  it('lists no file that is not there, and none twice', () => {
    expect(listed.filter((f) => !files.includes(f))).toEqual([])
    expect(listed.filter((f, i) => listed.indexOf(f) !== i)).toEqual([])
  })

  it('names each page by the address its file declares', () => {
    for (const page of PAGES) {
      const source = readFileSync(join(routesDir, page.file), 'utf8')
      const id = /createFileRoute\('([^']+)'\)/.exec(source)?.[1]
      expect(id, page.file).toBeDefined()
      // The route id without its layouts (`_shell`, `_signedIn`, `_auth`, `_operator`) and the trailing `_` of a
      // segment that leaves its parent's layout (`memos/$memoId_/document`).
      const address =
        (id ?? '')
          .split('/')
          .filter((segment) => segment !== '' && !segment.startsWith('_'))
          .map((segment) => segment.replace(/_$/, ''))
          .join('/')
          .replace(/^/, '/') || '/'
      expect(page.path, page.file).toBe(address)
    }
  })

  it('says how a page with parameters is reached', () => {
    expect(PAGES.filter((p) => p.path.includes('$') && !p.example).map((p) => p.file)).toEqual([])
  })
})
