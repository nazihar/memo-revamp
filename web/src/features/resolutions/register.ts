import type { ForumResponse } from '@/api/generated/types.gen'

/** Who reads the register (design §4): the committee's officers, `forums.manage` and `forum.read`; members do not. */
export function readsRegister(forum: ForumResponse, holdsForumRead: boolean): boolean {
  return (
    forum.canManage ||
    holdsForumRead ||
    forum.myRole === 'CHAIR' ||
    forum.myRole === 'VICE_CHAIR' ||
    forum.myRole === 'SECRETARY'
  )
}
