// Shared pieces for the feature-update boards (items 30, 10 + 2, 11 + 12). Pictures only, no app code.
// Run from the repo root after `pnpm install`: node docs/design/web-ui/feature-updates/<set>.mjs <output folder> [board name]
import { readFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const web = resolve(here, '../../../../web')
const icons = resolve(web, 'node_modules/lucide-react/dist/esm/icons')
const font = readFileSync(resolve(web, 'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2')).toString('base64')
const fontExt = readFileSync(resolve(web, 'node_modules/@fontsource-variable/geist/files/geist-latin-ext-wght-normal.woff2')).toString('base64')
const tokens = readFileSync(resolve(here, '../tools/tokens.css'), 'utf8').split('\n')[0].replace('.th{', ':root{')

const cache = {}
export async function loadIcons(names) {
  for (const n of names) {
    const { __iconData } = await import(pathToFileURL(`${icons}/${n}.mjs`))
    if (!__iconData) throw new Error(`${n} is an old name: ${readFileSync(`${icons}/${n}.mjs`, 'utf8').slice(-120)}`)
    cache[n] = __iconData.node.map(([t, { key: _key, ...a }]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')
  }
}
export const ic = (n, s = 16, extra = '') => {
  if (!cache[n]) throw new Error(`icon ${n} not loaded`)
  return `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${cache[n]}</svg>`
}
// size: '' = 32 (page), sm = 28 (row, small card), lg = 36 (dialog, memo decision), touch = 44 (phone, tablet)
export const btn = (label, { v = 'outline', size = '', icon, end, cls = '', style = '' } = {}) =>
  `<span class="btn ${v} ${size} ${cls}" style="${style}">${icon ? ic(icon, size === 'touch' ? 18 : 15) : ''}${label}${end ? ic(end, 14) : ''}</span>`
export const ib = (icon, { size = '', on = false, v = '' } = {}) => `<span class="ib ${size} ${on ? 'on' : ''} ${v}">${ic(icon, size === 'touch' ? 20 : 16)}</span>`
export const badge = (label, tone = 'neutral', icon) => `<span class="badge ${tone}">${icon ? ic(icon, 12) : ''}${label}</span>`
export const field = (label, value, { h = '', ph = false, hint = '', size = '', focus = false } = {}) =>
  `<div class="field"><label>${label}</label><div class="input ${size} ${focus ? 'focus' : ''}" style="${h ? `min-height:${h}px;align-items:flex-start;padding-top:8px` : ''}">${ph ? `<span class="mut">${value}</span>` : value}</div>${hint ? `<p class="hint">${hint}</p>` : ''}</div>`
export const pin = (n) => `<span class="pin">${n}</span>`
export const notes = (list, cols = 3, w = 1360) => `<div class="notes" style="width:${w}px;grid-template-columns:repeat(${cols},1fr)">${list.map((t, i) => `<div>${pin(i + 1)}<p>${t}</p></div>`).join('')}</div>`
export const lines = (ws, c = '#e5e7eb') => ws.map((w) => `<i class="ln" style="width:${w}%;background:${c}"></i>`).join('')

const NAV = [
  ['Your work', [['Home', 'house'], ['Memos', 'inbox', 5], ['Meetings', 'calendar-days'], ['Actions', 'list-checks', 2]]],
  ['Look up', [['Committees', 'users'], ['Decisions', 'gavel'], ['Organisation', 'network']]],
  ['Reports', [['Committee reports', 'chart-column']]],
]
export const shellIcons = ['house', 'inbox', 'calendar-days', 'list-checks', 'users', 'gavel', 'network', 'chart-column', 'panel-left', 'search', 'bell', 'chevron-down', 'chevron-left', 'chevron-right', 'x', 'check', 'plus', 'ellipsis', 'arrow-left']
export const shell = (active, body, who = ['FR', 'Farhana Rahman']) => `<div class="app"><aside><div class="org"><b class="logo">N</b><div><strong>[Organisation name]</strong><small>Memo &amp; Meetings</small></div></div>
${NAV.map(([g, es]) => `<h6>${g}</h6>${es.map(([l, i, c]) => `<div class="nav ${l === active ? 'on' : ''}">${ic(i)}${l}${c ? `<em>${c}</em>` : ''}</div>`).join('')}`).join('')}</aside>
<main><div class="top">${ic('panel-left')}<span class="srch">${ic('search', 14)}Search memos…</span><span class="grow"></span>${ic('bell')}<b class="av">${who[0]}</b><span class="nm">${who[1]}</span>${ic('chevron-down', 14)}</div><div class="page">${body}</div></main></div>`
export const phone = (body, { title = '', back = true, foot = '', h = 760, sheet = '', head = '' } = {}) => `<div class="ph" style="height:${h}px">${head || (title ? `<div class="phtop">${back ? ib('arrow-left', { size: 'touch' }) : ''}<strong>${title}</strong></div>` : '')}<div class="phbody">${body}</div>${foot ? `<div class="phfoot">${foot}</div>` : ''}${sheet ? `<div class="scrim"></div><div class="sheet">${sheet}</div>` : ''}</div>`
export const cap = (t, s, inner, w = 390) => `<figure style="width:${w}px"><figcaption><b>${t}</b><span>${s}</span></figcaption>${inner}</figure>`

const css = `
@font-face{font-family:G;src:url(data:font/woff2;base64,${fontExt}) format('woff2');font-weight:100 900;unicode-range:U+0100-02BA,U+1E00-1E9F}
@font-face{font-family:G;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900}
${tokens}
*{box-sizing:border-box}body{margin:0;background:#fff;color:var(--fg);font:14px/20px G,'DejaVu Sans',sans-serif;-webkit-font-smoothing:antialiased}
p,h1,h2,h3,h4,h6,figure{margin:0}.ic{flex:none}.mut{color:#6d6d6d}.grow{flex:1}.row{display:flex;align-items:center;gap:8px}.col{display:flex;flex-direction:column}.sp{justify-content:space-between}
.board{padding:36px 40px 40px;display:inline-block}.board>h1{font-size:26px;line-height:34px;font-weight:650;letter-spacing:-.01em}.board>.sub{font-size:15px;line-height:22px;color:#525252;margin-top:4px;max-width:900px}
.board>*+.frame,.board>*+.phones,.board>*+section{margin-top:22px}.board h2{font-size:18px;line-height:26px;font-weight:650;margin-top:30px}.board h2+.sub2{color:#525252;margin-top:2px;margin-bottom:14px}
.frame{border:1px solid var(--border-strong);border-radius:14px;overflow:hidden;background:#fff}
.app{display:flex;min-height:100%}aside{width:216px;flex:none;background:var(--subtle);border-right:1px solid var(--border);padding:14px 8px}.org{display:flex;gap:9px;align-items:center;padding:0 8px 6px}.org strong{display:block;font-size:13px;line-height:17px}.org small{color:#6d6d6d;font-size:11.5px;display:block;line-height:15px}.logo{width:30px;height:30px;border-radius:8px;background:#171717;color:#fff;display:grid;place-items:center;font-size:13px}
aside h6{font-size:12px;font-weight:500;color:#6d6d6d;padding:14px 8px 5px}.nav{display:flex;align-items:center;gap:9px;height:32px;padding:0 8px;border-radius:7px;font-weight:450}.nav.on{background:var(--active);font-weight:550}.nav em{margin-left:auto;font-style:normal;font-size:12px;color:#525252}
main{flex:1;min-width:0}.top{height:48px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:14px;padding:0 24px}.srch{display:flex;gap:8px;align-items:center;color:#6d6d6d;border:1px solid var(--border);height:32px;border-radius:8px;padding:0 10px;width:260px}.av{width:28px;height:28px;border-radius:99px;background:var(--chip);font-size:11px;display:grid;place-items:center}.nm{font-weight:500;font-size:13px;margin-left:-6px}
.page{padding:20px 24px 28px}.crumb{display:flex;align-items:center;gap:5px;color:#6d6d6d;font-size:13px;margin-bottom:8px}.page h1,.pt{font-size:20px;line-height:28px;font-weight:650;letter-spacing:-.005em}.meta{color:#6d6d6d;font-size:13px;margin-top:3px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--border-strong);background:#fff;font-size:13px;line-height:18px;font-weight:520;white-space:nowrap;color:var(--fg)}
.btn.sm{height:28px;padding:0 9px;font-size:12.5px;gap:5px}.btn.lg{height:36px;padding:0 14px;font-size:14px}.btn.touch{height:44px;padding:0 15px;font-size:15px}.btn.primary{background:#171717;color:#fafafa;border-color:#171717}.btn.approve{background:#15803d;border-color:#15803d;color:#fff}.btn.danger{color:var(--danger-fg);border-color:var(--danger-border)}.btn.warn{color:var(--warn-fg);border-color:var(--warn-border);background:var(--warn-bg)}.btn.on{background:var(--chip);border-color:#a3a3a3}.btn.off{color:#8a8a8a;background:#f5f5f5;border-color:var(--border)}.btn.full{width:100%}
.ib{width:32px;height:32px;border-radius:8px;display:inline-grid;place-items:center;flex:none}.ib.touch{width:44px;height:44px}.ib.sm{width:28px;height:28px}.ib.on{background:var(--chip)}.ib.outline{border:1px solid var(--border-strong)}
.badge{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 7px;border-radius:6px;font-size:12px;font-weight:520;border:1px solid var(--border);background:#f5f5f5;color:#171717;white-space:nowrap}.badge.warn{background:var(--warn-bg);border-color:var(--warn-border);color:var(--warn-fg)}.badge.ok{background:var(--ok-bg);border-color:var(--ok-border);color:var(--ok-fg)}.badge.info{background:var(--info-bg);border-color:#bfdbfe;color:var(--info-fg)}.badge.danger{background:var(--danger-bg);border-color:var(--danger-border);color:var(--danger-fg)}.badge.now{background:#1d4ed8;border-color:#1d4ed8;color:#fff}
.card{border:1px solid var(--border);border-radius:10px;background:#fff}.field{display:flex;flex-direction:column;gap:5px}.field label,.lab{font-size:13px;font-weight:550}.input{border:1px solid var(--border-strong);border-radius:8px;min-height:34px;padding:0 10px;display:flex;align-items:center;gap:6px;font-size:13.5px;background:#fff}.input.touch{min-height:44px;font-size:16px;padding:0 12px}.input.focus{border-color:#1d4ed8;box-shadow:0 0 0 1px #1d4ed8}.hint{font-size:12.5px;line-height:17px;color:#6d6d6d}
.drop{border:1px dashed #a3a3a3;border-radius:8px;padding:11px;text-align:center;font-size:13px;color:#525252;background:var(--subtle)}u{text-underline-offset:3px}
.pin{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:99px;background:#be185d;color:#fff;font-size:12px;font-weight:650;flex:none;vertical-align:middle}.notes{display:grid;gap:12px 28px;margin-top:18px}.notes>div{display:flex;gap:9px}.notes p{font-size:15px;line-height:21px;color:#262626}
.phones{display:flex;gap:32px;align-items:flex-start}figcaption{margin-bottom:12px;min-height:66px}figcaption b{display:block;font-size:17px;line-height:24px}figcaption span{color:#525252;font-size:14.5px;line-height:20px;display:block}
.ph{border:1px solid #a3a3a3;border-radius:26px;overflow:hidden;display:flex;flex-direction:column;position:relative;background:#fff;font-size:15px;line-height:21px}.phtop{display:flex;align-items:center;gap:4px;padding:8px 12px 8px 6px;border-bottom:1px solid var(--border);min-height:58px}.phtop strong{font-size:16px;font-weight:620;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.phbody{flex:1;overflow:hidden}.phfoot{border-top:1px solid var(--border);padding:10px 14px 16px;display:flex;gap:8px;background:#fff}
.scrim{position:absolute;inset:0;background:rgba(0,0,0,.35)}.sheet{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:18px 18px 0 0;padding:16px 16px 20px}
.ln{display:block;height:7px;border-radius:3px;margin-bottom:9px}
`
let browser
export async function render(out, name, title, sub, body, extra = '') {
  if (process.argv[3] && !name.includes(process.argv[3])) return
  const { chromium } = createRequire(import.meta.url)('playwright')
  browser ??= await chromium.launch()
  const p = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 2 })
  await p.setContent(`<!doctype html><meta charset=utf-8><style>${css}${extra}</style><div class="board"><h1>${title}</h1><p class="sub">${sub}</p>${body}</div>`)
  await p.evaluate(() => document.fonts.ready)
  // Text cut off or spilling out of its box is a drawing mistake: say so.
  const bad = await p.evaluate(() => [...document.querySelectorAll('.btn,.badge,.input,.nav,.phtop strong,.phfoot,.phbody,.frame')].filter((e) => e.scrollWidth > e.clientWidth + 1 || (e.matches('.phbody') && !e.dataset.cut && e.scrollHeight > e.clientHeight + 2)).map((e) => `${e.className}: ${e.textContent.slice(0, 50)}`))
  if (bad.length) console.log(name, 'OVERFLOW', bad)
  mkdirSync(out, { recursive: true })
  await (await p.$('.board')).screenshot({ path: `${out}/${name}.png` })
  await p.close()
  console.log('drew', name)
}
export const done = () => browser?.close()
