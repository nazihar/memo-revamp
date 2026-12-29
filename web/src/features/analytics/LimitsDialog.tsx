import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { getReportLimitsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { updateReportLimits } from '@/api/generated/sdk.gen'
import type { ReportLimitsView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Dialog } from '@/components/ui/dialog'
import { all, between, defaultRefusal, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { ErrorState, LoadingState } from '@/components/page/States'
import { am } from './messages'

const FIELDS = [
  { name: 'attendancePercent', label: am.limitAttendance, max: 100 },
  { name: 'papersPercent', label: am.limitPapers, max: 100 },
  { name: 'overdueDays', label: am.limitOverdue, max: 365 },
] as const

/**
 * "Change the limits" of Committee reports (feature updates round 2, item 36), for `forums.manage`: below which
 * attendance and papers on time, and after how many days overdue, a figure is marked for everyone. The limits are read
 * when the dialog opens and saved with their version, so two administrators never overwrite each other unseen.
 */
export function LimitsDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const view = useQuery({ ...getReportLimitsOptions(), retry: false, gcTime: 0 })
  if (view.data) return <LimitsForm view={view.data} onClose={onClose} />
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(am.limitsTitle)}
    >
      {view.isError ? <ErrorState error={view.error} onRetry={() => void view.refetch()} /> : <LoadingState />}
    </Dialog>
  )
}

function LimitsForm({ view, onClose }: { view: ReportLimitsView; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm({
    defaultValues: {
      attendancePercent: String(view.limits.attendancePercent),
      papersPercent: String(view.limits.papersPercent),
      overdueDays: String(view.limits.overdueDays),
    },
  })
  const wholeNumber = ({ value }: { value: unknown }) =>
    Number.isInteger(Number(String(value).trim())) ? undefined : intl.formatMessage(am.wholeNumber)
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.limitsTitle)}
      description={intl.formatMessage(am.limitsLead)}
      submitLabel={intl.formatMessage(am.limitsSave)}
      saved={intl.formatMessage(am.limitsSaved)}
      problemMessage={(error): Refusal =>
        isProblem(error) && (error.status === 409 || error.status === 412)
          ? intl.formatMessage(am.limitsStale)
          : defaultRefusal(intl, error)
      }
      onSubmit={async (value) => {
        await updateReportLimits({
          headers: { 'If-Match': `"${String(view.version)}"` },
          body: {
            attendancePercent: Number(value.attendancePercent),
            papersPercent: Number(value.papersPercent),
            overdueDays: Number(value.overdueDays),
          },
          throwOnError: true,
        })
        await queryClient.invalidateQueries({
          predicate: (q) => (q.queryKey[0] as { _id?: string } | undefined)?._id === 'getCommitteeAnalytics',
        })
      }}
      onClose={onClose}
    >
      {FIELDS.map((f) => (
        <form.AppField
          key={f.name}
          name={f.name}
          validators={{ onDynamic: all(required, wholeNumber, between(1, f.max)) }}
        >
          {(field) => (
            <field.TextField label={intl.formatMessage(f.label)} required inputMode="numeric" className="w-28" />
          )}
        </form.AppField>
      ))}
    </FormDialog>
  )
}
