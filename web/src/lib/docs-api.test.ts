import { describe, expect, it } from 'vitest'
import { titleEditorFrame } from './docs-api'

/** The editor script replaces its placeholder with an untitled frame (`frameEditor`), as the document server's does. */
function editorScript(host: HTMLElement) {
  const frame = document.createElement('iframe')
  frame.name = 'frameEditor'
  host.querySelector('#placeholder')?.replaceWith(frame)
  return frame
}

describe('titleEditorFrame (E10 T1)', () => {
  it('names a frame that is already there', () => {
    const host = document.createElement('div')
    host.innerHTML = '<div id="placeholder"></div>'
    const frame = editorScript(host)
    titleEditorFrame(host, 'Document editor')
    expect(frame.title).toBe('Document editor')
  })

  it('names the frame when the script adds it later, then stops watching', async () => {
    const host = document.createElement('div')
    host.innerHTML = '<div id="placeholder"></div>'
    titleEditorFrame(host, 'محرر المستند')
    const frame = editorScript(host)
    await Promise.resolve()
    expect(frame.title).toBe('محرر المستند')
    // A second frame (the editor opened again) is not watched for.
    const again = document.createElement('iframe')
    host.append(again)
    await Promise.resolve()
    expect(again.title).toBe('')
  })

  it('stops watching when the page leaves before the frame comes', async () => {
    const host = document.createElement('div')
    const stop = titleEditorFrame(host, 'Document editor')
    stop()
    const frame = document.createElement('iframe')
    host.append(frame)
    await Promise.resolve()
    expect(frame.title).toBe('')
  })
})
