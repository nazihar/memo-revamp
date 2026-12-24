import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Signature } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getMySignatureQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { removeMySignature } from '@/api/generated/sdk.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/ui/confirm'
import { useToast } from '@/components/ui/toast-context'
import { ag, agv } from './messages'
import { myPicture, useMySignature } from './saved'
import { SignatureDialog } from './SignatureDialog'

/** My security's "Your signature": the saved picture with Change and Remove, or the way to add one. Only its owner's. */
export function SignatureSection() {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const saved = useMySignature()
  const [open, setOpen] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const remove = useMutation({
    mutationFn: () => removeMySignature({ throwOnError: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: getMySignatureQueryKey() })
      toast.show(intl.formatMessage(ag.removed))
    },
    onError: () => {
      toast.show(intl.formatMessage(ag.failed), 'error')
    },
  })
  const id = saved.data?.id
  const show = () => {
    setOpen(true)
  }
  return (
    <section
      aria-labelledby="security-signature"
      className="flex items-start gap-4 rounded-lg border bg-card p-5 text-card-foreground"
    >
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-muted max-sm:hidden"
      >
        <Signature className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="security-signature" className="text-base font-semibold">
            {intl.formatMessage(ag.title)}
          </h2>
          {saved.data && !id ? <p className="text-sm text-muted-foreground">{intl.formatMessage(ag.none)}</p> : null}
        </div>
        {saved.isPending ? (
          <LoadingState rows={1} />
        ) : saved.isError ? (
          <ErrorState error={saved.error} onRetry={() => void saved.refetch()} />
        ) : id ? (
          <>
            <span className="inline-flex rounded-md bg-white p-2">
              <img
                src={myPicture(id)}
                alt={intl.formatMessage(agv.pictureOf, { name: saved.data.name })}
                className="h-16 max-w-56 object-contain object-left"
              />
            </span>
            {saved.data.addedAt ? (
              <p className="text-sm text-muted-foreground">
                {intl.formatMessage(agv.added, { date: intl.formatDate(saved.data.addedAt, { dateStyle: 'medium' }) })}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={show}>
                {intl.formatMessage(ag.change)}
              </Button>
              <Button
                variant="outline"
                className="text-destructive hover:text-destructive"
                aria-busy={remove.isPending || undefined}
                onClick={() => {
                  if (remove.isPending) return
                  confirm({
                    title: intl.formatMessage(ag.removeTitle),
                    description: intl.formatMessage(ag.removeText),
                    confirmLabel: intl.formatMessage(ag.remove),
                    destructive: true,
                    onConfirm: () => {
                      remove.mutate()
                    },
                  })
                }}
              >
                {intl.formatMessage(ag.remove)}
              </Button>
            </div>
          </>
        ) : (
          <Button variant="outline" onClick={show}>
            {intl.formatMessage(ag.add)}
          </Button>
        )}
      </div>
      {confirmDialog}
      {open ? (
        <SignatureDialog
          onClose={() => {
            setOpen(false)
          }}
        />
      ) : null}
    </section>
  )
}
