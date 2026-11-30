import { createFileRoute, Outlet } from '@tanstack/react-router'
import { defineMessages, useIntl } from 'react-intl'
import { NotFoundState } from '@/components/page/States'
import { PlatformFrame } from '@/features/platform/PlatformFrame'
import { CatalogueGate } from '@/i18n/CatalogueGate'

const messages = defineMessages({
  home: { id: 'platform.notFound.home', defaultMessage: 'Go to Organisations' },
})

/** The operator console (ADR-0031), served on its own host; its pages never touch the tenant API. */
export const Route = createFileRoute('/platform')({
  component: () => (
    <CatalogueGate parts={['platform']}>
      <PlatformFrame>
        <Outlet />
      </PlatformFrame>
    </CatalogueGate>
  ),
  // An address under /platform the console does not know (redesign E03 T5): in the console's frame, back to its start.
  notFoundComponent: () => (
    <CatalogueGate parts={['platform']}>
      <PlatformFrame>
        <PlatformNotFound />
      </PlatformFrame>
    </CatalogueGate>
  ),
})

function PlatformNotFound() {
  const intl = useIntl()
  return <NotFoundState home={{ to: '/platform', label: intl.formatMessage(messages.home) }} />
}
