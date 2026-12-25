import { readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { posix } from 'node:path'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { parts, pick } from './scripts/catalogue-parts.mjs'

/** Security headers shared with the production static server (E03 design §4). */
const securityHeaders = Object.fromEntries(
  Object.entries(
    JSON.parse(readFileSync(new URL('./security-headers.json', import.meta.url), 'utf8')) as Record<string, string>,
  ).filter(([name]) => !name.startsWith('$')),
)

/**
 * Headers on the editor's own responses, as the web container's nginx adds them (`location /office/`): the SPA requires
 * COEP, so the framed editor must answer with it, and only our pages may frame it.
 */
const OFFICE_HEADERS: Record<string, string> = {
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "frame-ancestors 'self'",
}

// The SPA talks to the backend on the same origin (/api); in development and preview Vite proxies to the backend.
// The document editor (ADR-0037) is under /office/ as in production: the full local stack publishes ONLYOFFICE through
// its gateway on 8081. X-Forwarded-Host carries the sub-path, which is how ONLYOFFICE learns its public base URL.
const apiProxy = {
  '/api': { target: process.env.MEMO_API_ORIGIN ?? 'http://localhost:8080', changeOrigin: false },
  '/office': {
    target: process.env.MEMO_OFFICE_ORIGIN ?? 'http://localhost:8081',
    changeOrigin: false,
    ws: true,
    rewrite: (path: string) => path.replace(/^\/office/, ''),
    headers: { 'X-Forwarded-Proto': 'http' },
    configure: (proxy: {
      on: ((
        event: 'proxyReq' | 'proxyReqWs',
        handler: (req: { setHeader: (n: string, v: string) => void; getHeader: (n: string) => unknown }) => void,
      ) => void) &
        ((event: 'proxyRes', handler: (res: { headers: Record<string, unknown> }) => void) => void)
    }) => {
      // Also on the WebSocket: ONLYOFFICE builds the links to the converted document from that connection's headers.
      for (const event of ['proxyReq', 'proxyReqWs'] as const) {
        proxy.on(event, (req) => {
          req.setHeader('X-Forwarded-Host', `${String(req.getHeader('host'))}/office`)
        })
      }
      proxy.on('proxyRes', (res) => {
        for (const [name, value] of Object.entries(OFFICE_HEADERS)) res.headers[name.toLowerCase()] = value
      })
    },
  },
}

/**
 * Document-server APIs no browser needs (ADR-0047): conversion, commands, DocBuilder, the AI proxy, info and the example
 * and welcome pages. The web container's nginx refuses the same paths; this mirrors it for local runs and the E2E stack.
 */
const OFFICE_DENIED =
  /^\/office\/(converter|convertservice\.ashx|docbuilder|coauthoring\/commandservice\.ashx|command|info|example|welcome|ai-proxy)(\/|\?|$)/i

function officeDeny(): Plugin {
  const deny = (req: { url?: string }, res: { statusCode: number; end: () => void }, next: () => void) => {
    if (OFFICE_DENIED.test(req.url ?? '')) {
      res.statusCode = 403
      res.end()
    } else {
      next()
    }
  }
  return {
    name: 'memo-office-deny',
    configureServer(server) {
      server.middlewares.use(deny)
    },
    configurePreviewServer(server) {
      server.middlewares.use(deny)
    },
  }
}

/**
 * The preview's static server answers "not modified" without the security headers, which production's nginx sends then
 * too. WebKit goes by the last answer: it refused PDF.js's worker for a missing COEP on every second page load.
 */
function previewHeaders(): Plugin {
  return {
    name: 'memo-preview-headers',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!/^\/(api|office)(\/|\?|$)/.test(req.url ?? '')) {
          for (const [name, value] of Object.entries(securityHeaders)) res.setHeader(name, value)
        }
        next()
      })
    },
  }
}

/**
 * `messages/<locale>.json?part=<part>` is that part of the catalogue (src/i18n/catalogue-parts.json), so each part is its
 * own chunk. It answers with a JavaScript module (moduleType js), so the JSON handling does not parse it again.
 */
