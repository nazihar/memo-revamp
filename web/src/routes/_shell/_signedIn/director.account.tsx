import { createFileRoute } from '@tanstack/react-router'
import { dfm } from '@/features/director/frame-messages'
import { MyAccountPlace } from '@/features/director/places/MyAccountPlace'

/** A director mode place (Phase 5 E08 T4, boards D3–D6); in the full app it shows in the full frame with the band. */
export const Route = createFileRoute('/_shell/_signedIn/director/account')({
  component: MyAccountPlace,
  staticData: { crumb: dfm.account, director: true },
})
