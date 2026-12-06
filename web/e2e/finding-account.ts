import type { SignedInRole } from './roles'

/**
 * Helpers of the E06 pages' specs (`smoke/finding-account/`, redesign E06 T1, design §3.2): Search, Notifications, the
 * Approvals dashboard, sign-in, My security, Platform status, Organisation and Position, by role at a desktop and a
 * phone width.
 */

/**
 * The demo organisation's people for E06's pages (backend demo seeders), for `test.use({ role })`: the head of Credit
 * Risk (a head of a unit, with a dashboard scope), Demo Director (an approver with tasks), the organisation
 * administrator and the branch administrator of North Region.
 */
export const as = {
  headOfUnit: 'headCredit',
  approver: 'director',
  orgAdmin: 'orgAdmin',
  branchAdmin: 'branchAdmin',
} as const satisfies Record<string, SignedInRole>

/** The widths each page is checked at: desktop and a phone (the close adds 800 and 1440 px). */
export const WIDTHS = [1280, 390] as const

/** Below 640 px: cards for tables, bottom sheets for dialogs and menus, pills for tabs. */
export function isPhone(width: number): boolean {
  return width < 640
}

/** A viewport [width] wide (a phone's height below 640 px), for `test.use(at(width))`. */
export function at(width: number): { viewport: { width: number; height: number } } {
  return { viewport: { width, height: isPhone(width) ? 844 : 900 } }
}