function catalogueParts(): Plugin {
  const LOADERS = 'virtual:memo-catalogue-loaders'
  const messagesDir = fileURLToPath(new URL('./src/i18n/messages/', import.meta.url))
  let locales: string[] = []
  let build = false
  return {
    name: 'memo-catalogue-parts',
    enforce: 'pre',
    configResolved(config) {
      // English needs no catalogue (its messages are in the code); a production build offers no pseudo-locale (NFR P5:
      // the loaders are in the first page's script).
      build = config.command === 'build'
      locales = build && config.mode !== 'e2e' ? ['ar'] : ['ar', 'en-XA', 'xx-LS', 'en-XB']
    },
    resolveId(id) {
      return id === LOADERS ? `\0${LOADERS}` : null
    },
    load(id) {
      if (id === `\0${LOADERS}`) {
        const allParts = ['core', ...Object.keys(parts)]
        const entries = allParts.map((part) => {
          const byLocale = locales.map(
            (locale) =>
              `${JSON.stringify(locale)}: () => import(${JSON.stringify(`${messagesDir}${locale}.json?part=${part}`.replaceAll('\\', '/'))}).then((m) => m.default)`,
          )
          return `${JSON.stringify(part)}: { ${byLocale.join(', ')} }`
        })
        return `export const loaders = { ${entries.join(',\n')} }`
      }
      const [file, query] = id.split('?')
      const part = new URLSearchParams(query).get('part')
      if (!file || !part || !/[\\/]i18n[\\/]messages[\\/][^\\/]+\.json$/.test(file)) return null
      const messages = pick(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>, part)
      return { code: `export default ${JSON.stringify(messages)}`, moduleType: 'js' }
    },
    transform: {
      // The app needs each part's routes only; the prefixes are for the build (the parts' contents), so a build leaves
      // them out of the first page's script.
      filter: { id: /[\\/]i18n[\\/]catalogue-parts\.json$/ },
      handler(code) {
        if (!build) return null
        const definition = JSON.parse(code) as Record<string, { routes?: string[] }>
        const routes = Object.entries(definition)
          .filter(([name]) => !name.startsWith('$'))
          .map(([name, part]) => [name, { routes: part.routes ?? [] }])
        return { code: JSON.stringify(Object.fromEntries(routes)), map: null }
      },
    },
  }
}

/**
 * `import { Bell } from 'lucide-react'` becomes `import Bell from 'lucide-react/dist/esm/icons/bell.mjs'` in the build.
 * Through the package's index every icon looks imported by every module that draws one, so the module graph could not
 * tell which icons a page draws (`firstPageChunks`). Names that are not icons stay on the index.
 */
function lucideIcons(): Plugin {
  const pkg = fileURLToPath(new URL('./node_modules/lucide-react/package.json', import.meta.url))
  const { module } = JSON.parse(readFileSync(pkg, 'utf8')) as { module: string }
  const index = readFileSync(new URL(module, pathToFileURL(pkg)), 'utf8')
  const files = new Map<string, string>()
  for (const [, names = '', file = ''] of index.matchAll(/export \{([^}]*)\} from '\.\/icons\/([\w-]+\.mjs)';/g)) {
    for (const [, name = ''] of names.matchAll(/default as (\w+)/g)) files.set(name, file)
  }
  return {
    name: 'memo-lucide-icons',
    apply: 'build',
    enforce: 'pre',
    transform: {
      filter: { id: /[\\/]src[\\/].*\.tsx?$/, code: 'lucide-react' },
      handler(code, id) {
        const rewritten = code.replace(/import \{([^}]*)\} from 'lucide-react'/g, (statement, specifiers: string) => {
          const icons: string[] = []
          const types: string[] = []
          const rest: string[] = []
          for (const specifier of specifiers
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)) {
            const [imported = '', local = imported] = specifier.split(/\s+as\s+/)
            const file = files.get(imported)
            // A type goes on an `import type`, which leaves nothing behind (`import { type X }` would keep the index).
            if (specifier.startsWith('type ')) types.push(specifier.slice(5))
            else if (file) icons.push(`import ${local} from 'lucide-react/dist/esm/icons/${file}'`)
            else rest.push(specifier)
          }
          if (types.length) icons.push(`import type { ${types.join(', ')} } from 'lucide-react'`)
          if (rest.length) icons.push(`import { ${rest.join(', ')} } from 'lucide-react'`)
          // On the statement's own lines: every line stays where it was, so the source map maps each line to itself.
          return icons.join('; ') + '\n'.repeat(statement.split('\n').length - 1)
        })
        const lines = code.split('\n').length
        const map = {
          version: 3,
          sources: [id],
          sourcesContent: [code],
          names: [],
          mappings: `AAAA${';AACA'.repeat(lines - 1)}`,
        }
        return { code: rewritten, map }
      },
    },
  }
}

