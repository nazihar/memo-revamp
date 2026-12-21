import { useIntl } from 'react-intl'
import { PageTitle } from '@/components/page/PageHeader'
import { useSession } from '@/features/auth/session'
import { dayPart, firstName, longDay } from '@/features/home/greeting'
import { hmv } from '@/features/home/home-messages'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { orgToday } from '@/lib/org-today'
import { IntroCard } from '../IntroCard'

/**
 * Home in director mode (Phase 5 E08, board D2): "Good morning, {first}" and the organisation's date, the intro card the
 * first time the mode is on by default, then what is waiting and the next meetings (T4).
 */
export function DirectorHome() {
  // Home's address is the full app's (`/`): the places' words load here, not with every Home.
  return (
    <CatalogueGate parts={['director']}>
      <Home />
    </CatalogueGate>
  )
}

function Home() {
  const intl = useIntl()
  const session = useSession()
  const name = firstName(session.data?.user?.displayName ?? '')
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <PageTitle>{intl.formatMessage(hmv.greeting, { part: dayPart(), name })}</PageTitle>
        <p className="text-base text-text-2">{longDay(intl, session.data?.today ?? orgToday())}</p>
      </div>
      <IntroCard />
    </div>
  )
}
