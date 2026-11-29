import { useQuery } from '@tanstack/react-query'
import { getBrandingOptions } from '@/api/generated/@tanstack/react-query.gen'
import { logoUrl } from '@/features/admin/branding'
import { useSession } from '@/features/auth/session'

/** The organisation shown in the frame (NOTES: a label, not a switcher). */
export interface TenantBranding {
  name: string | null
  logoUrl: string | null
}

/**
 * The organisation's name from the session already read (`GET /auth/session`) and its logo from the branding the frame
 * applies anyway (`GET /branding`, the same cached query as BrandingApplier and the sign-in frame), so no new request.
 */
export function useTenantBranding(): TenantBranding {
  const session = useSession()
  const branding = useQuery({ ...getBrandingOptions(), staleTime: 5 * 60_000 })
  const version = branding.data?.logoVersion
  return { name: session.data?.organisation ?? null, logoUrl: version ? logoUrl(version) : null }
}
