import { useMatches } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useIntl } from 'react-intl'
import { useTerms } from '@/features/terms/terms'
import { shellMessages } from './shell-messages'

/** The tab's title from the deepest route that names its page. */
export function usePageTitle() {
  const intl = useIntl()
  const terms = useTerms()
  const crumb = useMatches({
    select: (matches) => matches.findLast((m) => m.staticData.crumb !== undefined)?.staticData.crumb,
  })
  const app = intl.formatMessage(shellMessages.appName)
  const title = crumb ? intl.formatMessage(shellMessages.title, { page: intl.formatMessage(crumb, terms), app }) : app
  useEffect(() => {
    document.title = title
  }, [title])
}
