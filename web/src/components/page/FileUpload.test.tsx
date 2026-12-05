import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/render'
import { FileUpload } from './FileUpload'

/** Stands in for XMLHttpRequest, so the test sends the upload's progress and its answer itself. */
class FakeXhr {
  static sent: FakeXhr[] = []
  url = ''
  headers: Record<string, string> = {}
  withCredentials = false
  status = 0
  responseText = ''
  upload: { onprogress: ((e: Partial<ProgressEvent>) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  open(_method: string, url: string) {
    this.url = url
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  send() {
    FakeXhr.sent.push(this)
  }
}

const realXhr = globalThis.XMLHttpRequest

afterEach(() => {
  // Not vi.unstubAllGlobals: the test setup stubs matchMedia for every test.
  vi.stubGlobal('XMLHttpRequest', realXhr)
  FakeXhr.sent = []
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
})

describe('file upload with progress (redesign E05 T17)', () => {
  it('says how much has been sent, then hands back the uploaded file', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    document.cookie = 'XSRF-TOKEN=t0ken'
    const onUploaded = vi.fn()
    renderWithProviders(
      <FileUpload
        label="Add an attachment"
        purpose="memo.attachment"
        owner="m1"
        accept=".pdf"
        maxBytes={1024}
        progress
        onUploaded={onUploaded}
      />,
    )

    await user.upload(screen.getByLabelText('Add an attachment'), new File(['%PDF-1.7'], 'quote.pdf'))
    await waitFor(() => {
      expect(FakeXhr.sent).toHaveLength(1)
    })
    const xhr = FakeXhr.sent[0]!
    expect(xhr.url).toBe('/api/v1/files?purpose=memo.attachment&owner=m1')
    expect(xhr.headers).toMatchObject({ 'X-XSRF-TOKEN': 't0ken', 'Content-Type': 'application/octet-stream' })
    expect(screen.getByRole('status')).toHaveTextContent('Uploading · 0%')

    act(() => {
      xhr.upload.onprogress?.({ lengthComputable: true, loaded: 62, total: 100 })
    })
    expect(screen.getByRole('status')).toHaveTextContent('Uploading · 62%')
    // All sent: the server still scans and inspects it.
    act(() => {
      xhr.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 })
    })
    expect(screen.getByRole('status')).toHaveTextContent('Uploading and checking…')

    act(() => {
      xhr.status = 201
      xhr.responseText = JSON.stringify({ fileId: 'f1', versionId: 'v1' })
      xhr.onload?.()
    })
    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalledWith({ fileId: 'f1', versionId: 'v1' })
    })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('says why the server refused the file', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    document.cookie = 'XSRF-TOKEN=t0ken'
    renderWithProviders(
      <FileUpload
        label="Add an attachment"
        purpose="memo.attachment"
        accept=".pdf"
        maxBytes={1024}
        progress
        onUploaded={vi.fn()}
      />,
    )

    await user.upload(screen.getByLabelText('Add an attachment'), new File(['x'], 'quote.pdf'))
    await waitFor(() => {
      expect(FakeXhr.sent).toHaveLength(1)
    })
    act(() => {
      const xhr = FakeXhr.sent[0]!
      xhr.status = 422
      xhr.responseText = JSON.stringify({
        type: 'about:blank',
        title: 'Refused',
        status: 422,
        detail: 'A virus was found.',
      })
      xhr.onload?.()
    })
    expect(await screen.findByText('A virus was found.')).toBeInTheDocument()
  })
})
