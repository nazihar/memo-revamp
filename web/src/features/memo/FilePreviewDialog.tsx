import { useQuery } from '@tanstack/react-query'
import { Download, FileQuestion, Hourglass, TriangleAlert } from 'lucide-react'
import { lazy, Suspense, type ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { getFileVersionRenditionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { mm } from './memo-messages'

const PdfViewer = lazy(() => import('./PdfViewer'))

const m = defineMessages({
  pending: { id: 'memo.preview.pending', defaultMessage: 'The preview is being prepared. Try again in a moment.' },
  none: { id: 'memo.preview.none', defaultMessage: 'This file cannot be previewed. Download it to open it.' },
  loading: { id: 'memo.preview.loading', defaultMessage: 'Loading the preview…' },
  failed: {
    id: 'memo.preview.failed',
    defaultMessage: 'The preview could not be shown. Download the file to open it.',
  },
})

/** A state of the preview in words, with its icon, in the middle of the dialog. */
function PreviewState({ icon, role, children }: { icon: ReactNode; role?: 'status' | 'alert'; children: ReactNode }) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-md bg-muted/40 p-6 text-center">
      <span aria-hidden="true" className="text-muted-foreground [&_svg]:size-6">
        {icon}
      </span>
      <p role={role} className="max-w-sm text-sm">
        {children}
      </p>
    </div>
  )
}

/**
 * Previews a file version (ADR-0045; redesign E05 T17, design §12): a PDF (the original, or its rendition) page by page
 * with PDF.js, an image as an image, or says why there is none: loading, "being prepared", "cannot be previewed" or
 * "could not be shown". Download is always at the foot. Full screen on phones. The props stay as they were: the
 * committee type's minutes template and the memo type's template preview use it too.
 */
export function FilePreviewDialog({
  fileId,
  versionId,
  title,
  onClose,
}: {
  fileId: string
  versionId: string
  title: string
  mediaType: string
  onClose: () => void
}) {
  const intl = useIntl()
  const renditions = useQuery(getFileVersionRenditionsOptions({ path: { fileId, versionId } }))
  const kind = renditions.data?.preview
  const loading = (
    <div role="status" aria-label={intl.formatMessage(m.loading)} className="flex flex-col gap-3">
      <Skeleton className="mx-auto h-[60vh] w-full max-w-xl" />
    </div>
  )
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={title}
      size="preview"
      footer={
        <Button
          variant="outline"
          render={<a href={`/api/v1/files/${fileId}/versions/${versionId}/content`} download />}
        >
          <Download aria-hidden="true" />
          {intl.formatMessage(mm.download)}
        </Button>
      }
    >
      {renditions.isError ? (
        <PreviewState icon={<TriangleAlert />} role="alert">
          {intl.formatMessage(m.failed)}
        </PreviewState>
      ) : kind === 'PDF' ? (
        <Suspense fallback={loading}>
          <PdfViewer url={`/api/v1/files/${fileId}/versions/${versionId}/renditions/pdf`} title={title} />
        </Suspense>
      ) : kind === 'IMAGE' ? (
        <img
          src={`/api/v1/files/${fileId}/versions/${versionId}/content`}
          alt={title}
          className="mx-auto max-h-[70vh]"
        />
      ) : kind === 'PENDING' ? (
        <PreviewState icon={<Hourglass />} role="status">
          {intl.formatMessage(m.pending)}
        </PreviewState>
      ) : kind === 'NONE' ? (
        <PreviewState icon={<FileQuestion />}>{intl.formatMessage(m.none)}</PreviewState>
      ) : (
        loading
      )}
    </Dialog>
  )
}
