import { createFileRoute } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { defineMessages } from 'react-intl'
import { useInDirectorFrame } from '@/features/director/mode'
import { HomePage } from '@/features/home/HomePage'

const crumbs = defineMessages({
  home: { id: 'nav.home', defaultMessage: 'Home' },
})

/** Home in director mode (Phase 5 E08, board D2): its code loads only for someone in director mode. */
const DirectorHome = lazy(async () => ({
  default: (await import('@/features/director/places/DirectorHome')).DirectorHome,
}))

export const Route = createFileRoute('/_shell/_signedIn/')({
  component: HomeRoute,
  staticData: { crumb: crumbs.home, director: true },
})

/** The full app's Home, or director Home in the director frame. */
function HomeRoute() {
  if (useInDirectorFrame()) {
    return (
      <Suspense fallback={null}>
        <DirectorHome />
      </Suspense>
    )
  }
  return <HomePage />
}
