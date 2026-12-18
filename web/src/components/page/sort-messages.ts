import { defineMessages, type NoMessageValues } from 'react-intl'

/** The sort button's words (`SortButton`), also for a sort drawn as a toggle (the Search page's phone row). */
export const sortMessages = defineMessages<{ name: { order: string }; prefix: NoMessageValues }>({
  name: { id: 'listKit.sort', defaultMessage: 'Sort: {order}' },
  prefix: { id: 'listKit.sort.prefix', defaultMessage: 'Sort:' },
})
