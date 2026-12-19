// The words of the list foot (ListFooter): Show more, the count, and the failure.
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'

export const listFooterMessages = defineMessages<{
  showMore: NoMessageValues
  retry: NoMessageValues
  shown: { count: number }
  shownOf: { count: number; total: number }
  moreFailed: NoMessageValues
}>({
  showMore: { id: 'table.showMore', defaultMessage: 'Show more' },
  retry: { id: 'table.retry', defaultMessage: 'Try again' },
  shown: { id: 'table.shown', defaultMessage: '{count, plural, one {# shown} other {# shown}}' },
  shownOf: { id: 'table.shownOf', defaultMessage: '{count, number} of {total, number} shown' },
  moreFailed: { id: 'table.moreFailed', defaultMessage: 'The next rows could not be loaded.' },
})

/** "25 shown", or "25 of 140 shown" when the server gives the total. */
export function useShownNote(): (count: number, total?: number) => string {
  const intl = useIntl()
  return (count, total) =>
    total === undefined
      ? intl.formatMessage(listFooterMessages.shown, { count })
      : intl.formatMessage(listFooterMessages.shownOf, { count, total })
}
