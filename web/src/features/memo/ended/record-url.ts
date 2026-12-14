import { useQuery } from '@tanstack/react-query'
import { getMemoRenditionOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView, RecordVersionView } from '@/api/generated/types.gen'

/** Where a version of the final record downloads from, once it has a file. */
export function recordUrl(v: RecordVersionView): string | undefined {
  return v.fileId && v.versionId ? `/api/v1/files/${v.fileId}/versions/${v.versionId}/content` : undefined
}

/** The current final record's download address, for the phone's bottom bar (the same query as `FinalRecord`). */
export function useRecordUrl(view: MemoView): string | undefined {
  const record = useQuery({ ...getMemoRenditionOptions({ path: { id: view.id } }), enabled: view.rendition !== 'NONE' })
  const current = record.data?.current
  return current ? recordUrl(current) : undefined
}
