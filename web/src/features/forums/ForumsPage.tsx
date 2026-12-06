import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ForumResponse } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { NewForumDialog } from './ForumDialogs'
import { fm, fmt, fmv } from './messages'

/**
 * `/committees` (flow K1, ADR-0056): the committees the user may see, with their type, chair today, members in office
 * and terms that need attention. Administrators (`forums.manage`) see every committee and start new ones (a side sheet).
 * On phones each committee is a card (redesign E09 T4, the CommitteesPhone board): the name and status, "{code} ·
 * {type}", "Chair: {name} · {n} members", then the term warning on a line of its own.
 */
export function ForumsPage() {
  const intl = useIntl()
  const terms = useTerms()
  const forums = useQuery(listForumsOptions())
  const access = useMyAccess()
  const [adding, setAdding] = useState(false)
  const phone = usePhone()
  const warning = (f: ForumResponse) =>
    f.termWarnings > 0 ? <Badge tone="warn">{intl.formatMessage(fmv.warnings, { count: f.termWarnings })}</Badge> : null

  const columns: DataTableColumn<ForumResponse>[] = [
    {
      id: 'name',
      phone: 'title',
      header: intl.formatMessage(fm.colName),
      cell: ({ row }) => (
        <Link
          to="/committees/$forumId"
          params={{ forumId: row.original.id }}
          className="inline-flex items-center font-medium underline-offset-4 hover:underline touch:min-h-11"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: 'code',
      phone: { line: 1 },
      header: intl.formatMessage(fm.colCode),
      cell: ({ row }) => <code className="text-[0.8125rem]">{row.original.code}</code>,
    },
    {
      id: 'type',
      phone: { line: 1 },
      header: intl.formatMessage(fm.colType),
      cell: ({ row }) => row.original.typeName,
    },
    {
      id: 'chair',
      phone: { line: 2 },
      header: intl.formatMessage(fm.colChair),
      cell: ({ row }) => {
        const name = row.original.chair?.name ?? intl.formatMessage(fm.none)
        return phone ? intl.formatMessage(fmv.mineChair, { name }) : name
      },
    },
    {
      id: 'members',
      phone: { line: 2 },
      header: intl.formatMessage(fm.colMembers),
      cell: ({ row }) =>
        phone ? (
          intl.formatMessage(fmv.mineMembers, { count: row.original.memberCount })
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            <span>{intl.formatNumber(row.original.memberCount)}</span>
            {warning(row.original)}
          </span>
        ),
    },
    // On phones the term warning is a line of its own under the card's lines; on desktop it is in Members.
    ...(phone
      ? [
          {
            id: 'warnings',
            phone: { line: 3 },
            header: intl.formatMessage(fm.colMembers),
            cell: ({ row }) => warning(row.original),
          } satisfies DataTableColumn<ForumResponse>,
        ]
      : []),
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(fm.colStatus),
      cell: ({ row }) => (
        <Badge tone={row.original.status === 'ACTIVE' ? 'ok' : 'neutral'}>
          {intl.formatMessage(fm[row.original.status])}
        </Badge>
      ),
    },
  ]

  return (
    <section aria-labelledby="forums-title">
      <PageHeader
        title={<span id="forums-title">{intl.formatMessage(fmt.title, terms)}</span>}
        description={intl.formatMessage(fmt.lead, terms)}
        actions={
          holds(access.data, PERMISSION.forumsManage) ? (
            <Button
              onClick={() => {
                setAdding(true)
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(fmt.add, terms)}
            </Button>
          ) : undefined
        }
      />
      <DataTable
        caption={intl.formatMessage(fmt.caption, terms)}
        columns={columns}
        rows={forums.data ?? []}
        getRowId={(row) => row.id}
        state={forums.isPending ? 'loading' : forums.isError ? 'error' : 'ready'}
        error={{ error: forums.error, onRetry: () => void forums.refetch() }}
        empty={<EmptyState title={intl.formatMessage(fmt.empty, terms)} />}
      />
      {adding ? (
        <NewForumDialog
          onClose={() => {
            setAdding(false)
          }}
        />
      ) : null}
    </section>
  )
}
