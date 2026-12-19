import { Download } from 'lucide-react'
import { defineMessages, useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { RecoveryCodeList } from '@/features/auth/RecoveryCodeList'
import { downloadText } from '@/lib/download-text'

/*
 * Copy and download in the gallery (redesign E06 T1, design §3.2): recovery codes with Copy all and Download as text
 * (sign-in's codes screen, My security), and an enrolment key with an icon-only copy button. Made-up codes. The code
 * list's own words are in the signIn part, which the gallery's route asks for too.
 */

const m = defineMessages({
  title: { id: 'patterns.copy', defaultMessage: 'Copy and download' },
  lead: {
    id: 'patterns.copy.lead',
    defaultMessage:
      'Copy puts the text on the clipboard and says “Copied” to screen readers; the button keeps its name and the focus. Download as text saves a file and keeps nothing in the browser.',
  },
  codes: { id: 'patterns.copy.codes', defaultMessage: 'Recovery codes' },
  copyAll: { id: 'patterns.copy.copyAll', defaultMessage: 'Copy all' },
  copied: { id: 'patterns.copy.copied', defaultMessage: 'Copied.' },
  failed: { id: 'patterns.copy.failed', defaultMessage: 'Could not copy. Select the text and copy it.' },
  download: { id: 'patterns.copy.download', defaultMessage: 'Download as text' },
  key: { id: 'patterns.copy.key', defaultMessage: 'Key' },
  copyKey: { id: 'patterns.copy.copyKey', defaultMessage: 'Copy the key' },
})

const CODES = [
  'K7Q2M-4XHPD',
  'R9TWE-2LVNC',
  'F3JZB-8QMSA',
  'H6YUP-1DKGT',
  'W2NCX-5RJEL',
  'B8VMS-3TQZH',
  'D4LGA-7PWYK',
  'M1XRF-9HCUB',
  'T5EKJ-6NZDQ',
  'P0SHV-2GWLM',
]

const KEY = 'JBSW Y3DP EHPK 3PXP'

export function CopyDownloadSection() {
  const intl = useIntl()
  const t = (d: (typeof m)[keyof typeof m]) => intl.formatMessage(d)
  return (
    <section aria-labelledby="patterns-copy" className="flex flex-col gap-4">
      <h2 id="patterns-copy" className="text-base font-semibold">
        {t(m.title)}
      </h2>
      <p className="text-sm text-muted-foreground">{t(m.lead)}</p>

      <div className="flex max-w-md flex-col gap-3 rounded-lg border p-4">
        <h3 className="text-sm font-semibold">{t(m.codes)}</h3>
        <RecoveryCodeList codes={CODES} />
        <div className="flex flex-wrap gap-2">
          <CopyButton value={CODES.join('\n')} label={t(m.copyAll)} copied={t(m.copied)} failed={t(m.failed)} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              downloadText('memo-recovery-codes.txt', `${CODES.join('\n')}\n`)
            }}
          >
            <Download aria-hidden="true" />
            {t(m.download)}
          </Button>
        </div>
      </div>

      <div className="flex max-w-md items-center gap-2 rounded-lg border p-4 text-sm">
        <span className="text-muted-foreground">{t(m.key)}</span>
        <code dir="ltr" className="min-w-0 flex-1 font-mono tracking-wider break-all">
          {KEY}
        </code>
        <CopyButton
          value={KEY.replaceAll(' ', '')}
          iconOnly
          label={t(m.copyKey)}
          copied={t(m.copied)}
          failed={t(m.failed)}
        />
      </div>
    </section>
  )
}
