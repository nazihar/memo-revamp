// The app's icons are lucide's, the set the web uses (ISC licence), as Android vector drawables.
// Run from the repo root after `pnpm install`: node mobile/android/tools/icons.mjs
import { readdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const names = [
  'archive', 'arrow-down-to-line', 'arrow-left', 'bell', 'camera-off', 'check', 'chevron-right', 'circle-arrow-up',
  'circle-check', 'circle-dot', 'circle-x', 'clock', 'ellipsis-vertical', 'file-clock', 'file-spreadsheet', 'file-text',
  'fingerprint-pattern', 'forward', 'globe', 'hand', 'image', 'inbox', 'lock', 'log-out', 'message-circle-question-mark',
  'message-square-text', 'messages-square', 'paperclip', 'qr-code', 'refresh-cw', 'reply', 'search', 'search-x', 'shield-check',
  'signature', 'smartphone', 'triangle-alert', 'undo-2', 'user', 'user-check', 'users', 'wifi-off', 'x',
]
const mirrored = new Set(['arrow-left', 'chevron-right', 'forward', 'reply', 'undo-2', 'log-out'])
const icons = resolve('web/node_modules/lucide-react/dist/esm/icons')
const target = resolve('mobile/android/src/main/res/drawable')

const n = Number
const round = (x, y, rx, ry) => `M${x - rx},${y}a${rx},${ry} 0 1,0 ${2 * rx},0a${rx},${ry} 0 1,0 ${-2 * rx},0`
const through = (points) => `M${points.match(/[^\s,]+[\s,]+[^\s,]+/g).join('L')}`
const paths = {
  path: (a) => a.d,
  circle: (a) => round(n(a.cx), n(a.cy), n(a.r), n(a.r)),
  line: (a) => `M${a.x1},${a.y1}L${a.x2},${a.y2}`,
  polyline: (a) => through(a.points),
  polygon: (a) => `${through(a.points)}z`,
  rect: ({ x = 0, y = 0, width, height, rx, ry }) => {
    const [w, h, r] = [n(width), n(height), n(rx ?? ry ?? 0)]
    const c = (dx, dy) => (r ? `a${r},${r} 0 0,1 ${dx},${dy}` : '')
    return `M${n(x) + r},${y}h${w - 2 * r}${c(r, r)}v${h - 2 * r}${c(-r, r)}h${2 * r - w}${c(-r, -r)}v${2 * r - h}${c(r, -r)}z`
  },
}

for (const old of readdirSync(target).filter((f) => f.startsWith('ic_'))) rmSync(resolve(target, old))
for (const name of names) {
  const { __iconData } = await import(pathToFileURL(`${icons}/${name}.mjs`))
  const shapes = __iconData.node.map(([kind, a]) => {
    if (!paths[kind]) throw new Error(`${name}: no rule for <${kind}>`)
    return `    <path
        android:pathData="${paths[kind](a)}"
        android:strokeWidth="2"
        android:strokeColor="#000000"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />`
  })
  writeFileSync(
    resolve(target, `ic_${name.replaceAll('-', '_')}.xml`),
    `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"${mirrored.has(name) ? '\n    android:autoMirrored="true"' : ''}
    android:viewportWidth="24"
    android:viewportHeight="24">
${shapes.join('\n')}
</vector>
`,
  )
}
