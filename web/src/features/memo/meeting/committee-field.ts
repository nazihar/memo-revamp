import type { UseQueryResult } from '@tanstack/react-query'
import type { IntlShape } from 'react-intl'
import type { ForumNameView } from '@/api/generated/types.gen'
import type { TermValues } from '@/features/terms/terms'
import { tm, tmt, tmv } from './meeting-messages'

/** The field that chooses a committee: every active one within the reader's level, by name with its code. */
export function committeeField(
  intl: IntlShape,
  terms: TermValues,
  committees: Pick<UseQueryResult<ForumNameView[]>, 'data' | 'isError'>,
  valueOf: (forum: ForumNameView) => string,
) {
  return {
    label: intl.formatMessage(tmt.committee, terms),
    hint: intl.formatMessage(committees.isError ? tmt.loadFailed : tmt.hint, terms),
    options: (committees.data ?? []).map((f) => ({
      value: valueOf(f),
      label: intl.formatMessage(tmv.nameWithCode, { name: f.name, code: f.code }),
    })),
    placeholder: intl.formatMessage(tm.choose),
    searchLabel: intl.formatMessage(tmt.search, terms),
    emptyText: intl.formatMessage(tmt.searchEmpty, terms),
  }
}
