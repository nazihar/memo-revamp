import type { SignedInRole } from './roles'

/**
 * Helpers of `smoke/committee-pages.spec.ts` (redesign E09 T1, design §3.3): the committee pages by role at a
 * desktop and a phone width.
 */

/**
 * The Management Credit Committee's people (backend `DemoForums`): the company secretary (of every demo committee),
 * Demo Head of Finance (a member), Demo Director (its chair) and the tenant administrator. For `test.use({ role })`.
 */
export const as = {
  secretary: 'secretary',
  member: 'headFinance',
  chair: 'director',
  admin: 'tenantAdmin',
} as const satisfies Record<string, SignedInRole>

/** The widths each committee page is checked at: desktop and a phone. */
export const WIDTHS = [1280, 390] as const

/** Below 640 px: cards for tables, bottom sheets for dialogs and menus, pills for tabs. */
export function isPhone(width: number): boolean {
  return width < 640
}

/** A viewport [width] wide (a phone's height below 640 px), for `test.use(at(width))`. */
export function at(width: number): { viewport: { width: number; height: number } } {
  return { viewport: { width, height: isPhone(width) ? 844 : 900 } }
}
