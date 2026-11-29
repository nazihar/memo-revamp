import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { getBrandingOptions } from '@/api/generated/@tanstack/react-query.gen'
import { brandFitsPrimary } from '@/lib/contrast'

/**
 * Applies the organisation's colours (design E07 §6) as CSS custom properties through the CSSOM, which the strict CSP
 * allows (no inline style attribute or element). Each theme picks its own colour in tokens.css. A colour replaces the
 * primary only while its button text keeps 4.5:1 (ADR-0072); otherwise the neutral primary stays and the logo still shows.
 */
export function BrandingApplier() {
  const branding = useQuery({ ...getBrandingOptions(), staleTime: 5 * 60_000 })
  const light = branding.data?.colourLight
  const dark = branding.data?.colourDark
  useEffect(() => {
    const root = document.documentElement.style
    if (light && brandFitsPrimary(light, 'light')) root.setProperty('--brand-light', light)
    else root.removeProperty('--brand-light')
    if (dark && brandFitsPrimary(dark, 'dark')) root.setProperty('--brand-dark', dark)
    else root.removeProperty('--brand-dark')
  }, [light, dark])
  return null
}
