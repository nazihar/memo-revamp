import { defineMessages, useIntl } from 'react-intl'
import { auditChanges, type AuditChange } from './audit-changes'
import { valueWords } from './audit-words'

const m = defineMessages({
  authenticator: { id: 'auditActions.authenticator', defaultMessage: 'Authenticator app' },
  yes: { id: 'auditActions.yes', defaultMessage: 'Yes' },
  no: { id: 'auditActions.no', defaultMessage: 'No' },
})

/** What both audit pages' entries have; the platform's has no `before`, address or device. */
export interface AuditEntryDetails {
  seq: number
  occurredAt: string
  action: string
  objectType: string
  objectId?: string | null
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
  actingAsId?: string | null
  clientIp?: string | null
  clientUserAgent?: string | null
}

/** No names known: the platform's own record. */
export const NOBODY: Readonly<Record<string, string>> = {}

/** An entry's changed fields with their values in words, for the Change column and the panel. */
export function useAuditChanges(
  people: Readonly<Record<string, string>> = NOBODY,
): (e: AuditEntryDetails) => AuditChange[] {
  const intl = useIntl()
  const words = {
    people,
    yes: intl.formatMessage(m.yes),
    no: intl.formatMessage(m.no),
    authenticator: intl.formatMessage(m.authenticator),
  }
  return (e) => auditChanges(e.before, e.after, (value) => valueWords(intl, value, words))
}