/**
 * Modules with many exports, of which a page uses a few, become one module per export in the build (NFR P5), so a
 * page's chunks carry only what it uses; a module is the bundler's smallest unit, so as one module each, every page
 * using one export would load them all:
 * - the generated API client's two big modules (`sdk.gen.ts`, `@tanstack/react-query.gen.ts`, about 600 KB of
 *   source): a page loads the operations it calls;
 * - the texts of features the first pages use a little of (each export one `defineMessages` group, or a function), and
 *   the meetings' helpers that use them.
 * Imports from them are rewritten to `<file>?export=<name>`, which this plugin serves from the file, unchanged on disk:
 * a regeneration needs nothing here. A split file's top-level statements start in the first column (as the generator
 * and Prettier write them) and declare constants, functions and types only: a `let` or a class would not survive the
 * split, and fails the build.
 */
function exportModules(): Plugin {
  const posixPath = (path: string) => path.replaceAll('\\', '/')
  const src = posixPath(fileURLToPath(new URL('./src/', import.meta.url)))
  const generated = `${src}api/generated/`
  const split = new Set([
    `${generated}sdk.gen.ts`,
    `${generated}@tanstack/react-query.gen.ts`,
    ...[
      'notifications/notification-messages',
      'meetings/messages',
      'meetings/replies/messages',
      'meetings/shared',
      'meetings/replies/words',
      'memo/memo-messages',
      'search/search-messages',
      'dashboard/dashboard-messages',
    ].map((name) => `${src}features/${name}.ts`),
  ])
  const files = new Map<string, { imports: string[]; declarations: Map<string, string> }>()

  /** A split file's top-level statements: its imports and its declarations by name (types left out). */
  const parse = (file: string) => {
    let parsed = files.get(file)
    if (parsed) return parsed
    parsed = { imports: [], declarations: new Map() }
    const statements: string[] = []
    let comment = false
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (comment || line.startsWith('/*') || line.startsWith('//')) {
        comment = !line.includes('*/') && !line.startsWith('//')
        continue
      }
      if (/^(import|export|const|let|var|async|function|type|interface|class|enum|declare)\b/.test(line)) {
        statements.push(line)
      } else if (statements.length) statements[statements.length - 1] += `\n${line}`
    }
    for (const statement of statements) {
      const reexport = /^export\s*\{([^}]*)\}\s*from\s*'([^']+)'/.exec(statement)
      if (reexport) {
        const [, names = '', specifier = ''] = reexport
        const from = specifier.startsWith('.') ? posix.join(posix.dirname(file), specifier) : specifier
        for (const one of names
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)) {
          const [, local = one] = one.split(/\s+as\s+/)
          if (!one.startsWith('type ')) parsed.declarations.set(local, `{ ${one} } from '${from}'`)
        }
        continue
      }
      if (/^(export )?(let|var|class|enum|declare)\b|^export (\*|\{|default)/.test(statement)) {
        throw new Error(`${file}: cannot split ${statement.slice(0, 80)}`)
      }
      const name = /^(?:export )?(?:async )?(?:const|function\*?) ([\w$]+)/.exec(statement)?.[1]
      if (statement.startsWith('import')) parsed.imports.push(statement)
      else if (name) parsed.declarations.set(name, statement.replace(/^export\s+/, ''))
    }
    files.set(file, parsed)
    return parsed
  }

  /** The generated file [specifier] names, from [importer], if it is one this plugin splits. */
  const target = (specifier: string, importer: string) => {
    let path: string
    if (specifier.startsWith('@/')) path = src + specifier.slice(2)
    else if (specifier.startsWith('.')) path = posix.join(posix.dirname(posixPath(importer)), specifier)
    else return undefined
    if (!path.endsWith('.ts')) path += '.ts'
    return split.has(path) ? path : undefined
  }

  /**
   * [code]'s imports from a split file, one per operation; with [used], only the names it holds. Types go on an
   * `import type`, which leaves nothing behind. Relative imports of the generated files become absolute: an operation's
   * module is served under its file's name with a query.
   */
  const rewrite = (code: string, importer: string, used?: Set<string>) =>
    code.replace(
      // As Prettier and the generator write them: single spaces.
      /import (type )?\{([^}]*)\} from '([^']+)';?/g,
      (statement, isType: string | undefined, specifiers: string, specifier: string) => {
        const file = target(specifier, importer)
        if (!file && !used) return statement
        if (isType) return used ? '' : statement
        const imports: string[] = []
        const kept: string[] = []
        const types: string[] = []
        for (const one of specifiers
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)) {
          if (one.startsWith('type ')) {
            types.push(one.slice(5))
            continue
          }
          const [imported = '', local = imported] = one.split(/\s+as\s+/)
          if (used && !used.has(local)) continue
          if (file) imports.push(`import { ${one} } from '${file}?export=${imported}'`)
          else kept.push(one)
        }
        if (types.length && !used) imports.push(`import type { ${types.join(', ')} } from '${specifier}'`)
        if (kept.length) {
          const from = specifier.startsWith('.') ? posix.join(posix.dirname(posixPath(importer)), specifier) : specifier
          imports.push(`import { ${kept.join(', ')} } from '${from}'`)
        }
        return imports.join('; ') + '\n'.repeat(statement.split('\n').length - 1)
      },
    )

  return {
    name: 'memo-export-modules',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      const [file = '', query] = id.split('?')
      const name = new URLSearchParams(query).get('export')
      if (!name || !split.has(posixPath(file))) return null
      const { imports, declarations } = parse(posixPath(file))
      const declaration = declarations.get(name)
      if (!declaration) return this.error(`${file} has no ${name}`)
      // The names it uses: its words outside quoted strings (a word too many costs an import, never a wrong result).
      const words = declaration.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''")
      const used = new Set(declaration.startsWith('{') ? [] : words.match(/[A-Za-z_$][\w$]*/g))
      used.delete(name)
      const own = [...used]
        .filter((n) => declarations.has(n))
        .map((n) => `import { ${n} } from '${posixPath(file)}?export=${n}'`)
      const code = [...imports.map((s) => rewrite(s, posixPath(file), used)), ...own, `export ${declaration}`].join(
        '\n',
      )
      return { code, moduleType: 'ts' }
    },
    transform: {
      filter: { id: /[\\/]src[\\/][^?]*\.tsx?(\?|$)/ },
      handler(code, id) {
        if (split.has(posixPath(id.split('?')[0] ?? ''))) return null
        const rewritten = rewrite(code, id.split('?')[0] ?? id)
        if (rewritten === code) return null
        const lines = code.split('\n').length
        const map = {
          version: 3,
          sources: [id],
          sourcesContent: [code],
          names: [],
          mappings: `AAAA${';AACA'.repeat(lines - 1)}`,
        }
        return { code: rewritten, map }
      },
    },
  }
}

