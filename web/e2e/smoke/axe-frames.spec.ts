import { axeOn, expect, insideFrame, test } from '../fixtures'
import { stopsInMain } from '../focus'
import { EDITOR_FRAME } from '../routes'

/**
 * The sweep's third-party frame (E10 T1, `embedded` in `e2e/routes.ts`): the document server's editor is checked as a
 * frame, by its title, and what is inside it is left out of axe and of the keyboard pass. The PR stack has no document
 * server, so this checks the selectors on a page of its own with a frame named as the editor script names its frame,
 * holding the kind of markup the nightly found there (a nameless button, a list item outside a list).
 */
const EDITOR_INSIDE = '<ul><li>Home</li></ul><li>Insert</li><button><svg></svg></button><input>'

function pageWith(frameTitle: string | undefined): string {
  const title = frameTitle ? ` title="${frameTitle}"` : ''
  return `<!doctype html><html lang="en"><head><title>Document</title></head><body>
    <a href="#main">Skip to main content</a>
    <main id="main" tabindex="-1"><h1>Reading the memo</h1><button>Download</button>
      <iframe name="frameEditor"${title} srcdoc='<!doctype html><html lang="en"><body>${EDITOR_INSIDE}</body></html>'></iframe>
    </main></body></html>`
}

async function violations(page: Parameters<typeof axeOn>[0], leaveOut: Parameters<typeof axeOn>[1]) {
  const results = await axeOn(page, leaveOut).analyze()
  return results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)
}

test('what is inside the editor frame is left out of axe; the frame itself is still checked', async ({ page }) => {
  await page.setContent(pageWith('Document editor'))
  await expect(page.frameLocator(EDITOR_FRAME).getByRole('button')).toHaveCount(1)
  // Checked whole, the frame's insides fail, as on the nightly.
  expect(await violations(page, [])).toEqual(expect.arrayContaining(['button-name', 'listitem']))
  // With its insides left out, nothing is left.
  expect(await violations(page, [insideFrame(EDITOR_FRAME)])).toEqual([])

  // An untitled frame is still reported: the frame element is ours.
  await page.setContent(pageWith(undefined))
  await expect(page.frameLocator(EDITOR_FRAME).getByRole('button')).toHaveCount(1)
  expect(await violations(page, [insideFrame(EDITOR_FRAME)])).toEqual(['frame-title'])
})

test('the keyboard pass stops at the editor frame', async ({ page }) => {
  await page.setContent(pageWith('Document editor'))
  await expect(page.frameLocator(EDITOR_FRAME).getByRole('button')).toHaveCount(1)
  const stops = await stopsInMain(page, 20, EDITOR_FRAME)
  expect(stops.map((s) => s.name)).toEqual(['Download'])
})
