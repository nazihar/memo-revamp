import { createFileRoute } from '@tanstack/react-router'
import { PlatformAuthFrame } from '@/features/platform/PlatformFrame'
import { PlatformLoginPage } from '@/features/platform/PlatformLoginPage'

/** Operator sign-in, in the organisation's sign-in frame with the console's brand (redesign E08 T1). */
export const Route = createFileRoute('/platform/login')({
  component: () => (
    <PlatformAuthFrame>
      <PlatformLoginPage />
    </PlatformAuthFrame>
  ),
})
