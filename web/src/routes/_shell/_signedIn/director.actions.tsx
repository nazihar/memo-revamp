import { createFileRoute } from '@tanstack/react-router'
import { dfm } from '@/features/director/frame-messages'
import { MyActionsPlace } from '@/features/director/places/MyActionsPlace'

/** A director mode place (Phase 5 E08 T4, boards D3–D6); in the full app it shows in the full frame with the band. */
export const Route = createFileRoute('/_shell/_signedIn/director/actions')({
  component: MyActionsPlace,
  staticData: { crumb: dfm.actions, director: true },
})
