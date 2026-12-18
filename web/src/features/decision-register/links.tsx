import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { getDecisionRegisterScopeOptions } from '@/api/generated/@tanstack/react-query.gen'
import { Button } from '@/components/ui/button'
import { hashOf } from './register-params'

/**
 * The register's entry points on other pages (design E08 §1.6). Their words are in the small `registerLinks` catalogue
 * part, which loads with the resolution page, so it does not load the whole register's part.
 */
const lm = defineMessages<{ openInRegister: NoMessageValues }>({
  openInRegister: { id: 'registerLinks.openInRegister', defaultMessage: 'Open in the register' },
})

/**
 * "Open in the register" for a resolution (design §1.6; the Resolution board, 2026-12-17, in the header of "About this
 * resolution"): the register filtered to its committee with its number as the words, so the number lookup finds its row.
 * Shown only to someone whose register holds the committee (the scope, read once and cached): a reader of the memo alone
 * may open the resolution but has no register.
 */
export function OpenInRegisterButton({ forumId, resolutionNumber }: { forumId: string; resolutionNumber: string }) {
  const intl = useIntl()
  const scope = useQuery({ ...getDecisionRegisterScopeOptions(), retry: false, staleTime: 60_000 })
  if (!scope.data?.committees.some((c) => c.id === forumId)) return null
  return (
    <Button
      variant="outline"
      size="sm"
      render={<Link to="/decisions" search={{ committee: forumId }} hash={hashOf(resolutionNumber)} />}
    >
      {intl.formatMessage(lm.openInRegister)}
    </Button>
  )
}