/**
 * The first pages' start-up code, found from the module graph (NFR P5, web redesign E11 T5). Each first page is a set of
 * route components; the modules they import statically, at any depth, are what that page needs as it starts. Left to
 * the bundler, those modules spread over dozens of small chunks (one per set of routes sharing them: an icon, a hook, a
 * badge), and each response costs about 0.9 KB of headers. Instead:
 * - what the entry imports, and what both the sign-in page and the signed-in pages need, joins `framework`, which every
 *   page loads;
 * - the rest of the signed-in frame's code is `shell`, Home's own is `home`, and the sign-in card's is `sign-in`;
 * - Home's My meetings card, which loads for people with a meeting coming, is `my-meetings` with its replies.
 * Code loaded lazily (a dialog, a menu's list, a card) stays out: only static imports are followed. Each group takes
 * what the ones before it left.
 */
const START_GROUPS = [
  {
    name: 'shell',
    roots: [
      /[\\/]routes[\\/]_shell\.tsx\?tsr-split=component$/,
      /[\\/]routes[\\/]_shell[\\/]_signedIn\.tsx\?tsr-split=component$/,
      // Loaded once signed in, so on every signed-in first page: two more scripts if it were left to itself.
      /[\\/]src[\\/]features[\\/]search[\\/]SearchButton\.tsx$/,
    ],
  },
  { name: 'home', roots: [/[\\/]routes[\\/]_shell[\\/]_signedIn[\\/]index\.tsx\?tsr-split=component$/] },
  {
    name: 'sign-in',
    roots: [
      /[\\/]routes[\\/]_auth\.tsx\?tsr-split=component$/,
      /[\\/]routes[\\/]_auth[\\/]login\.tsx\?tsr-split=component$/,
    ],
  },
  { name: 'my-meetings', roots: [/[\\/]src[\\/]features[\\/]meetings[\\/]MyMeetings\.tsx$/] },
] as const

