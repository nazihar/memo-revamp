/** The editor's global, defined by the script the document server serves (ADR-0037). */
export interface DocsApi {
  DocEditor: new (element: string, config: object) => { destroyEditor: () => void }
}
declare global {
  interface Window {
    DocsAPI?: DocsApi
  }
}

/** Loads the document server's editor script once (the memo's document, the minutes' draft). */
export function loadEditorScript(src: string): Promise<void> {
  const existing = document.querySelector<HTMLScriptElement>(`script[data-editor="${src}"]`)
  if (existing && window.DocsAPI) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.dataset.editor = src
    script.onload = () => {
      resolve()
    }
    script.onerror = () => {
      reject(new Error('editor script'))
    }
    document.head.append(script)
  })
}

/**
 * Opens the editor in place of the element [placeholderId], which the editor script replaces with its frame, and names
 * that frame by the page's heading [labelledBy]: the script gives its frame no name (axe `frame-title`, WCAG 4.1.2;
 * found by the nightly's app sweep with the document server, E10 T5).
 */
export function openDocEditor(
  api: DocsApi,
  placeholderId: string,
  config: object,
  labelledBy: string,
): { destroyEditor: () => void } {
  const holder = document.getElementById(placeholderId)?.parentElement
  const editor = withoutInlineHandlers(() => new api.DocEditor(placeholderId, config))
  holder?.querySelector('iframe')?.setAttribute('aria-labelledby', labelledBy)
  return editor
}

/**
 * Runs [create] without inline event-handler attributes: the editor script sets an empty `onmousewheel` on its frame (a
 * Safari workaround) that our CSP refuses anyway. Skipping it keeps the CSP free of `unsafe-hashes` and the console clean.
 */
export function withoutInlineHandlers<T>(create: () => T): T {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- restored below and only ever called with an element
  const setAttribute = Element.prototype.setAttribute
  Element.prototype.setAttribute = function (this: Element, name: string, value: string) {
    if (!/^on/i.test(name)) setAttribute.call(this, name, value)
  }
  try {
    return create()
  } finally {
    Element.prototype.setAttribute = setAttribute
  }
}
