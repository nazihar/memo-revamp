import { useIntl } from 'react-intl'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { dom, domv } from './draft/draft-messages'
import { useDoaPreview } from './doa-preview'
import { mm, mmv } from './memo-messages'

/**
 * "Who approves this?" (design E04 §4.7, E05 §10.1, ux-review flow 4): the version and rule of the delegation of
 * authority that applies to the memo, then each group with how many approvals it needs and how many the route has, the
 * positions and roles the rule names (who holds them now, and whether the route reaches them), and who can give the
 * group's approvals today.
 */
export function DoaPreviewDialog({
  memoId,
  version,
  onClose,
}: {
  memoId: string
  /** The memo's version, so the preview read for it is reused. */
  version?: number
  onClose: () => void
}) {
  const intl = useIntl()
  const preview = useDoaPreview(memoId, version)

  const body = () => {
    if (preview.isPending) return <LoadingState />
    if (preview.isError) return <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />
    const data = preview.data
    if (data.reason === 'NO_DOA') return <p className="text-sm">{intl.formatMessage(mm.doaNone)}</p>
    if (data.reason === 'NO_RULE' || data.groups.length === 0)
      return <p className="text-sm">{intl.formatMessage(mm.doaNoRule)}</p>
    return (
      <div className="flex flex-col gap-3">
        {data.version != null && data.ruleName ? (
          <p className="text-sm text-muted-foreground">
            {intl.formatMessage(mmv.doaVersion, { version: data.version, rule: data.ruleName })}
          </p>
        ) : null}
        {data.enforced ? <p className="text-sm">{intl.formatMessage(dom.enforced)}</p> : null}
        <ol className="flex flex-col gap-3">
          {data.groups.map((group, index) => {
            const short = group.covered < group.needed
            return (
              <li key={index} className="flex flex-col gap-2 rounded-md border p-3">
                <p className={short ? 'text-sm font-medium text-status-danger-fg' : 'text-sm font-medium'}>
                  {intl.formatMessage(mmv.doaGroup, {
                    group: index + 1,
                    needed: group.needed,
                    covered: group.covered,
                  })}
                </p>
                {group.members.length > 0 ? (
                  <ul className="flex flex-col gap-1.5">
                    {group.members.map((m) => (
                      <li
                        key={`${m.kind}:${m.id}`}
                        className="flex flex-wrap items-center justify-between gap-2 text-sm"
                      >
                        <span className="min-w-0 break-words">
                          {m.holder
                            ? intl.formatMessage(domv.member, { title: m.title, holder: m.holder.name })
                            : intl.formatMessage(domv.memberVacant, { title: m.title })}
                        </span>
                        <Badge tone={m.onRoute ? 'ok' : 'neutral'}>
                          {intl.formatMessage(m.onRoute ? dom.onRoute : dom.notOnRoute)}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="text-sm">
                  <p className="text-xs text-muted-foreground">{intl.formatMessage(dom.canApprove)}</p>
                  <p>
                    {group.people.length > 0
                      ? group.people.map((p) => p.name).join(', ')
                      : intl.formatMessage(mm.doaNobody)}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      </div>
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(mm.doaPreviewTitle)}
      size="list"
      footer={
        <Button variant="outline" onClick={onClose}>
          {intl.formatMessage(mm.close)}
        </Button>
      }
    >
      {body()}
    </Dialog>
  )
}
