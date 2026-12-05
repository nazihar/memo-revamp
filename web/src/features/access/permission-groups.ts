import type { MessageDescriptor } from 'react-intl'
import { am } from './access-messages'

/**
 * The five groups of the role dialog (redesign E07 T4, board Roles), in order, with the catalogue's keys in each. A key
 * the server adds later and this list lacks goes to the last group, so nothing is ever hidden from the dialog.
 */
export const PERMISSION_GROUPS: readonly { id: string; label: MessageDescriptor; keys: readonly string[] }[] = [
  {
    id: 'organisation',
    label: am.groupOrganisation,
    // The committees are organisation bodies (members, terms), so their permissions sit with the directory's.
    keys: [
      'directory.read',
      'org.manage',
      'org.legal_entities.manage',
      'forums.manage',
      'forum.read',
      'forum.types.manage',
      'forum.types.approve',
    ],
  },
  {
    id: 'people',
    label: am.groupPeople,
    keys: ['identity.users.manage', 'authz.roles.manage', 'authz.classifications.manage'],
  },
  {
    id: 'memos',
    label: am.groupMemos,
    keys: [
      'memo.create',
      'memo.types.manage',
      'memo.types.approve',
      'memo.read.unit',
      'memo.share.manage',
      'memo.copy.add',
      'memo.distribution.manage',
      'memo.rendition.regenerate',
      'memo.import',
      'memo.dashboard.read',
    ],
  },
  {
    id: 'workflows',
    label: am.groupWorkflows,
    keys: [
      'workflow.tasks.reassign',
      'inbox.team.read',
      'workflow.definitions.manage',
      'workflow.definitions.approve',
      'workflow.instances.cancel',
      'workflow.queues.manage',
      'workflow.doa.manage',
      'workflow.doa.approve',
      'workflow.calendar.manage',
    ],
  },
  {
    id: 'records',
    label: am.groupRecords,
    keys: ['audit.read', 'notification.settings.manage', 'tenant.settings.manage'],
  },
]

/** [items] (permissions by `key`) in the dialog's groups and order; empty groups are left out. */
export function groupPermissions<T extends { key: string }>(
  items: readonly T[],
): { id: string; label: MessageDescriptor; items: T[] }[] {
  const known = new Set(PERMISSION_GROUPS.flatMap((g) => g.keys))
  const last = PERMISSION_GROUPS.length - 1
  return PERMISSION_GROUPS.map((group, i) => {
    const placed = group.keys.flatMap((key) => items.filter((p) => p.key === key))
    const rest = i === last ? items.filter((p) => !known.has(p.key)) : []
    return { id: group.id, label: group.label, items: [...placed, ...rest] }
  }).filter((g) => g.items.length > 0)
}
