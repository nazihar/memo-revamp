import { createFileRoute } from '@tanstack/react-router'
import { PlatformStatusPage } from '@/features/platform/PlatformStatusPage'

/** Status per service, for operators only (ADR-0016 amendment 2026-12-12): the console's third section. */
export const Route = createFileRoute('/platform/_operator/status')({
  component: PlatformStatusPage,
})
