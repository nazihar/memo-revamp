import { Upload } from 'lucide-react'
import { useId, useState, type DragEvent } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { reportNetworkFailure } from '@/api/connection'
import { csrfFetch, csrfToken, CSRF_COOKIE, CSRF_HEADER, isProblem, readCookie } from '@/api/http'
import { cn } from '@/lib/utils'
import { newIdempotencyKey } from '@/lib/idempotency'

const messages = defineMessages({
  drop: { id: 'upload.dropHint', defaultMessage: 'Choose a file, or drop it on this area.' },
  uploading: { id: 'upload.uploading', defaultMessage: 'Uploading and checking…' },
  rejected: { id: 'upload.rejected', defaultMessage: 'This file was refused.' },
  tooLarge: { id: 'upload.tooLarge', defaultMessage: 'This file is too large.' },
  failed: { id: 'upload.failed', defaultMessage: 'The upload did not work. Try again.' },
})

const progressMessages = defineMessages<{ progress: { percent: number } }>({
  progress: { id: 'upload.progress', defaultMessage: 'Uploading · {percent, number}%' },
})

interface Answer {
  ok: boolean
  status: number
  body: unknown
}

/** One POST through XMLHttpRequest, whose upload reports progress (fetch cannot), with the CSRF header. */
function post(url: string, headers: Record<string, string>, file: File, onProgress: (percent: number) => void) {
  return new Promise<Answer>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.withCredentials = true
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(Math.min(100, Math.round((e.loaded * 100) / e.total)))
    }
    xhr.onload = () => {
      let body: unknown
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        body = undefined
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, body })
    }
    xhr.onerror = () => {
      reportNetworkFailure()
      reject(new Error('The upload did not reach the server.'))
    }
    xhr.send(file)
  })
}

/** [post] with the CSRF token, sent once more with a new token when the first was replaced meanwhile (as `csrfFetch`). */
async function postWithProgress(
  url: string,
  headers: Record<string, string>,
  file: File,
  onProgress: (percent: number) => void,
): Promise<Answer> {
  const sent = await csrfToken()
  const answer = await post(url, { ...headers, [CSRF_HEADER]: sent }, file, onProgress)
  const current = readCookie(CSRF_COOKIE)
  if (answer.status !== 403 || !current || decodeURIComponent(current) === sent) return answer
  return post(url, { ...headers, [CSRF_HEADER]: decodeURIComponent(current) }, file, onProgress)
}

export interface Uploaded {
  fileId: string
  versionId: string
}

/**
 * A single-file upload (ADR-0029) for a declared purpose: a native file input (keyboard and screen readers as usual) in a
 * drop area. The server scans, inspects and encrypts the file before it answers; refusals come back with a reason.
 */
export function FileUpload({
  label,
  hint,
  purpose,
  owner,
  accept,
  maxBytes,
  version,
  progress = false,
  onUploaded,
}: {
  label: string
  hint?: string
  purpose: string
  owner?: string
  accept: string
  maxBytes: number
  /** Upload a new version of this file instead of a new file; [fileVersion] is its current ETag version. */
  version?: { fileId: string; fileVersion: number }
  /** Show how much has been sent ("Uploading · 62%"): the file goes through XMLHttpRequest, whose upload reports it. */
  progress?: boolean
  onUploaded: (uploaded: Uploaded) => void
}) {
  const intl = useIntl()
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [dragging, setDragging] = useState(false)
  const [percent, setPercent] = useState<number>()

  const send = async (file: File) => {
    setError(undefined)
    if (file.size > maxBytes) {
      setError(intl.formatMessage(messages.tooLarge))
      return
    }
    setBusy(true)
    try {
      const query = new URLSearchParams({ purpose, ...(owner ? { owner } : {}) })
      const url = version ? `/api/v1/files/${version.fileId}/versions` : `/api/v1/files?${query.toString()}`
      const headers: Record<string, string> = {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        'Idempotency-Key': newIdempotencyKey(),
        ...(version ? { 'If-Match': `"${version.fileVersion}"` } : {}),
      }
      let response: Answer
      if (progress) {
        setPercent(0)
        response = await postWithProgress(url, headers, file, setPercent)
      } else {
        const answer = await csrfFetch(url, { method: 'POST', credentials: 'same-origin', headers, body: file })
        response = { ok: answer.ok, status: answer.status, body: await answer.json().catch(() => undefined) }
      }
      const body = response.body
      if (!response.ok) {
        const detail = isProblem(body) ? body.detail : undefined
        setError(detail ?? intl.formatMessage(response.status < 500 ? messages.rejected : messages.failed))
        return
      }
      onUploaded(body as Uploaded)
    } catch {
      setError(intl.formatMessage(messages.failed))
    } finally {
      setBusy(false)
      setPercent(undefined)
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files.item(0)
    if (file) void send(file)
  }

  return (
    // min-w-0 and the input's w-full: the browser's file input is about 316 px wide on its own, which made a phone at
    // 400 % zoom (320 px) scroll sideways (redesign E05 T20).
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => {
          setDragging(false)
        }}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-start gap-2 rounded-md border border-dashed p-4',
          dragging ? 'border-primary bg-accent' : 'border-input',
        )}
      >
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <Upload aria-hidden="true" className="size-4" />
          {intl.formatMessage(messages.drop)}
        </span>
        <input
          id={id}
          type="file"
          accept={accept}
          disabled={busy}
          aria-describedby={`${id}-hint ${id}-status`}
          className="w-full min-w-0 text-sm file:me-3 file:rounded-md file:border file:border-input file:bg-card file:px-3 file:py-1.5"
          onChange={(e) => {
            const file = e.target.files?.item(0)
            if (file) void send(file)
            e.target.value = ''
          }}
        />
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <p
        id={`${id}-status`}
        role="status"
        className={cn('text-sm', error ? 'text-destructive' : 'text-muted-foreground')}
      >
        {busy
          ? percent !== undefined && percent < 100
            ? intl.formatMessage(progressMessages.progress, { percent })
            : intl.formatMessage(messages.uploading)
          : error}
      </p>
    </div>
  )
}
