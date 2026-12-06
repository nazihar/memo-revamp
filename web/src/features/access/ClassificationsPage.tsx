import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  listClassificationLevelsOptions,
  listClassificationLevelsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  createClassificationLevel,
  deleteClassificationLevel,
  renameClassificationLevel,
  reorderClassificationLevels,
} from '@/api/generated/sdk.gen'
import type { ClassificationLevel } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import { AdminList, RowMenu, type RowAction } from '@/components/admin/AdminList'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formMessages, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { ConfirmDetail } from '@/features/admin/user-actions'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { accessProblemMessage, accessRefusal, am, amv } from './access-messages'

type Direction = 'up' | 'down'

/**
 * `/admin/classifications` (redesign E07 T4, design §4.2, board Classifications): the levels from least to most
 * sensitive. Move up makes a level less sensitive and Move down more (D3: each button shows its own arrow); on phones
 * the moves are in the row menu. A move that fails says so above the list; the dialogs keep their refusals.
 */
export function ClassificationsPage() {
  const intl = useIntl()
  const toast = useToast()
  const phone = usePhone()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const levels = useQuery(listClassificationLevelsOptions())
  const [editing, setEditing] = useState<ClassificationLevel | 'new'>()
  const [removingId, setRemovingId] = useState<string>()
  const [moving, setMoving] = useState(false)
  const [moved, setMoved] = useState<{ id: string; direction: Direction }>()
  const [reorderProblem, setReorderProblem] = useState<string>()
  const rows = levels.data ?? []
  const removing = removingId ? rows.find((l) => l.id === removingId) : undefined

  // After a move the row is in its new place: focus stays on its arrow, or the other one at the end of the list.
  useEffect(() => {
    if (!moved || phone) return
    const button = (direction: Direction) =>
      document.querySelector<HTMLButtonElement>(`[data-move="${moved.id}"][data-direction="${direction}"]`)
    const same = button(moved.direction)
    const target = same && !same.disabled ? same : button(moved.direction === 'up' ? 'down' : 'up')
    target?.focus()
  }, [moved, levels.data, phone])

  const move = async (index: number, direction: Direction) => {
    if (moving) return
    const order = rows.map((l) => l.id)
    const [id] = order.splice(index, 1)
    if (!id) return
    order.splice(direction === 'up' ? index - 1 : index + 1, 0, id)
    setMoving(true)
    setReorderProblem(undefined)
    try {
      const next = await withStepUp(() =>
        reorderClassificationLevels({ body: { levelIds: order }, throwOnError: true }),
      )
      queryClient.setQueryData(listClassificationLevelsQueryKey(), next.data)
      setMoved({ id, direction })
      toast.show(intl.formatMessage(am.saved))
    } catch (error) {
      // A cancelled step-up leaves the order as it was, with nothing to say.
      if (problemType(error) !== PROBLEM.stepUpRequired) {
        // 400: the list sent no longer matches the levels (one added or removed meanwhile).
        const stale = isProblem(error) && (error.status === 400 || error.status === 412)
        setReorderProblem(stale ? intl.formatMessage(am.reorderChanged) : accessProblemMessage(intl, error))
      }
    } finally {
      setMoving(false)
      await queryClient.invalidateQueries({ queryKey: listClassificationLevelsQueryKey() })
    }
  }

  const rowActions = (level: ClassificationLevel, index: number): RowAction[] => [
    // On phones the arrows are not drawn: the moves are the menu's first items.
    ...(phone && index > 0
      ? [{ label: intl.formatMessage(am.makeLessSensitive), onSelect: () => void move(index, 'up') }]
      : []),
    ...(phone && index < rows.length - 1
      ? [{ label: intl.formatMessage(am.makeMoreSensitive), onSelect: () => void move(index, 'down') }]
      : []),
    {
      label: intl.formatMessage(am.rename),
      onSelect: () => {
        setEditing(level)
      },
    },
    {
      label: intl.formatMessage(am.removeLevel),
      destructive: true,
      onSelect: () => {
        setRemovingId(level.id)
      },
    },
  ]

  const columns: DataTableColumn<ClassificationLevel>[] = [
    {
      id: 'rank',
      phone: 'hidden',
      header: intl.formatMessage(am.colRank),
      cell: ({ row }) => <span className="tabular-nums">{intl.formatNumber(row.index + 1)}</span>,
    },
    {
      id: 'name',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(am.colLevel),
      cell: ({ row }) => (
        <span className="block">
          <span className="flex flex-wrap items-center gap-2 font-medium">
            {row.original.name}
            {row.index === 0 || row.index === rows.length - 1 ? (
              <Badge tone="muted" icon={null}>
                {intl.formatMessage(row.index === 0 ? am.leastSensitive : am.mostSensitive)}
              </Badge>
            ) : null}
          </span>
          {row.original.description ? (
            <span className="block text-xs text-muted-foreground">{row.original.description}</span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'move',
      phone: 'hidden',
      header: intl.formatMessage(am.colMove),
      cell: ({ row }) => (
        <span className="flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            data-move={row.original.id}
            data-direction="up"
            aria-label={intl.formatMessage(amv.lessSensitiveFor, { name: row.original.name })}
            disabled={row.index === 0}
            onClick={() => void move(row.index, 'up')}
          >
            <ArrowUp aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            data-move={row.original.id}
            data-direction="down"
            aria-label={intl.formatMessage(amv.moreSensitiveFor, { name: row.original.name })}
            disabled={row.index === rows.length - 1}
            onClick={() => void move(row.index, 'down')}
          >
            <ArrowDown aria-hidden="true" />
          </Button>
        </span>
      ),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(am.colActions)}</span>,
      cell: ({ row }) => <RowMenu name={row.original.name} actions={rowActions(row.original, row.index)} />,
    },
  ]

  return (
    <section aria-labelledby="levels-title">
      <PageHeader
        title={<span id="levels-title">{intl.formatMessage(am.levelsTitle)}</span>}
        description={intl.formatMessage(am.levelsLead)}
        actions={
          <Button
            onClick={() => {
              setEditing('new')
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(am.newLevel)}
          </Button>
        }
      />
      {reorderProblem ? (
        <Alert variant="destructive" className="mb-3">
          <AlertTitle>{intl.formatMessage(formMessages.notDone)}</AlertTitle>
          <AlertDescription>{reorderProblem}</AlertDescription>
        </Alert>
      ) : null}
      <AdminList
        empty={{ title: intl.formatMessage(am.noLevels) }}
        noMatch={{ title: intl.formatMessage(am.noLevels) }}
        caption={intl.formatMessage(am.levelsCaption)}
        columns={columns}
        rows={rows}
        getRowId={(l) => l.id}
        rowState={(l) => (l.id === moved?.id ? 'muted' : undefined)}
        state={levels.isPending ? 'loading' : levels.isError ? 'error' : 'ready'}
        error={{ error: levels.error, onRetry: () => void levels.refetch() }}
        note={intl.formatMessage(am.levelsNote)}
      />
      {editing ? (
        <LevelDialog
          level={editing === 'new' ? undefined : editing}
          onClose={() => {
            setEditing(undefined)
          }}
        />
      ) : null}
      {removing ? (
        <RemoveLevelDialog
          level={removing}
          onClose={() => {
            setRemovingId(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

function LevelDialog({ level, onClose }: { level?: ClassificationLevel; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const form = useAppForm({ defaultValues: { name: level?.name ?? '', description: level?.description ?? '' } })
  const [key] = useState(() => newIdempotencyKey())
  const save = async ({ name, description }: { name: string; description: string }) => {
    const body = { name: name.trim(), ...(description.trim() ? { description: description.trim() } : {}) }
    await withStepUp(() =>
      level
        ? renameClassificationLevel({
            path: { id: level.id },
            headers: { 'If-Match': `"${String(level.version)}"` },
            body,
            throwOnError: true,
          })
        : createClassificationLevel({ headers: { 'Idempotency-Key': key }, body, throwOnError: true }),
    )
    await queryClient.invalidateQueries()
  }
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(level ? am.renameLevel : am.newLevel)}
      description={intl.formatMessage(level ? am.renameLevelLead : am.addLevelLead)}
      submitLabel={intl.formatMessage(am.save)}
      saved={intl.formatMessage(am.saved)}
      problemMessage={(error) =>
        isProblem(error) && error.reason === 'DUPLICATE_NAME'
          ? { fields: { name: intl.formatMessage(am.DUPLICATE_NAME) } }
          : accessRefusal(intl, error)
      }
      onSubmit={save}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(am.name)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField name="description">
        {(field) => (
          <field.TextField
            label={intl.formatMessage(am.description)}
            hint={intl.formatMessage(am.levelDescriptionHint)}
            autoComplete="off"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Remove a level nobody is cleared to; otherwise the refusal says what to do first, in the dialog. */
function RemoveLevelDialog({ level, onClose }: { level: ClassificationLevel; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  return (
    <FormDialog
      title={intl.formatMessage(am.removeLevelTitle)}
      description={intl.formatMessage(am.removeLevelLead)}
      submitLabel={intl.formatMessage(am.removeLevel)}
      cancelLabel={intl.formatMessage(am.keep)}
      destructive
      problemMessage={(error) => accessRefusal(intl, error, { IN_USE: am.levelInUse })}
      onSubmit={async () => {
        await withStepUp(() => deleteClassificationLevel({ path: { id: level.id }, throwOnError: true }))
        toast.show(intl.formatMessage(am.saved))
        onClose()
        await queryClient.invalidateQueries()
      }}
      onClose={onClose}
    >
      <ConfirmDetail title={level.name} detail={level.description ?? undefined} />
    </FormDialog>
  )
}
