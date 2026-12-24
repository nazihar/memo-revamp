import { Download } from 'lucide-react'
import { defineMessages, useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { downloadText } from '@/lib/download-text'

const messages = defineMessages({
  label: { id: 'recoveryCodes.label', defaultMessage: 'Recovery codes' },
  copyAll: { id: 'recoveryCodes.copyAll', defaultMessage: 'Copy all' },
  copied: { id: 'recoveryCodes.copied', defaultMessage: 'Recovery codes copied.' },
  failed: { id: 'recoveryCodes.copyFailed', defaultMessage: 'Could not copy. Select the codes and copy them.' },
  download: { id: 'recoveryCodes.download', defaultMessage: 'Download as text' },
})

/** The downloaded file's name. */
export const RECOVERY_CODES_FILE = 'memo-recovery-codes.txt'

/** Recovery codes in a readable grid, left-to-right in every locale (codes are not words). */
export function RecoveryCodeList({ codes }: { codes: string[] }) {
  const intl = useIntl()
  return (
    <ul
      aria-label={intl.formatMessage(messages.label)}
      dir="ltr"
      className="grid grid-cols-2 gap-2 rounded-md border bg-muted p-3 font-mono text-sm"
    >
      {codes.map((code) => (
        <li key={code} className="text-center tracking-wider">
          {code}
        </li>
      ))}
    </ul>
  )
}

/**
 * Copy all and Download as text under the codes (redesign E06 T6; sign-in's codes screen and My security). The codes
 * stay in the page's memory only: the clipboard and the file are what the person asked for (E06 threat model).
 */
export function RecoveryCodeActions({ codes }: { codes: string[] }) {
  const intl = useIntl()
  const text = `${codes.join('\n')}\n`
  return (
    <div className="flex flex-wrap gap-2">
      <CopyButton
        value={text}
        label={intl.formatMessage(messages.copyAll)}
        copied={intl.formatMessage(messages.copied)}
        failed={intl.formatMessage(messages.failed)}
        size="default"
      />
      <Button
        variant="outline"
        onClick={() => {
          downloadText(RECOVERY_CODES_FILE, text)
        }}
      >
        <Download aria-hidden="true" />
        {intl.formatMessage(messages.download)}
      </Button>
    </div>
  )
}