/** The libraries every page needs, one chunk. Icons are not among them: each goes with the code that draws it. */
const FRAMEWORK =
  /node_modules[\\/]((react|react-dom|scheduler|use-sync-external-store|@tanstack[\\/](react-router|router-core|history|store|react-store|query-core|react-query)|react-intl|@formatjs[\\/][^\\/]+|intl-messageformat|tailwind-merge|clsx|class-variance-authority)[\\/]|lucide-react[\\/]dist[\\/]esm[\\/]((createLucideIcon|Icon|context|defaultAttributes)\.mjs|shared[\\/]))/

/** One lucide icon's module, as `lucideIcons` imports it. */
const LUCIDE_ICON = /lucide-react[\\/]dist[\\/]esm[\\/]icons[\\/]/

function firstPageChunks() {
  const entry = new Set<string>()
  const reach = new Map<string, Set<string>>(START_GROUPS.map((group) => [group.name, new Set<string>()]))
  const reaches = (name: string, id: string) => reach.get(name)?.has(id) === true
  const plugin: Plugin = {
    name: 'memo-first-page-chunks',
    apply: 'build',
    buildEnd() {
      const walk = (into: Set<string>, roots: string[]) => {
        const stack = [...roots]
        while (stack.length) {
          const id = stack.pop()
          if (id === undefined || into.has(id)) continue
          into.add(id)
          stack.push(...(this.getModuleInfo(id)?.importedIds ?? []))
        }
      }
      const ids = [...this.getModuleIds()]
      walk(
        entry,
        ids.filter((id) => this.getModuleInfo(id)?.isEntry),
      )
      for (const group of START_GROUPS) {
        walk(
          reach.get(group.name) ?? new Set(),
          ids.filter((id) => group.roots.some((root) => root.test(id))),
        )
      }
    },
  }
  /**
   * Our own script modules. A library's modules join a group as the dependencies of ours (the groups' default
   * `includeDependenciesRecursively`), which follows what is really used: following a library's index from here would
   * take every part it re-exports (each part of the toast, say) into the group.
   */
  const own = (id: string) => /[\\/]src[\\/]/.test(id) && !/node_modules|\.css(\?|$)/.test(id)
  const started = (id: string) => entry.has(id) && !/[\\/]src[\\/]main\.tsx$/.test(id)
  const both = (id: string) => reaches('sign-in', id) && (reaches('shell', id) || reaches('home', id))
  const groups = [
    {
      name: 'framework',
      // An icon both the sign-in page and the signed-in pages draw (the "Not done" alert's) goes here too: in either
      // group, the other page would load that group's whole chunk for it.
      test: (id: string) =>
        FRAMEWORK.test(id) || (own(id) && (started(id) || both(id))) || (LUCIDE_ICON.test(id) && both(id)),
      priority: 20,
    },
    ...START_GROUPS.map((group, i) => ({
      name: group.name,
      test: (id: string) => own(id) && reaches(group.name, id),
      priority: 6 - i,
    })),
  ]
  /** Whether a first page loads [id] as it starts. */
  const atStart = (id: string) => entry.has(id) || [...reach.values()].some((ids) => ids.has(id))
  return { plugin, groups, atStart }
}

