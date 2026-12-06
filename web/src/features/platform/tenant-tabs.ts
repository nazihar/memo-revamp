/** Organisations' tabs (redesign E08 T3, design §4.2), as written in `?tab=`; All, the default, is never written. */
export const TENANT_TABS = ['all', 'active', 'suspended', 'no-admin'] as const
export type TenantTab = (typeof TENANT_TABS)[number]
