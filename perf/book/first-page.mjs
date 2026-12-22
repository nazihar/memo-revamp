// Board book first page (Phase 5 E01 T1, research §2): opens each book with the web viewer's PDF.js and range-only
// settings (use-pdf-document.ts: 64 KiB chunks, no auto-fetch, no streaming) over a transport that counts the range
// requests, and renders page 1's operator list. Fails when page 1 needs more than 8 requests or more than 1 MB.
//   node perf/book/first-page.mjs backend/build/book-volume/book-500.pdf backend/build/book-volume/book-1500.pdf
// PDF.js comes from the web app's own dependency (pnpm install first), so the version is the one the viewer pins.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const MAX_REQUESTS = 8
const MAX_BYTES = 1_000_000

const web = createRequire(new URL('../../web/package.json', import.meta.url))
const pdfjs = await import(pathToFileURL(web.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href)
pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(web.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href

async function firstPage(file) {
  const fd = fs.openSync(file, 'r')
  const length = fs.fstatSync(fd).size
  let requests = 0
  let bytes = 0
  const transport = new pdfjs.PDFDataRangeTransport(length, null)
  transport.requestDataRange = (begin, end) => {
    requests++
    bytes += end - begin
    const chunk = Buffer.alloc(end - begin)
    fs.readSync(fd, chunk, 0, end - begin, begin)
    setTimeout(() => transport.onDataRange(begin, new Uint8Array(chunk)), 0)
  }
  try {
    const task = pdfjs.getDocument({
      range: transport,
      length,
      rangeChunkSize: 65536,
      disableAutoFetch: true,
      disableStream: true,
      isEvalSupported: false,
      useWasm: false,
    })
    const doc = await task.promise
    const page = await doc.getPage(1)
    await page.getOperatorList()
    const result = { file, sizeBytes: length, pages: doc.numPages, requests, bytes }
    await task.destroy()
    return result
  } finally {
    fs.closeSync(fd)
  }
}

let failed = false
for (const file of process.argv.slice(2)) {
  const result = await firstPage(file)
  const ok = result.requests <= MAX_REQUESTS && result.bytes <= MAX_BYTES
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${JSON.stringify(result)}`)
  failed ||= !ok
}
if (process.argv.length < 3) {
  console.error('usage: node perf/book/first-page.mjs <book.pdf>...')
  failed = true
}
process.exit(failed ? 1 : 0)
