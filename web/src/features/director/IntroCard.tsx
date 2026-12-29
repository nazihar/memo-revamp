import { Info } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { Button } from '@/components/ui/button'
import { PREFERENCE_KEYS, readPreference, writePreference } from '@/lib/preferences'
import { useDirectorMode } from './mode'

const m = defineMessages<{ label: NoMessageValues; text: NoMessageValues; gotIt: NoMessageValues }>({
  label: { id: 'director.intro.label', defaultMessage: 'Simple view' },
  text: {
    id: 'director.intro.text',
    defaultMessage:
      'This is Simple view: five places, larger text and buttons. You can switch to Full view at any time from My account.',
  },
  gotIt: { id: 'director.intro.gotIt', defaultMessage: 'Got it' },
})

/**
 * The intro card on Home (design §6 D1), the first time Simple view is on by default (`AUTO` and on): Got it puts it
 * away for this browser (`memo.directorIntro`, no personal data), so a new device shows it once more.
 */
export function IntroCard() {
  const intl = useIntl()
  const mode = useDirectorMode()
  const [seen, setSeen] = useState(() => readPreference(PREFERENCE_KEYS.directorIntro) === 'seen')
  if (seen || mode.data?.choice !== 'AUTO' || !mode.data.on) return null
  return (
    <section
      aria-label={intl.formatMessage(m.label)}
      className="flex items-center gap-x-4 gap-y-3 rounded-xl border border-info-border bg-info-bg px-4.5 py-4 max-sm:flex-col max-sm:items-stretch"
    >
      <span className="flex flex-1 gap-3">
        <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-info-fg" />
        <span className="text-base">{intl.formatMessage(m.text)}</span>
      </span>
      <Button
        onClick={() => {
          writePreference(PREFERENCE_KEYS.directorIntro, 'seen')
          setSeen(true)
          // The card goes: focus stays on the page, not on the body.
          document.getElementById('main')?.focus()
        }}
      >
        {intl.formatMessage(m.gotIt)}
      </Button>
    </section>
  )
}
