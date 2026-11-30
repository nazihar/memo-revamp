import { MyActions } from '@/features/actions/MyActions'
import { inboxSearch } from './inbox-params'
import type { TabProps } from './tabs'

/** My actions in the Inbox's frame: its list (`list=verify`, `list=involved`; To do when absent) is in the address. */
export function ActionsTab({ search, go }: TabProps) {
  return (
    <MyActions
      list={search.list ?? 'mine'}
      onList={(list) => {
        go(inboxSearch('actions', list === 'mine' ? {} : { list }))
      }}
    />
  )
}

export default ActionsTab
