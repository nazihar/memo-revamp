import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { logout } from '@/api/generated/sdk.gen'

/** Signs out at once and goes to the sign-in page: the account menu's Sign out and the director frame's. */
export function useSignOut(): () => Promise<void> {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    await logout({ throwOnError: false })
    queryClient.clear()
    await navigate({ to: '/login' })
  }
}
