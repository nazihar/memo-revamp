// The minutes template filled with a sample meeting, for the document viewer (redesign E09 T12, design §4.8 and §5,
// decision 3): the server fills the version's template (`POST …/minutes-template/preview`, any state since E09-b, E11
// T3) and makes its PDF; the viewer asks for the PDF until it is ready. A template with problems is refused (409
// `TEMPLATE_PROBLEMS`), and the viewer says so inside it; past the upload rate limit (429) it says to wait and offers
// Try again; no download, no DRAFT stamp.
import { getFileVersionRenditions, previewForumTypeMinutesTemplate } from '@/api/generated/sdk.gen'
import { isProblem } from '@/api/http'
import type { Opening } from '@/components/doc-viewer/DocViewer'

/** How long to wait before asking again for a PDF still being made (the renditions answer has no `Retry-After`). */
const MAKING_S = 3

/**
 * The viewer's `open` for one preview: the sample is filled once, then its PDF is asked for until it is ready. A
 * failure before the sample exists asks the server again on Try again.
 */
export function templatePreview(typeId: string, number: number): () => Promise<Opening> {
  let made: { fileId: string; versionId: string } | undefined
  return async () => {
    if (!made) {
      const filled = await previewForumTypeMinutesTemplate({ path: { typeId, number: String(number) } })
      if (!filled.data) {
        const problem = isProblem(filled.error) ? filled.error : undefined
        const status = filled.response?.status
        if (problem?.reason === 'TEMPLATE_PROBLEMS') return { state: 'failed', reason: 'templateProblems' }
        if (status === 429) return { state: 'failed', reason: 'tooMany' }
        if (status === 403 || status === 404) return { state: 'notAvailable' }
        return { state: 'failed' }
      }
      made = filled.data
    }
    const { fileId, versionId } = made
    const renditions = await getFileVersionRenditions({ path: { fileId, versionId } })
    const preview = renditions.data?.preview
    if (preview === 'PDF')
      return { state: 'ready', url: `/api/v1/files/${fileId}/versions/${versionId}/renditions/pdf` }
    if (preview === 'PENDING') return { state: 'making', seconds: MAKING_S }
    const status = renditions.response?.status
    if (status === 403 || status === 404) return { state: 'notAvailable' }
    return { state: 'failed' }
  }
}
