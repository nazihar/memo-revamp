/**
 * Saves [text] as a plain-text file called [name] in the browser's downloads (redesign E06 T1, design §3.2): "Download
 * as text" for recovery codes. A Blob, a click on an `<a download>` and the object URL revoked at once, so nothing is
 * kept by the page or the browser's storage (E06 threat model). It reads nothing of the organisation (the operator
 * console uses it too).
 */
export function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
  } finally {
    URL.revokeObjectURL(url)
  }
}
