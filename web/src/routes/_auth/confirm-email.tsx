import { createFileRoute } from '@tanstack/react-router'
import { ConfirmEmailPage } from '@/features/auth/ConfirmEmailPage'

export const Route = createFileRoute('/_auth/confirm-email')({
  component: ConfirmEmailPage,
})
