import type { ForumResponse, MyAccess } from '@/api/generated/types.gen'
import { PERMISSION, holds } from '@/features/access/access'

/** The seats that give the register (design §1.3): officers and members in office, not invitees or observers. */
const REGISTER_ROLES = new Set<ForumResponse['myRole']>(['SECRETARY', 'CHAIR', 'VICE_CHAIR', 'MEMBER'])

/**
 * Who has a committee's Decisions tab (2026-12-15: it replaced "Decisions of this committee", the register filtered to
 * the committee): its officers and members in office and oversight (`forum.read`, `forums.manage`). The server decides
 * what the register shows each of them.
 */
export function seesCommitteeDecisions(forum: ForumResponse, access: MyAccess | undefined): boolean {
  return (
    forum.canManage ||
    REGISTER_ROLES.has(forum.myRole) ||
    holds(access, 'forum.read') ||
    holds(access, PERMISSION.forumsManage)
  )
}
