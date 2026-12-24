import { reportNetworkFailure } from './connection'
import { csrfToken, CSRF_COOKIE, CSRF_HEADER, readCookie } from './http'

/** What the upload endpoint answered; [retryAfter] is its `Retry-After`, in seconds, when it sent one. */
export interface UploadAnswer {
  ok: boolean
  status: number
  body: unknown
  retryAfter?: number | undefined
}

/** One POST through XMLHttpRequest, whose upload reports progress (fetch cannot), with the CSRF header. */
function post(url: string, headers: Record<string, string>, file: File, onProgress: (percent: number) => void) {
  return new Promise<UploadAnswer>((resolve, reject) => {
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
      const seconds = xhr.status === 429 ? Number.parseInt(xhr.getResponseHeader('Retry-After') ?? '', 10) : Number.NaN
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        body,
        retryAfter: Number.isNaN(seconds) ? undefined : seconds,
      })
    }
    xhr.onerror = () => {
      reportNetworkFailure()
      reject(new Error('The upload did not reach the server.'))
    }
    xhr.send(file)
  })
}

/** Sends [file] with its progress; once more with a new CSRF token when the first was replaced meanwhile (as `csrfFetch`). */
export async function postFile(
  url: string,
  headers: Record<string, string>,
  file: File,
  onProgress: (percent: number) => void,
): Promise<UploadAnswer> {
  const sent = await csrfToken()
  const answer = await post(url, { ...headers, [CSRF_HEADER]: sent }, file, onProgress)
  const current = readCookie(CSRF_COOKIE)
  if (answer.status !== 403 || !current || decodeURIComponent(current) === sent) return answer
  return post(url, { ...headers, [CSRF_HEADER]: decodeURIComponent(current) }, file, onProgress)
}

/** The headers of a file sent as the whole body, under its own name. */
export function fileHeaders(file: File, idempotencyKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'Idempotency-Key': idempotencyKey,
  }
}
