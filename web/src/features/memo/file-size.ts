import type { IntlShape } from 'react-intl'
import { om } from './overview/overview-messages'

/** A file's size as people read it: KB under a megabyte, MB with one decimal above; empty when unknown. */
export function fileSize(intl: IntlShape, bytes: number | null | undefined): string {
  if (bytes == null) return ''
  return bytes >= 1024 * 1024
    ? intl.formatMessage(om.sizeMb, { size: Math.round((bytes / (1024 * 1024)) * 10) / 10 })
    : intl.formatMessage(om.sizeKb, { size: Math.max(1, Math.round(bytes / 1024)) })
}