const firstPage = firstPageChunks()

/** Base UI's shared helpers, which its parts import from each other. */
const BASE_UI_SHARED =
  /node_modules[\\/](@base-ui[\\/](utils[\\/]|react[\\/]((utils|direction-provider|csp-provider|merge-props|use-render)[\\/]|internals[\\/]useBaseUiId\.mjs))|@floating-ui[\\/]utils[\\/])/

export default defineConfig({
  plugins: [
    officeDeny(),
    previewHeaders(),
    catalogueParts(),
    lucideIcons(),
    exportModules(),
    firstPage.plugin,
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    // host.docker.internal: the Linux Playwright container used for visual baselines (e2e/update-visual-baselines.sh).
    // .localhost: tenant hosts and the operator console (admin.localhost) in the E07 journeys.
    allowedHosts: ['localhost', '.localhost', 'host.docker.internal'],
    strictPort: true,
    proxy: apiProxy,
    headers: securityHeaders,
  },
  build: {
    // Maps for local debugging only: bundles do not reference them, and images leave them out (.dockerignore).
    sourcemap: 'hidden',
    // Fonts are never inlined as data: URIs: the CSP allows fonts from the app origin only (font-src 'self').
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    // Every response carries about 0.9 KB of headers, the security headers included, which Lighthouse counts against
    // NFR P5: left to the bundler, Home loaded 81 scripts, most under 1.5 KB (a router hook, an icon, a Base UI helper).
    // Each first page loads a few chunks instead (`firstPageChunks`); `e2e/budget/first-page.spec.ts` keeps it there.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            ...firstPage.groups,
            // The API operations no first page calls (`exportModules`), one chunk: below the first pages' groups, which
            // take the ones they call.
            { name: 'api', test: /[\\/]src[\\/]api[\\/]/, priority: 2 },
            // Base UI's helpers that the first pages use, with the id hook every Base UI part uses, which the sign-in page
            // and the frame both need: in the frame's chunk, the sign-in page would load that whole chunk for it.
            { name: 'base-ui', test: (id: string) => BASE_UI_SHARED.test(id) && firstPage.atStart(id), priority: 15 },
            // The rest (the popups' helpers), one chunk for the dialogs and menus that load later.
            { name: 'base-ui-popups', test: BASE_UI_SHARED, priority: 1 },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // The app sweep's route list is checked against the route files (e2e/routes.test.ts, redesign E10 T2).
    include: ['src/**/*.test.{ts,tsx}', 'e2e/**/*.test.ts'],
    restoreMocks: true,
    css: false,
    // The first test of a file that renders the route tree loads every route's module; with one worker per core that
    // took more than the default 5 s on a loaded 14-core machine (E05 T7), failing tests at random.
    testTimeout: 15_000,
    // On CI a worker per core. Vitest's default leaves one core to its main process; on a two-core runner that ran one
    // test file at a time (10 to 15 minutes, PR #405). CI also splits the files over four jobs. Elsewhere 30% of the
    // cores (4 of 14): the development machine is shared by up to three builders, and a worker per core there left
    // screen tests waiting more than 10 s for their first page (14 to 61 failures a run; 4 workers ran clean).
    maxWorkers: process.env.CI ? availableParallelism() : '30%',
  },
})
